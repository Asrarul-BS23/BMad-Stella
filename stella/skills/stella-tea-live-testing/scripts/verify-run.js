/*
 * verify-run.js — checks a finished run report against the filesystem.
 *
 * The skill asserts many things in prose: counts sum, every executed case has a
 * screenshot, no credential reached an artifact, trace records are well formed.
 * This script is what makes those facts checked instead of claimed. The model
 * runs it and fixes every FAIL line; it does not read or summarize it.
 *
 * Usage, from {project-root}:
 *   node .claude/skills/stella-tea-live-testing/scripts/verify-run.js \
 *     --report <path to test-execution-{env}-{datetime}.md> \
 *     [--trace <path to live-verification-results.json>] \
 *     [--secrets <path to stella-tea-live-testing.secrets.env>]
 *
 * --trace is required for a QA run and ignored for a dev run.
 * --secrets defaults to <project-root>/_bmad/custom/stella-tea-live-testing.secrets.env
 * when that file can be found by walking up from the report.
 *
 * Output: one `FAIL: ...` or `WARN: ...` line per problem, then `ok` when no
 * FAIL was printed. Exit code 1 when any FAIL was printed, else 0.
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');

const STATUSES = ['Pass', 'Fail', 'Partly Pass', 'Blocked', 'Not Run'];
const EXECUTED = new Set(['Pass', 'Fail', 'Partly Pass']);
const FAILED = new Set(['Fail', 'Partly Pass']);
const SEVERITIES = ['Critical', 'High', 'Medium', 'Low'];
const TRACE_STATUSES = ['pass', 'fail', 'blocked', 'skipped'];
const STATUS_TO_TRACE = {
  Pass: 'pass',
  Fail: 'fail',
  'Partly Pass': 'fail',
  Blocked: 'blocked',
  'Not Run': 'skipped',
};

const problems = [];
const fail = (msg) => problems.push('FAIL: ' + msg);
const warn = (msg) => console.log('WARN: ' + msg);

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i].startsWith('--')) {
      const key = argv[i].slice(2);
      const val = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : 'true';
      out[key] = val;
      if (val !== 'true') i += 1;
    }
  }
  return out;
}

function findUp(startDir, relative) {
  let dir = path.resolve(startDir);
  for (let i = 0; i < 12; i += 1) {
    const candidate = path.join(dir, relative);
    if (fs.existsSync(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

function frontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return null;
  const fmText = m[1];
  const out = {};
  for (const line of fmText.split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (!kv) continue;
    let value = kv[2].replace(/\s+#.*$/, '').trim();
    value = value.replaceAll(/^['"]|['"]$/g, '');
    out[kv[1]] = value;
  }
  return out;
}

function tables(text) {
  const lines = text.split(/\r?\n/);
  const found = [];
  for (let i = 0; i < lines.length; i += 1) {
    const header = lines[i];
    const sep = lines[i + 1];
    if (!/^\s*\|/.test(header) || !sep || !/^\s*\|[\s:|-]+\|\s*$/.test(sep)) continue;
    const cells = (row) =>
      row
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim());
    const cols = cells(header);
    const rows = [];
    let j = i + 2;
    while (j < lines.length && /^\s*\|/.test(lines[j])) {
      rows.push(cells(lines[j]));
      j += 1;
    }
    found.push({ cols, rows });
    i = j;
  }
  return found;
}

function caseNumber(id) {
  const m = String(id).match(/(\d+)\s*$/);
  return m ? String(parseInt(m[1], 10)) : null;
}

function isTextFile(file) {
  return ['.md', '.json', '.html', '.txt', '.csv', '.yaml', '.yml', '.toml'].includes(
    path.extname(file).toLowerCase(),
  );
}

function walk(dir, acc) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, acc);
    else acc.push(full);
  }
  return acc;
}

function main() {
  const a = args(process.argv.slice(2));

  if (!a.report) {
    fail('no --report given; usage: --report <report.md> [--trace <file>] [--secrets <file>]');
    return;
  }
  const reportPath = path.resolve(a.report);
  if (!fs.existsSync(reportPath)) {
    fail(`report not found: ${reportPath}`);
    return;
  }
  const reportDir = path.dirname(reportPath);
  const text = fs.readFileSync(reportPath, 'utf8');

  /* ---- 1. frontmatter ---- */
  const fm = frontmatter(text);
  if (!fm) {
    fail('report has no YAML frontmatter block');
    return;
  }
  for (const k of ['key', 'mode', 'environment', 'datetime', 'executed_as', 'source_sha']) {
    if (!fm[k]) fail(`frontmatter is missing \`${k}\``);
  }
  if (fm.mode && !['qa', 'dev'].includes(fm.mode))
    fail(`frontmatter mode is \`${fm.mode}\`, not qa or dev`);
  if (fm.datetime && !/^\d{4}-\d{2}-\d{2}-\d{4}$/.test(fm.datetime))
    fail(`frontmatter datetime \`${fm.datetime}\` is not YYYY-MM-DD-HHmm`);
  const nameStamp = path.basename(reportPath).match(/(\d{4}-\d{2}-\d{2}-\d{4})\.md$/);
  if (nameStamp && fm.datetime && nameStamp[1] !== fm.datetime)
    fail(`filename stamp ${nameStamp[1]} differs from frontmatter datetime ${fm.datetime}`);
  if (fm.executed_as && /pass(word)?|secret|pwd/i.test(fm.executed_as))
    fail('frontmatter executed_as looks like a credential; it carries a role name only');

  const key = fm.key || '';
  const mode = fm.mode || 'qa';
  const datetime = fm.datetime || '';

  /* ---- 2. results table ---- */
  const wanted = ['ID', 'Status', 'Severity'];
  const all = tables(text);
  const results = all.find((t) => wanted.every((w) => t.cols.includes(w)));
  if (!results) {
    fail('no results table found with ID, Status and Severity columns');
    return;
  }
  const idx = {};
  for (const [i, c] of results.cols.entries()) {
    idx[c] = i;
  }
  for (const c of ['Expected Results', 'Actual Results', 'Evidence/Comments']) {
    if (!(c in idx)) fail(`results table has no \`${c}\` column`);
  }

  const rows = results.rows.filter((r) => (r[idx.ID] || '').trim() !== '');
  if (rows.length === 0) fail('results table has no case rows');

  const tally = {};
  for (const s of STATUSES) {
    tally[s] = 0;
  }
  const caseStatus = new Map();

  for (const r of rows) {
    const id = (r[idx.ID] || '').replaceAll(/[`*]/g, '').trim();
    const status = (r[idx.Status] || '').replaceAll(/[`*]/g, '').trim();
    const sev = (r[idx.Severity] || '').replaceAll(/[`*]/g, '').trim();
    const notes = idx['Evidence/Comments'] === undefined ? '' : r[idx['Evidence/Comments']] || '';

    if (STATUSES.includes(status)) {
      tally[status] += 1;
      const n = caseNumber(id);
      if (n) {
        if (!caseStatus.has(n)) caseStatus.set(n, []);
        caseStatus.get(n).push(status);
      }
    } else {
      fail(`${id}: status \`${status}\` is not one of ${STATUSES.join(', ')}`);
    }

    if (FAILED.has(status)) {
      if (!sev) fail(`${id}: ${status} carries no severity`);
      else if (!SEVERITIES.includes(sev))
        fail(`${id}: severity \`${sev}\` is not one of ${SEVERITIES.join(', ')}`);
    } else if (sev) {
      fail(`${id}: status ${status} must carry no severity, found \`${sev}\``);
    }

    if (/!\[|\]\(|\.png|https?:\/\//i.test(notes))
      fail(`${id}: Evidence/Comments carries a path or link; that column is notes only`);
  }

  /* ---- 3. summary line ---- */
  const sum = text.match(
    /Pass\s+(\d+),\s*Fail\s+(\d+),\s*Partly Pass\s+(\d+),\s*Blocked\s+(\d+),\s*Not Run\s+(\d+)(?:\s*—\s*total\s+(\d+))?/i,
  );
  if (sum) {
    const claimed = {
      Pass: +sum[1],
      Fail: +sum[2],
      'Partly Pass': +sum[3],
      Blocked: +sum[4],
      'Not Run': +sum[5],
    };
    for (const s of STATUSES) {
      if (claimed[s] !== tally[s])
        fail(`summary says ${s} ${claimed[s]}, the results table has ${tally[s]}`);
    }
    const claimedTotal =
      sum[6] === undefined ? Object.values(claimed).reduce((x, y) => x + y, 0) : +sum[6];
    const realTotal = Object.values(claimed).reduce((x, y) => x + y, 0);
    if (claimedTotal !== realTotal)
      fail(`summary total ${claimedTotal} does not equal the sum of its own counts (${realTotal})`);
    if (realTotal !== rows.length)
      fail(`summary counts sum to ${realTotal}, the results table has ${rows.length} rows`);
  } else {
    fail('no summary count line `Pass x, Fail y, Partly Pass z, Blocked b, Not Run n` found');
  }

  /* ---- 4. embedded evidence ---- */
  const images = [];
  const imgRe = /!\[[^\]]*\]\(([^)\s]+)/g;
  let m;
  while ((m = imgRe.exec(text)) !== null) images.push(decodeURIComponent(m[1]));

  const linkRe = /(?:^|[^!])\[[^\]]*\]\(([^)\s]+\.png[^)\s]*)\)/gm;
  while ((m = linkRe.exec(text)) !== null)
    fail(`screenshot ${m[1]} appears as a bare link; every screenshot is an embedded image`);

  const bareRe = /^[^!\n]*(?<!\()(?:\.\.\/)?stella\/[^\s)]+\.png\s*$/gm;
  while ((m = bareRe.exec(text)) !== null)
    fail(`a bare screenshot path appears in the report: ${m[0].trim()}`);

  const byCase = new Map();
  for (const rel of images) {
    const abs = path.resolve(reportDir, rel);
    if (!fs.existsSync(abs)) fail(`embedded screenshot does not exist on disk: ${rel}`);
    const base = path.basename(rel);
    if (!/^tc-\d+(?:-[A-Za-z0-9]+(?:-\d+)?)?(?:-step-\d+)?\.png$/.test(base))
      fail(`evidence filename \`${base}\` does not match tc-{n}[-{viewport}][-step-{m}].png`);
    if (datetime && !rel.includes(datetime))
      fail(`screenshot ${rel} is not in this run's evidence folder (${datetime})`);
    const n = (base.match(/^tc-(\d+)/) || [])[1];
    if (n) {
      const k = String(parseInt(n, 10));
      byCase.set(k, (byCase.get(k) || 0) + 1);
    }
  }

  for (const [n, statuses] of caseStatus.entries()) {
    const executed = statuses.some((s) => EXECUTED.has(s));
    const shots = byCase.get(n) || 0;
    if (executed && shots === 0)
      fail(`case ${n} was executed (${statuses.join(', ')}) but no screenshot of it is embedded`);
    if (!executed && shots > 0)
      fail(
        `case ${n} is ${statuses.join(', ')} but ${shots} screenshot(s) are embedded; nothing was executed`,
      );
  }

  /* ---- 5. credentials ---- */
  let secretsPath = a.secrets ? path.resolve(a.secrets) : null;
  if (!secretsPath)
    secretsPath = findUp(
      reportDir,
      path.join('_bmad', 'custom', 'stella-tea-live-testing.secrets.env'),
    );

  const values = [];
  if (secretsPath && fs.existsSync(secretsPath)) {
    for (const line of fs.readFileSync(secretsPath, 'utf8').split(/\r?\n/)) {
      const kv = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.+?)\s*$/);
      if (!kv || line.trim().startsWith('#')) continue;
      const v = kv[2].replaceAll(/^['"]|['"]$/g, '');
      if (v.length >= 4 && !/^(changeme|example|your[-_]?password)$/i.test(v))
        values.push([kv[1], v]);
    }
  } else {
    warn('no secrets file found; the credential scan compared no values');
  }

  const scanRoots = key
    ? [path.resolve(reportDir), path.resolve(reportDir, '..', 'stella', key)]
    : [];
  const files = [];
  for (const r of scanRoots) walk(r, files);
  for (const file of files.filter(isTextFile)) {
    let body;
    try {
      body = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    for (const [name, v] of values) {
      if (body.includes(v))
        fail(`credential value of ${name} appears in ${path.relative(reportDir, file)}`);
    }
    const inline = body.match(/\b(?:password|passwd|pwd)\s*[:=]\s*["']?([^\s"'<>|]{4,})/i);
    if (inline && !/\{|\$|env|_ENV|password_env|<|\.\.\./i.test(inline[1]))
      fail(
        `a literal password value appears in ${path.relative(reportDir, file)}: ${inline[0].slice(0, 40)}`,
      );
  }

  /* ---- 6. trace record (QA only) ---- */
  if (mode === 'dev') {
    if (a.trace && fs.existsSync(path.resolve(a.trace))) {
      const t = JSON.parse(fs.readFileSync(path.resolve(a.trace), 'utf8'));
      const mine = (t.results || []).filter((r) => String(r.id || '').startsWith(`${key}-LIVE-`));
      if (mine.length > 0 && String(t.producer || '').includes('dev'))
        fail('a dev run wrote live-verification records; dev runs never count as QA coverage');
    }
  } else {
    const tracePath = a.trace ? path.resolve(a.trace) : null;
    if (!tracePath || !fs.existsSync(tracePath)) {
      fail('QA run: --trace file not found; every QA run merges live-verification-results.json');
    } else {
      let trace;
      try {
        trace = JSON.parse(fs.readFileSync(tracePath, 'utf8'));
      } catch (error) {
        fail(`trace file is not valid JSON: ${error.message}`);
        trace = null;
      }
      if (trace) {
        if (trace.schema_version !== '0.1.0')
          fail(`trace schema_version is \`${trace.schema_version}\`, expected 0.1.0`);
        if ('source_sha' in trace)
          fail('trace file carries a top-level source_sha; it is per record');
        if (!Array.isArray(trace.results)) fail('trace file has no results array');

        const mine = (trace.results || []).filter((r) =>
          String(r.id || '').startsWith(`${key}-LIVE-`),
        );
        if (mine.length === 0) fail(`trace file holds no ${key}-LIVE- records for this run`);

        const seen = new Set();
        for (const r of mine) {
          if (seen.has(r.id)) fail(`trace record id ${r.id} appears more than once`);
          seen.add(r.id);
          if (!/^.+-LIVE-\d{3}$/.test(r.id))
            fail(`trace record id ${r.id} is not zero-padded to three digits`);
          for (const f of ['requirement_id', 'source_sha', 'observed_at']) {
            if (!r[f]) fail(`trace record ${r.id} is missing \`${f}\``);
          }
          if (!TRACE_STATUSES.includes(r.status))
            fail(
              `trace record ${r.id} has status \`${r.status}\`, not one of ${TRACE_STATUSES.join(', ')}`,
            );
        }

        const byNum = new Map();
        for (const r of mine) {
          const n = caseNumber(r.id);
          if (n) byNum.set(n, r.status);
        }
        for (const [n, statuses] of caseStatus.entries()) {
          if (!byNum.has(n)) continue;
          const worst = ['Fail', 'Partly Pass', 'Blocked', 'Not Run', 'Pass'].find((s) =>
            statuses.includes(s),
          );
          const expected = STATUS_TO_TRACE[worst];
          if (byNum.get(n) !== expected)
            fail(
              `trace record for case ${n} says \`${byNum.get(n)}\`, the report says ${worst} (-> ${expected})`,
            );
        }
      }
    }
  }
}

function run() {
  try {
    main();
  } catch (error) {
    fail(`verifier crashed: ${error && error.message ? error.message : error}`);
  }
  for (const p of problems) console.log(p);
  if (problems.length === 0) console.log('ok');
  return problems.length === 0 ? 0 : 1;
}

if (require.main === module) process.exit(run());

module.exports = { run };

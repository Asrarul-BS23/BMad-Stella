'use strict';

// stella-tea-live-testing/scripts/verify-run.js — the deterministic check the report
// steps run before showing a report. A clean QA run passes; a missing frontmatter key,
// a bad status or severity, counts that disagree with the table, a missing or
// misnamed screenshot, an evidence link in the notes column, a leaked credential,
// and a broken trace record each fail with a named reason. A dev run needs no trace
// file. The CLI prints `ok` / `FAIL:` lines with exit codes 0 / 1.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const REPO = path.resolve(__dirname, '..', '..');
const SCRIPT = path.join(
  REPO,
  'stella',
  'skills',
  'stella-tea-live-testing',
  'scripts',
  'verify-run.js',
);

let fails = 0;
let total = 0;
const ok = (c, m) => {
  total++;
  if (!c) {
    fails++;
    console.log('FAIL ' + m);
  }
};

const KEY = 'STEL-7';
const STAMP = '2026-12-02-1430';

// ---- fixture builders ----

// A run folder: <root>/STEL-7/<report>.md plus <root>/stella/STEL-7/evidence/<stamp>/
function makeRun(opts = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stella-vr-'));
  const deliver = path.join(root, KEY);
  const evidence = path.join(root, 'stella', KEY, 'evidence', STAMP);
  fs.mkdirSync(deliver, { recursive: true });
  fs.mkdirSync(evidence, { recursive: true });

  const shots = opts.shots || ['tc-1.png', 'tc-2.png'];
  for (const s of shots) fs.writeFileSync(path.join(evidence, s), 'png');

  const reportPath = path.join(deliver, `test-execution-staging-${STAMP}.md`);
  fs.writeFileSync(reportPath, opts.report === undefined ? report(opts) : opts.report, 'utf8');

  let tracePath = null;
  if (opts.trace !== null) {
    tracePath = path.join(root, 'live-verification-results.json');
    fs.writeFileSync(tracePath, JSON.stringify(opts.trace || trace(), null, 2), 'utf8');
  }
  return { root, reportPath, tracePath, evidence };
}

function report(o = {}) {
  const fm = Object.assign(
    {
      key: KEY,
      mode: 'qa',
      environment: 'staging',
      base_url: 'https://staging.example.com',
      executed_as: 'admin',
      datetime: STAMP,
      source_sha: 'abc1234',
    },
    o.fm || {},
  );
  const rows = o.rows || [
    ['TC-STEL-7-01', 'Login works', 'Dashboard shows', 'Dashboard shown', 'Pass', '', 'clean'],
    ['TC-STEL-7-02', 'Bad password', 'Error shown', 'No error', 'Fail', 'High', 'see detail'],
  ];
  const summary = o.summary || 'Pass 1, Fail 1, Partly Pass 0, Blocked 0, Not Run 0 — total 2.';
  const embeds =
    o.embeds ||
    [
      `![TC-STEL-7-01](../stella/${KEY}/evidence/${STAMP}/tc-1.png)`,
      `![TC-STEL-7-02](../stella/${KEY}/evidence/${STAMP}/tc-2.png)`,
    ].join('\n\n');

  const fmText = Object.entries(fm)
    .map(([k, v]) => `${k}: '${v}'`)
    .join('\n');

  return `---
${fmText}
---

# Test Execution Report

## Results

| ID | Title | Expected Results | Actual Results | Status | Severity | Evidence/Comments |
| -- | ----- | ---------------- | -------------- | ------ | -------- | ----------------- |
${rows.map((r) => '| ' + r.join(' | ') + ' |').join('\n')}

## Failure Detail

### TC-STEL-7-02 — Bad password (Fail)

- **Severity:** High
${embeds}

## Summary

${summary}
`;
}

function trace(o = {}) {
  return Object.assign(
    {
      schema_version: '0.1.0',
      observed_at: '2026-12-02T14:30:00Z',
      producer: `stella-tea-live-testing qa run ${KEY} ${STAMP}`,
      results: [
        {
          id: `${KEY}-LIVE-001`,
          requirement_id: 'AC-1',
          status: 'pass',
          title: 'Login works',
          source_sha: 'abc1234',
          observed_at: '2026-12-02T14:30:00Z',
        },
        {
          id: `${KEY}-LIVE-002`,
          requirement_id: 'AC-2',
          status: 'fail',
          title: 'Bad password',
          source_sha: 'abc1234',
          observed_at: '2026-12-02T14:31:00Z',
        },
      ],
    },
    o,
  );
}

function run(fixture, extra = []) {
  const argv = [SCRIPT, '--report', fixture.reportPath];
  if (fixture.tracePath) argv.push('--trace', fixture.tracePath);
  const r = spawnSync(process.execPath, [...argv, ...extra], { encoding: 'utf8' });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

// ---- the happy path ----
{
  const r = run(makeRun());
  ok(r.code === 0, 'clean QA run exits 0');
  ok(/(^|\n)ok\s*$/.test(r.out.trim() + '\n'), 'clean QA run prints ok and nothing else');
}

// ---- frontmatter ----
{
  const fx = makeRun({ report: '# no frontmatter\n' });
  const r = run(fx);
  ok(r.code === 1 && /no YAML frontmatter/.test(r.out), 'missing frontmatter fails');
}
{
  const body = report().replace(/^source_sha: .*$/m, '');
  const r = run(makeRun({ report: body }));
  ok(r.code === 1 && /missing `source_sha`/.test(r.out), 'missing frontmatter key fails');
}
{
  const r = run(makeRun({ fm: { datetime: '2026-12-02-1431' } }));
  ok(r.code === 1 && /filename stamp/.test(r.out), 'filename stamp vs frontmatter mismatch fails');
}
{
  const r = run(makeRun({ fm: { executed_as: 'admin:Passw0rd!' } }));
  ok(
    r.code === 1 && /executed_as looks like a credential/.test(r.out),
    'credential in executed_as fails',
  );
}

// ---- statuses and severity ----
{
  const rows = [
    ['TC-STEL-7-01', 'A', 'x', 'y', 'Passed', '', ''],
    ['TC-STEL-7-02', 'B', 'x', 'y', 'Fail', 'High', ''],
  ];
  const r = run(
    makeRun({ rows, summary: 'Pass 1, Fail 1, Partly Pass 0, Blocked 0, Not Run 0 — total 2.' }),
  );
  ok(r.code === 1 && /status `Passed` is not one of/.test(r.out), 'unknown status fails');
}
{
  const rows = [
    ['TC-STEL-7-01', 'A', 'x', 'y', 'Pass', '', ''],
    ['TC-STEL-7-02', 'B', 'x', 'y', 'Fail', '', ''],
  ];
  const r = run(makeRun({ rows }));
  ok(r.code === 1 && /carries no severity/.test(r.out), 'Fail without severity fails');
}
{
  const rows = [
    ['TC-STEL-7-01', 'A', 'x', 'y', 'Pass', 'Low', ''],
    ['TC-STEL-7-02', 'B', 'x', 'y', 'Fail', 'High', ''],
  ];
  const r = run(makeRun({ rows }));
  ok(r.code === 1 && /must carry no severity/.test(r.out), 'Pass with a severity fails');
}
{
  const rows = [
    ['TC-STEL-7-01', 'A', 'x', 'y', 'Pass', '', ''],
    ['TC-STEL-7-02', 'B', 'x', 'y', 'Fail', 'Blocker', ''],
  ];
  const r = run(makeRun({ rows }));
  ok(r.code === 1 && /severity `Blocker` is not one of/.test(r.out), 'off-scale severity fails');
}

// ---- counts ----
{
  const r = run(
    makeRun({ summary: 'Pass 2, Fail 0, Partly Pass 0, Blocked 0, Not Run 0 — total 2.' }),
  );
  ok(
    r.code === 1 && /summary says Pass 2, the results table has 1/.test(r.out),
    'wrong tally fails',
  );
}
{
  const r = run(
    makeRun({ summary: 'Pass 1, Fail 1, Partly Pass 0, Blocked 0, Not Run 0 — total 5.' }),
  );
  ok(r.code === 1 && /does not equal the sum of its own counts/.test(r.out), 'wrong total fails');
}
{
  const r = run(makeRun({ report: report().replace(/\n## Summary[\s\S]*$/, '\n') }));
  ok(r.code === 1 && /no summary count line/.test(r.out), 'missing summary line fails');
}

// ---- evidence ----
{
  const r = run(makeRun({ shots: ['tc-1.png'] }));
  ok(r.code === 1 && /does not exist on disk/.test(r.out), 'embedded shot with no file fails');
}
{
  const embeds = `![TC-STEL-7-01](../stella/${KEY}/evidence/${STAMP}/tc-1.png)`;
  const r = run(makeRun({ embeds }));
  ok(
    r.code === 1 && /case 2 was executed .* but no screenshot/.test(r.out),
    'executed case with no shot fails',
  );
}
{
  const rows = [
    ['TC-STEL-7-01', 'A', 'x', 'y', 'Pass', '', ''],
    ['TC-STEL-7-02', 'B', 'x', '', 'Not Run', '', 'blocked by TC-STEL-7-01'],
  ];
  const r = run(
    makeRun({ rows, summary: 'Pass 1, Fail 0, Partly Pass 0, Blocked 0, Not Run 1 — total 2.' }),
  );
  ok(r.code === 1 && /nothing was executed/.test(r.out), 'Not Run case with a shot fails');
}
{
  const fx = makeRun({ shots: ['tc-1.png', 'shot2.png'] });
  fs.writeFileSync(
    fx.reportPath,
    report({
      embeds: [
        `![a](../stella/${KEY}/evidence/${STAMP}/tc-1.png)`,
        `![b](../stella/${KEY}/evidence/${STAMP}/shot2.png)`,
      ].join('\n\n'),
    }),
    'utf8',
  );
  const r = run(fx);
  ok(r.code === 1 && /does not match tc-\{n\}/.test(r.out), 'misnamed evidence file fails');
}
{
  const embeds = [
    `![TC-STEL-7-01](../stella/${KEY}/evidence/${STAMP}/tc-1.png)`,
    `[TC-STEL-7-02](../stella/${KEY}/evidence/${STAMP}/tc-2.png)`,
  ].join('\n\n');
  const r = run(makeRun({ embeds }));
  ok(r.code === 1 && /appears as a bare link/.test(r.out), 'bare screenshot link fails');
}
{
  const rows = [
    ['TC-STEL-7-01', 'A', 'x', 'y', 'Pass', '', `../stella/${KEY}/evidence/${STAMP}/tc-1.png`],
    ['TC-STEL-7-02', 'B', 'x', 'y', 'Fail', 'High', 'see detail'],
  ];
  const r = run(makeRun({ rows }));
  ok(
    r.code === 1 && /Evidence\/Comments carries a path or link/.test(r.out),
    'path in notes column fails',
  );
}
{
  const fx = makeRun();
  const old = path.join(fx.root, 'stella', KEY, 'evidence', '2026-12-01-0900');
  fs.mkdirSync(old, { recursive: true });
  fs.writeFileSync(path.join(old, 'tc-1.png'), 'png');
  fs.writeFileSync(
    fx.reportPath,
    report({
      embeds: [
        `![a](../stella/${KEY}/evidence/2026-12-01-0900/tc-1.png)`,
        `![b](../stella/${KEY}/evidence/${STAMP}/tc-2.png)`,
      ].join('\n\n'),
    }),
    'utf8',
  );
  const r = run(fx);
  ok(
    r.code === 1 && /not in this run's evidence folder/.test(r.out),
    "last run's screenshot fails",
  );
}

// ---- credentials ----
{
  const fx = makeRun();
  const custom = path.join(fx.root, '_bmad', 'custom');
  fs.mkdirSync(custom, { recursive: true });
  fs.writeFileSync(
    path.join(custom, 'stella-tea-live-testing.secrets.env'),
    'QA_STAGING_ADMIN_PASSWORD=sup3rsecret\n',
    'utf8',
  );
  fs.writeFileSync(
    path.join(fx.root, 'stella', KEY, 'ticket-brief.md'),
    'logged in with sup3rsecret\n',
    'utf8',
  );
  const r = run(fx);
  ok(
    r.code === 1 && /credential value of QA_STAGING_ADMIN_PASSWORD appears/.test(r.out),
    'leaked secret fails',
  );
}
{
  const fx = makeRun();
  const custom = path.join(fx.root, '_bmad', 'custom');
  fs.mkdirSync(custom, { recursive: true });
  fs.writeFileSync(
    path.join(custom, 'stella-tea-live-testing.secrets.env'),
    '# a comment\nQA_STAGING_ADMIN_PASSWORD=sup3rsecret\n',
    'utf8',
  );
  const r = run(fx);
  ok(r.code === 0, 'secrets file present but no leak passes');
}

// ---- trace ----
{
  const fx = makeRun({ trace: trace({ schema_version: '0.2.0' }) });
  const r = run(fx);
  ok(r.code === 1 && /schema_version is `0.2.0`/.test(r.out), 'wrong trace schema fails');
}
{
  const fx = makeRun({ trace: trace({ source_sha: 'abc1234' }) });
  const r = run(fx);
  ok(r.code === 1 && /top-level source_sha/.test(r.out), 'top-level source_sha fails');
}
{
  const t = trace();
  t.results[1].status = 'pass';
  const r = run(makeRun({ trace: t }));
  ok(
    r.code === 1 && /the report says Fail/.test(r.out),
    'trace status disagreeing with the report fails',
  );
}
{
  const t = trace();
  t.results[1].id = `${KEY}-LIVE-001`;
  const r = run(makeRun({ trace: t }));
  ok(r.code === 1 && /appears more than once/.test(r.out), 'duplicate trace id fails');
}
{
  const t = trace();
  delete t.results[0].requirement_id;
  const r = run(makeRun({ trace: t }));
  ok(r.code === 1 && /missing `requirement_id`/.test(r.out), 'trace record missing a field fails');
}
{
  const t = trace();
  t.results[0].id = `${KEY}-LIVE-1`;
  const r = run(makeRun({ trace: t }));
  ok(r.code === 1 && /not zero-padded/.test(r.out), 'unpadded trace id fails');
}
{
  const fx = makeRun({ trace: null });
  const r = run(fx);
  ok(r.code === 1 && /--trace file not found/.test(r.out), 'QA run with no trace file fails');
}

// ---- dev mode ----
{
  const fx = makeRun({ fm: { mode: 'dev' }, trace: null });
  const r = run(fx);
  ok(r.code === 0, 'dev run needs no trace file');
}
{
  const t = trace({ producer: `stella-tea-live-testing dev run ${KEY} ${STAMP}` });
  const fx = makeRun({ fm: { mode: 'dev' }, trace: t });
  const r = run(fx);
  ok(
    r.code === 1 && /dev runs never count as QA coverage/.test(r.out),
    'dev run writing trace records fails',
  );
}
{
  const r = run(makeRun({ fm: { mode: 'smoke' } }));
  ok(r.code === 1 && /mode is `smoke`/.test(r.out), 'unknown mode fails');
}

// ---- CLI contract ----
{
  const r = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
  ok(r.status === 1 && /no --report given/.test(r.stdout), 'no --report fails with usage');
}
{
  const r = spawnSync(process.execPath, [SCRIPT, '--report', path.join(os.tmpdir(), 'nope.md')], {
    encoding: 'utf8',
  });
  ok(r.status === 1 && /report not found/.test(r.stdout), 'missing report file fails');
}

// ---- the skill wires it in ----
{
  const SKILL = path.join(REPO, 'stella', 'skills', 'stella-tea-live-testing');
  const read = (...p) => fs.readFileSync(path.join(SKILL, ...p), 'utf8');
  ok(fs.existsSync(SCRIPT), 'wiring: the script ships with the skill');
  ok(
    read('steps-c', 'step-07-report.md').includes('node {verifyScript} --report'),
    'wiring: QA report step runs the verifier',
  );
  ok(
    read('steps-dev', 'step-03-execute-triage.md').includes('node {verifyScript} --report'),
    'wiring: dev report step runs the verifier',
  );
  ok(
    read('resources', 'execution-rules.md').includes('## 11. Untrusted Input Boundary'),
    'wiring: the rulebook carries the input boundary',
  );
  for (const f of [
    'steps-c/step-02-intake.md',
    'steps-dev/step-01-spec-intake.md',
    'steps-c/step-06-execute.md',
  ]) {
    ok(read(...f.split('/')).includes('section 11'), `wiring: ${f} points at the input boundary`);
  }
  ok(read('SKILL.md').includes('disallowed-tools:'), 'wiring: SKILL.md declares its tool floor');
  ok(read('checklist.md').includes('verify-run.js'), 'wiring: the checklist validates the check');
}

console.log(`verify-run: ${total - fails}/${total} passed${fails ? ` — ${fails} FAILED` : ''}`);
process.exit(fails ? 1 : 0);

---
name: 'step-03-execute-triage'
description: 'Execute hunt scenarios via Playwright MCP with an in-session triage loop; report with mode: dev'
reportFile: '{test_artifacts}/{key}/test-execution-{env}-{datetime}.md'
issuesFile: '{test_artifacts}/{key}/issues-{env}-{datetime}' # extension from report_format
reportTemplate: '{skill-root}/templates/test-execution-template.md'
evidenceDir: '{test_artifacts}/stella/{key}/evidence/{datetime}/'
executionRules: '{skill-root}/resources/execution-rules.md'
learningsRules: '{skill-root}/resources/learnings.md'
verifyScript: '{skill-root}/scripts/verify-run.js'
---

# Dev Step 3: Execute & Triage

## STEP GOAL

Drive the hunt scenarios through Playwright MCP, triage every failure with the dev in-session (bug vs bad scenario), loop fix → re-run until the dev stops, then write the `mode: dev` report.

## MANDATORY EXECUTION RULES

### Universal Rules

- 📖 Read this entire step file before taking any action
- ✅ Speak in `{communication_language}`

### Role Reinforcement

- ✅ You are the **Master Test Architect** — the dev judges failures; you supply evidence, propose the fix, and apply it only once the dev approves that fix

### Step-Specific Rules

- 📖 **Load `{executionRules}` completely before driving the browser.** The integrity rule, statuses, evidence naming, and blocked semantics apply to dev runs unchanged.
- 🛑 Playwright MCP must be connected; refuse to execute without it.
- 🚫 This step never writes `live-verification-results.json` — dev runs never count as QA coverage.
- 🚫 Never suggest writing automation code.
- 🚫 Never change code before the dev approves the specific fix you proposed for that failure.

## EXECUTION PROTOCOLS:

- 🎯 Follow the MANDATORY SEQUENCE exactly
- 💾 Record each scenario's result before the next

## CONTEXT BOUNDARIES:

- Available context: hunt scenarios, running app, `{executionRules}`
- Focus: execute, triage, loop, report

## MANDATORY SEQUENCE

**CRITICAL:** Follow this sequence exactly. Do not skip, reorder, or improvise.

### 1. Run Setup

Set `{datetime}` (`YYYY-MM-DD-HHmm`) and `{env}` (saved app config = `local` unless the dev names an environment). Create `{evidenceDir}`. Resolve `source_sha` via `git rev-parse HEAD` for the report header.

### 2. Execute with In-Session Triage

For each scenario, in order:

1. Announce it, drive its steps through Playwright MCP, and assign a status per `{executionRules}` (integrity rule included: unperformed = `Not Run`). While driving, note visual defects on the changed screens — misaligned, overlapping, clipped, or unstyled components — as observations, even when the functional check passes; they never change the scenario's status.
2. On `Pass`: record and move on.
3. On `Fail` / `Partly Pass`: capture evidence per the rules, give the failure a severity (`{executionRules}` section 10), then **triage with the dev immediately** (interactive, per the `SKILL.md` convention — options: "A — real bug" / "B — wrong scenario"):

   > "{scenario}: expected {expected}, observed {actual} — severity {severity} (evidence: {path}). Is this (A) a real bug, or (B) a wrong scenario?"
   - **(A) Bug accepted:** state the fix you intend — the file/function suspects from the spec's changed code and the change in one or two lines, never a patch dump — and ask the dev to approve it (interactive, options: "Fix it" / "I'll fix it myself" / "Leave it open"). On **"Fix it"**, apply the fix yourself, then re-execute this scenario and any scenario the fix could affect, and update their results. On **"I'll fix it myself"**, wait; on "re-run", re-execute the same set. On **"Leave it open"**, keep the failure and move on. Never edit code before that approval. The pre-fix failure stays in the run notes as a found bug.
   - **(B) Scenario wrong:** correct the scenario per the dev's reading of the spec, re-run it, and record the corrected result. Note the correction.

4. Keep the loop going — execute, triage, fix, re-run — until every scenario has a final status or the dev says stop.
5. **Learnings:** when the loop has ended and a "B — wrong scenario" answer holds a rule that reaches beyond this ticket, propose it per `{learningsRules}` section 4 — one interactive question event. This is the only place the dev flow saves a learning; nothing is asked during the loop.

### 3. Write the Report

Fill `{reportTemplate}` into `{reportFile}` with frontmatter `mode: dev`. Include: final per-scenario results; a **Bugs Found** list (each with its severity, steps to reproduce, expected vs actual, evidence, fixed-in-session or still open); the Severity column and Failure Detail severity line per `{executionRules}` section 10; **visual observations** noted during execution (observations only — they alter no status); scenario corrections made; Failure Detail per `Fail` / `Partly Pass` with per-step results; an `## Evidence — Passed Cases` section per `{executionRules}` §4; and the count summary `Pass x, Fail y, Partly Pass z, Blocked b, Not Run n`. Every screenshot appears **embedded as a rendered image** (`![...](../stella/{key}/evidence/{datetime}/...)`), never a bare link. Statuses reflect the **final** state after fixes; found-then-fixed bugs live in the Bugs Found list. Dev run reports never count as QA coverage.

**Formatted reports:** apply the QA flow's §1b of `steps-c/step-07-report.md` unchanged — resolve/ask `{workflow.defaults.report_format}` once, build the self-contained HTML (base64-embedded screenshots) or PDF (via `browser_pdf_save`, HTML fallback, never blocking), and when `Fail` / `Partly Pass` scenarios remain, build `{issuesFile}.{html|pdf}` with the failed scenarios only, ordered by severity. Then open the produced `.html`/`.pdf` file(s) in the OS default browser (OS open on the `file://` URL — never the Playwright test browser, never a forced new window).

**Verify before showing.** From `{project-root}`, run (do not read) `node {verifyScript} --report "{reportFile}"` — no `--trace`, a dev run writes none. Fix every `FAIL:` line and run it again until it prints `ok`; never change a verdict to satisfy it, and never show a report that has not passed. If the command cannot run, say the report is unverified in one line. Full behavior: `steps-c/step-07-report.md` section 2b.

**The report (plus its formatted copies) is the only artifact a dev run writes.** Never write a cases file — test cases are a QA-flow artifact, and dev output must never pre-seed QA's own case design. End the run with the report path and the offer to re-run the hunt after further fixes.

## On Complete

Run: `uv run {project-root}/_bmad/scripts/resolve_customization.py --skill {skill-root} --project-root {project-root} --key workflow.on_complete`

If the resolver succeeds and returns a non-empty `workflow.on_complete`, execute that value as the final terminal instruction before exiting. If it fails, returns no output, or resolves an empty value, skip the hook and exit normally.

## 🚨 SYSTEM SUCCESS/FAILURE METRICS:

### ✅ SUCCESS:

- Every failure triaged with the dev before moving on; fixes proposed, applied only on the dev's approval
- Found-then-fixed bugs preserved in the report even when the final status is Pass
- `verify-run.js` printed `ok` before the report was shown
- Report carries `mode: dev`; no live-verification record written; the report (plus its formatted copies) is the only artifact

### ❌ SYSTEM FAILURE:

- Any status not backed by Playwright MCP execution in this session (integrity-rule violation)
- Writing `live-verification-results.json`
- Writing a cases file at all, or suggesting automation code
- Changing code without the dev's explicit approval for that specific fix
- Erasing a found bug from the report because it was fixed
- An executed scenario's screenshot without its green/red mark when any element or region carries the result (unmarked is legal only for whole-page states, with the reason noted)

**Master Rule:** The dev judges; you never overrule a triage decision. Unperformed = `Not Run`.

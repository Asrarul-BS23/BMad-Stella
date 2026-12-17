'use strict';

// Fixed values for the BMad-Stella v6 installer. Nothing here is asked from the
// developer at install time (user decisions, migration plan 2026-10-13/14).

const BMAD_VERSION = '6.12.2';
const BMAD_PACKAGE = `bmad-method@${BMAD_VERSION}`;

// TEA skill package, installed via `npx skills add` right after the BMad install
// step (owner/repo@tag is a git ref — pins the version, confirmed from the
// `skills` CLI's own `Source: ...git @<tag>` output).
const TEA_SKILL_REPO = 'bmad-code-org/bmad-method-test-architecture-enterprise';
const TEA_SKILL_VERSION = 'v3.6.0';
const TEA_SKILL_PACKAGE = `${TEA_SKILL_REPO}@${TEA_SKILL_VERSION}`;

// BMad Builder skill package, installed the same way after the TEA steps.
const BUILDER_SKILL_REPO = 'bmad-code-org/bmad-builder';
const BUILDER_SKILL_VERSION = 'v2.2.2';
const BUILDER_SKILL_PACKAGE = `${BUILDER_SKILL_REPO}@${BUILDER_SKILL_VERSION}`;

const JIRA_BASE_URL = 'https://stellaint.atlassian.net';
const TOKEN_HELP_URL = 'https://id.atlassian.com/manage-profile/security/api-tokens';

// Confluence page whose child pages are the project pages (titled `P-<PROJECT>`).
const CONFLUENCE_PROJECTS_PAGE = {
  url: 'https://stellaint.atlassian.net/wiki/spaces/AIL/pages/1626701832/BMAD-DOMAIN-KNOWLEDGE',
  id: '1626701832',
};
const PROJECT_PAGE_PREFIX = 'P-';
const OTHER_PROJECT = 'Other';

// Installed-project layout (relative to the project root).
const BMAD_DIR = '_bmad';
const OUTPUT_DIR = '_bmad-output';
const STELLA_OUTPUT_DIR = `${OUTPUT_DIR}/stella`;
// Atlassian credentials: one file per machine, under the home directory (user decision
// 2026-10-26). Parts are joined onto os.homedir() at run time.
const CREDENTIALS_FILE_PARTS = ['.claude', 'stella', 'credentials.env'];
const CREDENTIALS_FILE_LABEL = '~/.claude/stella/credentials.env';
// Pre-2026-10-26 project file: read once on install, then the folder is removed.
const PROJECT_TOKEN_DIR = `${STELLA_OUTPUT_DIR}/.bmad-tokens`;
const PROJECT_TOKEN_ENV_FILE = `${PROJECT_TOKEN_DIR}/.env`;
// v4 kept the same keys here; read once on upgrade, then removed with bmad-docs/.
const LEGACY_TOKEN_ENV_FILE = 'bmad-docs/.bmad-tokens/.env';
const PROJECT_JSON_FILE = `${STELLA_OUTPUT_DIR}/project.json`;
// Per-machine project context, generated in the background by the worker after install.
const PROJECT_CONTEXT_DIR = `${STELLA_OUTPUT_DIR}/project-context`;
const PROJECT_CONTEXT_LOG = `${PROJECT_CONTEXT_DIR}/.state/worker.log`;

// Lines the installer guarantees in .gitignore (each on its own line, added once).
// .agents/ and .tea/ are created by the `skills` CLI (TEA skill install), not by us —
// fixed paths it chooses, not configurable like _bmad/. .playwright-mcp/ is the
// Playwright MCP server's own output folder (screenshots etc.), created on demand.
const GITIGNORE_LINES = [
  '_bmad/',
  '_bmad-output/',
  '.claude/',
  '.env',
  '.agents/',
  '.tea/',
  '.playwright-mcp/',
];
const GITIGNORE_HEADER = '# BMad-Stella (added by the installer)';

// v4 leftovers removed on every install; `_bmad/` is removed on a re-run only.
const V4_LEFTOVERS = ['.bmad-core', 'bmad-docs', '.claude/commands/BMad'];

// BMad install flags (user decisions). Project name and user name are filled at run time.
const BMAD_INSTALL_FLAGS = {
  tools: 'claude-code',
  modules: 'bmm',
  communicationLanguage: 'English',
  documentOutputLanguage: 'English',
  outputFolder: OUTPUT_DIR,
  userSkillLevel: 'intermediate',
  projectKnowledge: 'docs',
};
const USER_NAME_FALLBACK = 'stella-dev';

// TEA skill install flags (user decision): Claude Code only, all skills in the
// repo. Scope (project) and method (symlink) are the `skills` CLI's own defaults.
const TEA_SKILL_INSTALL_FLAGS = { agent: 'claude-code', skill: '*' };

// Builder skill install flags (user decision 2026-11-23): only the skills that
// build a skill, workflow or agent. Never `bmad-bmb-setup` (its cleanup removes
// _bmad/core/ and _bmad/_config/) and not `bmad-module-builder` (we do not ship
// BMad modules). `bmad-eval-runner` is left out for now: it needs an API key and
// fails on Windows as shipped; a Stella version that runs in the background on
// the user's own Claude login is planned.
const BUILDER_SKILL_INSTALL_FLAGS = {
  agent: 'claude-code',
  skill: ['bmad-workflow-builder', 'bmad-agent-builder'],
};

// Where the Builder skills put what they make (user decision 2026-11-23). The
// Builder's own default, `{project-root}/skills`, is not a folder Claude Code
// loads skills from. Written by builder-setup.js.
const BUILDER_OUTPUT_FOLDER = '{project-root}/.claude/skills';
const BUILDER_REPORTS_FOLDER = `{project-root}/${OUTPUT_DIR}/builder-reports`;
const BUILDER_PERSISTENT_FACTS = [
  'Create a new skill in {project-root}/.claude/skills/ (this project only). ' +
    'When the user asks for a user-level skill (one for all their projects), create it in ~/.claude/skills/ instead. ' +
    'Claude Code loads skills from these two folders only.',
  // Both builders offer an eval run through `bmad-eval-runner`, which is not installed.
  'The bmad-eval-runner skill is not installed here. Do not offer or run evals.',
];

// `[modules.tea]` answers written into _bmad/config.toml right after the TEA
// skill step — what `bmad setup tea` would write, so a fresh install passes
// every TEA skill's config gate without a manual chat step (plan:
// tea-module/tea-setup-automation-plan.md). The live defaults are read from the
// installed bmod.toml ([[bmod.config_questions]]); this ordered list is the
// fallback when that file is missing or unparsable (matches TEA v3.6.0).
const TEA_CONFIG_FALLBACK_DEFAULTS = [
  ['test_artifacts', '{project-root}/_bmad-output/test-artifacts'],
  ['tea_use_playwright_utils', 'true'],
  ['tea_use_pactjs_utils', 'true'],
  ['tea_pact_mcp', 'mcp'],
  ['tea_browser_automation', 'auto'],
  ['tea_execution_mode', 'auto'],
  ['tea_capability_probe', 'true'],
  ['test_stack_type', 'auto'],
  ['test_framework', 'auto'],
  ['auto_validate', 'true'],
  ['auto_heal_failures', 'true'],
  ['max_healing_iterations', '3'],
  ['use_mcp_healing', 'true'],
];
// Stella answers that differ from TEA's defaults (user decision 2026-11-17):
// the flow mandates Playwright MCP, so browser automation is pinned to mcp.
const TEA_CONFIG_OVERRIDES = { tea_browser_automation: 'mcp' };

const MIN_NODE = { major: 20, minor: 10 };
// BMad's render scripts declare `requires-python >= 3.11`. When no such Python is
// on PATH the installer adds a uv-managed one (system Python untouched).
const MIN_PYTHON = { major: 3, minor: 11 };
const PYTHON_INSTALL_VERSION = '3.12';
const UV_INSTALL_URL = 'https://docs.astral.sh/uv/getting-started/installation/';

// Atlassian's official remote MCP server, registered per project in Claude Code's
// local scope (as v4 did). The dev logs in once via /mcp in Claude Code.
const ATLASSIAN_MCP = {
  name: 'atlassian',
  transport: 'http',
  url: 'https://mcp.atlassian.com/v2/mcp',
};
// Old endpoints an earlier install may have registered. register() removes the
// entry and adds the current url in its place.
const STALE_ATLASSIAN_MCP_URLS = [
  'https://mcp.atlassian.com/v1/sse', // retired 2026-06-30
  'https://mcp.atlassian.com/v1/mcp', // deprecated, removed 2027-03-01
];

// Playwright MCP servers — browser automation and the Playwright test runner.
// Registered once per machine (`-s user`), not per project: shared across every
// project on the machine, so unlike Atlassian MCP they are never removed by uninstall.
const PLAYWRIGHT_MCP_SERVERS = [
  { name: 'playwright', command: 'npx', args: ['-y', '@playwright/mcp@latest'] },
  { name: 'playwright-test', command: 'npx', args: ['playwright', 'run-test-mcp-server'] },
];

// ---- Stella layer (Task 11) ----
const STELLA_CUSTOM_DIR = `${BMAD_DIR}/custom/stella`; // checklists, utils, friction.json, guard.json
const CLAUDE_DIR = '.claude';
const CLAUDE_SKILLS_DIR = `${CLAUDE_DIR}/skills`;
const STELLA_CLAUDE_DIR = `${CLAUDE_DIR}/stella`; // project hooks live in .claude/stella/hooks/
const STELLA_HOOKS_DIR = `${STELLA_CLAUDE_DIR}/hooks`;
// Pre-v6 project-hook location. No longer written, but a prior install may still have
// registered commands under it in settings.local.json — cleaned up on re-install.
const LEGACY_BMAD_HOOKS_DIR = `${CLAUDE_DIR}/bmad-hooks`;
const SETTINGS_LOCAL = `${CLAUDE_DIR}/settings.local.json`;

const STELLA_SKILLS = [
  'stella-build',
  'caveman',
  'stella-pr-review',
  'stella-domain-expert',
  'stella-project-context',
  'stella-tea-live-testing',
  'stella-investigate',
];

// Stella skills no longer shipped: still removed on re-run and uninstall, so older
// installs do not keep them. stella-security: its checks run in stella-build's review.
const RETIRED_STELLA_SKILLS = ['stella-security'];

// Official skills removed after the BMad install because a Stella version replaces
// them (bmad-build-auto only loops bmad-build). Re-runs reinstall BMad, so this
// runs every time. No official file is edited; the folders are simply not kept.
const BMAD_SKILLS_REMOVED = ['bmad-build', 'bmad-build-auto', 'bmad-project-context'];

// BMad's own list of the skills it installed (first column = folder name under .claude/skills/).
// Uninstall removes exactly these, so a developer's own `bmad-*` skills stay.
const BMAD_SKILL_MANIFEST = `${BMAD_DIR}/_config/skill-manifest.csv`;

// Project-level hooks copied to .claude/stella/hooks/<name>/ and registered in
// settings.local.json.
const PROJECT_HOOKS = [
  {
    name: 'friction-logger',
    events: {
      SessionStart: { file: 'session-start.js' },
      SessionEnd: { file: 'session-end.js' },
    },
  },
  {
    name: 'pr-review-guard',
    events: {
      PreToolUse: {
        file: 'pre-tool-use.js',
        matcher: 'Edit|MultiEdit|Write|NotebookEdit|Bash|PowerShell|Agent|Task',
      },
    },
  },
  {
    name: 'memory',
    events: {
      // Checks for a new calendar day and spawns daily-job.js detached when so.
      UserPromptSubmit: { file: 'user-prompt-submit.js' },
      // Injects MEMORY.md + domain-map.md (verbatim, if present) once per session,
      // on stella-build kickoff only. Replaces personalization-inject, which is no
      // longer registered (source kept at stella/hooks/project/personalization-inject/,
      // unused).
      UserPromptExpansion: { file: 'user-prompt-expansion.js' },
    },
  },
];

// Folders under _bmad-output/stella/ created when missing (never emptied).
const OUTPUT_FOLDERS = [
  'domain-knowledge',
  'reviewer',
  'investigations',
  'bmad-logs',
  'cache/jira',
  'memory/.state',
  'memory/episodes',
  'memory/semantic',
  'memory/lessons',
  'memory/constraints',
];

const FRICTION_DEFAULTS = { triggerStatuses: ['done'] };
// Friction-log Confluence page per project, keyed by the project page id the picker saves.
// The log pages are the children of BMAD SEMANTIC LOGS
// (https://stellaint.atlassian.net/wiki/spaces/AIL/pages/1481244674). A project not listed
// here, and "Other", keep their friction reports local only.
// [project page id, logs page id]
const FRICTION_LOGS_PAGES = Object.freeze(
  Object.fromEntries([
    ['1626308638', '1481277441'], // LEADRSC → LEADRS-LOGS
    ['1626669098', '1481080837'], // RISK MONITOR → RM-LOGS
    ['1626177572', '1481244689'], // SAFV → SAFV-LOGS
    ['1626472481', '1481244697'], // QuarryConnect → QuarryConnect-LOGS
    ['1626243144', '1481113604'], // DRE → DRE-LOGS
    ['1626177587', '1536819234'], // SLS → SLS-Backend-LOGS (backend only, user decision 2026-10-29)
    ['1626439720', '1536426002'], // TEC → TEC-LOGS
  ]),
);
const GUARD_DEFAULTS = { enabled: true };

// ---- User-level install (`install` once per machine + `/stella-init` per project) ----
// Design: tea-module/rnd-docs/user-level-install-design.md (decisions L1-L7).
// Everything lives under ~/.claude/; parts are joined onto the home folder at run time.
const STELLA_HOME_PARTS = ['.claude', 'stella'];
// Runnable copy of this package (tools/ + stella/ + production dependencies). The
// `/stella-init` skill and the init-check hook run it — no npx, no network.
const APP_DIR_PARTS = [...STELLA_HOME_PARTS, 'app'];
// One pinned BMad + TEA install kept as the master copy; only its _bmad/ is copied
// into projects. Its .claude/skills/ are copied to ~/.claude/skills/ once.
const TEMPLATE_DIR_PARTS = [...STELLA_HOME_PARTS, 'bmad-template'];
const MACHINE_STATE_PARTS = [...STELLA_HOME_PARTS, 'machine.json'];
const USER_SKILLS_PARTS = ['.claude', 'skills'];
const USER_SETTINGS_PARTS = ['.claude', 'settings.json'];
// Project name the template is installed with; replaced with the real one on copy.
const TEMPLATE_PROJECT_NAME = 'STELLA_TEMPLATE';
// Files inside _bmad/ that carry the project name.
const PROJECT_NAME_FILES = ['config.toml', 'bmm/config.yaml', 'core/config.yaml'];
// Written into the template's _bmad/ and so into every project copy: a project whose
// marker id differs from the template's is refreshed at session start (L2). A _bmad/
// without it came from the per-project installer and is never touched automatically.
const TEMPLATE_MARKER = '.stella-template.json';

// Shipped only at user level (plugin or ~/.claude/skills/), never copied into a project.
const USER_LEVEL_ONLY_SKILLS = ['stella-init'];
// The session-start check: "run /stella-init" hint and the automatic template refresh.
const INIT_CHECK_HOOK = {
  name: 'init-check',
  events: { SessionStart: { file: 'session-start.js' } },
};

// The `bmad-stella` plugin: skills + hooks for the CLI, the VS Code extension and the
// Claude Desktop Code tab (one shared ~/.claude/ plugin store).
const PLUGIN = {
  name: 'bmad-stella',
  marketplace: 'stella',
  source: 'Asrarul-BS23/BMad-Stella',
};

// Anthropic's official `claude-security` plugin, installed from the official
// marketplace next to ours. Independent of PLUGIN: a developer who answers no to
// the bmad-stella plugin question still gets it, because it is a security tool and
// not part of the Stella skill/hook layer. Installed only when absent, and never
// uninstalled or reinstalled by us — the plugin store is shared with every other
// project on the machine.
// `--scope user`: for this developer, in every project (the CLI default, kept
// explicit). `--config live_view=true`: the plugin's own manifest option that
// draws the live map while a scan runs.
const SECURITY_PLUGIN = {
  name: 'claude-security',
  marketplace: 'claude-plugins-official',
  source: 'anthropics/claude-plugins-official',
  installFlags: '--scope user --config live_view=true',
};

// Written next to our hooks and helpers so Node runs them as CommonJS even when
// the host project's package.json declares "type": "module" (nearest package.json wins).
const COMMONJS_PACKAGE_JSON = '{\n  "type": "commonjs"\n}\n';

module.exports = {
  STELLA_CUSTOM_DIR,
  CLAUDE_DIR,
  CLAUDE_SKILLS_DIR,
  STELLA_CLAUDE_DIR,
  STELLA_HOOKS_DIR,
  LEGACY_BMAD_HOOKS_DIR,
  SETTINGS_LOCAL,
  STELLA_SKILLS,
  RETIRED_STELLA_SKILLS,
  BMAD_SKILLS_REMOVED,
  BMAD_SKILL_MANIFEST,
  PROJECT_HOOKS,
  OUTPUT_FOLDERS,
  FRICTION_DEFAULTS,
  FRICTION_LOGS_PAGES,
  GUARD_DEFAULTS,
  BMAD_VERSION,
  BMAD_PACKAGE,
  TEA_SKILL_REPO,
  TEA_SKILL_VERSION,
  TEA_SKILL_PACKAGE,
  TEA_SKILL_INSTALL_FLAGS,
  BUILDER_SKILL_REPO,
  BUILDER_SKILL_VERSION,
  BUILDER_SKILL_PACKAGE,
  BUILDER_SKILL_INSTALL_FLAGS,
  BUILDER_OUTPUT_FOLDER,
  BUILDER_REPORTS_FOLDER,
  BUILDER_PERSISTENT_FACTS,
  TEA_CONFIG_FALLBACK_DEFAULTS,
  TEA_CONFIG_OVERRIDES,
  JIRA_BASE_URL,
  TOKEN_HELP_URL,
  CONFLUENCE_PROJECTS_PAGE,
  PROJECT_PAGE_PREFIX,
  OTHER_PROJECT,
  BMAD_DIR,
  OUTPUT_DIR,
  STELLA_OUTPUT_DIR,
  CREDENTIALS_FILE_PARTS,
  CREDENTIALS_FILE_LABEL,
  PROJECT_TOKEN_DIR,
  PROJECT_TOKEN_ENV_FILE,
  LEGACY_TOKEN_ENV_FILE,
  PROJECT_JSON_FILE,
  PROJECT_CONTEXT_DIR,
  PROJECT_CONTEXT_LOG,
  GITIGNORE_LINES,
  GITIGNORE_HEADER,
  V4_LEFTOVERS,
  BMAD_INSTALL_FLAGS,
  USER_NAME_FALLBACK,
  MIN_NODE,
  MIN_PYTHON,
  PYTHON_INSTALL_VERSION,
  UV_INSTALL_URL,
  ATLASSIAN_MCP,
  STALE_ATLASSIAN_MCP_URLS,
  PLAYWRIGHT_MCP_SERVERS,
  COMMONJS_PACKAGE_JSON,
  STELLA_HOME_PARTS,
  APP_DIR_PARTS,
  TEMPLATE_DIR_PARTS,
  MACHINE_STATE_PARTS,
  USER_SKILLS_PARTS,
  USER_SETTINGS_PARTS,
  TEMPLATE_PROJECT_NAME,
  PROJECT_NAME_FILES,
  TEMPLATE_MARKER,
  USER_LEVEL_ONLY_SKILLS,
  INIT_CHECK_HOOK,
  PLUGIN,
  SECURITY_PLUGIN,
};

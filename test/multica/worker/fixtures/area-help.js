// The commands of the areas for area-cli.js, with the arguments, options and types of the official program. The words are not
// its own.
import { OUT } from './area-cli.js';

const NAMES = { // what every area may read for names
  'agent list': ['', 'List agents in the workspace', 'include-archived   Include archived agents', OUT],
  'squad list': ['', 'List squads in the workspace', OUT],
  'runtime list': ['', 'List runtimes in the workspace', OUT],
  'project list': ['', 'List projects in the workspace', OUT],
  'issue list': ['', 'List issues in the workspace', 'limit int   How many, 1 to 100', 'offset int   How many to skip', 'sort string   By which column', 'direction string   asc or desc',
    'fields string   JSON output only: these fields', 'include-closed   Cancelled ones too', 'assignee-id string   Whose', OUT],
};
const SETTINGS = ['name string   Name', 'description string   Description', 'instructions string   Instructions', 'instructions-file string   Read the instructions from a UTF-8 file',
  'runtime-id string   Runtime', 'runtime-config string   Runtime config as JSON string', 'model string   Model', 'thinking-level string   Effort', 'service-tier string   Speed',
  'custom-args string   Arguments as JSON array', 'mcp-config string   Servers as JSON, treated as secret material', 'mcp-config-stdin   Read them from stdin', 'mcp-config-file string   Read them from a file',
  'visibility string   private or workspace (legacy)', 'permission-mode string   private or public_to', 'public-to-workspace   Everybody', 'public-to-member strings   These members',
  'max-concurrent-tasks int32   How many at once (1-50)', 'conversation-starters string   As a JSON array', OUT];
const ENV = ['custom-env string   Environment variables as JSON object', 'custom-env-stdin   Read them from stdin', 'custom-env-file string   Read them from a file'];
const needed = (options, ...names) => options.map(x => names.includes(x.split(' ')[0]) ? x + ' (required)' : x);
const SQUAD = ['name string   Name', 'description string   Description', 'leader string   Leading agent, name or ID', 'instructions string   Instructions',
  'instructions-file string   Read the instructions from a UTF-8 file', 'avatar-url string   Picture, such as emoji:🚀', 'handoff-mode string   leader or direct', OUT];
const MEMBER = 'member-id string   Member or agent ID (required)';

export const AGENTS = {
  ...NAMES,
  'agent get': ['<id>', 'Get agent details', OUT],
  'agent create': ['', 'Create a new agent', ...needed(SETTINGS, 'name', 'runtime-id'), ...ENV],
  'agent update': ['<id>', 'Update an agent', ...SETTINGS, 'status string   Status'],
  'agent copy': ['<source-agent-id>', 'Copy an agent into a new one', ...SETTINGS, ...ENV, 'no-skills   Without its skills'],
  'agent archive': ['<id>', 'Archive an agent', OUT],
  'agent restore': ['<id>', 'Restore an archived agent', OUT],
  'agent tasks': ['<id>', 'List runs for an agent', 'limit int   How many per page (1-200)', 'before string   Cursor of the page before', OUT],
  'agent avatar': ['<id>', 'Upload a picture', 'file string   Path to the picture (required)', OUT],
  'agent skills list': ['<agent-id>', 'List skills assigned to an agent', OUT],
  'agent skills add': ['<agent-id>', 'Add skills to an agent', 'skill-ids strings   Skill IDs', OUT],
  'agent skills set': ['<agent-id>', 'Set the skills of an agent', 'skill-ids strings   Skill IDs', OUT],
  'agent skills remove': ['<agent-id>', 'Remove skills from an agent', 'skill-ids strings   Skill IDs', OUT],
  'agent env get': ['<agent-id>', 'Print the environment variables of an agent', 'show-values   In cleartext', OUT],
  'agent env set': ['<agent-id>', 'Replace the environment variables of an agent', ...ENV, OUT],
  'agent mcp list': ['<agent-id>', 'List the servers of an agent', OUT],
  'agent mcp add': ['<agent-id> <server-id>', 'Give a server to an agent', OUT],
  'agent mcp enable': ['<agent-id> <server-id>', 'Turn a server on', OUT],
  'agent mcp disable': ['<agent-id> <server-id>', 'Turn a server off', OUT],
  'agent mcp remove': ['<agent-id> <server-id>', 'Take a server away', OUT],
};

export const SQUADS = {
  ...NAMES,
  'squad get': ['<squad-id>', 'Get squad details', OUT],
  'squad create': ['', 'Create a new squad', ...needed(SQUAD, 'name')],
  'squad update': ['<squad-id>', 'Update a squad', ...SQUAD],
  'squad delete': ['<squad-id>', 'Delete (archive) a squad', OUT],
  'squad briefs': ['<squad-id>', 'Show what each agent is told', 'agent string   Only this one', OUT],
  'squad export': ['<squad-id-or-name>', 'Export a squad', 'out string   Archive path', 'dir string   Folder', OUT],
  'squad activity': ['<issue-id> <outcome>', 'Record an evaluation', 'reason string   Why', OUT],
  'squad member list': ['<squad-id>', 'List members of a squad', OUT],
  'squad member add': ['<squad-id>', 'Add a member', MEMBER, 'type string   agent or member', 'role string   Role', OUT],
  'squad member remove': ['<squad-id>', 'Remove a member', MEMBER, 'type string   agent or member', OUT],
  'squad member set-role': ['<squad-id>', 'Change a role', MEMBER, 'member-type string   agent or member', 'role string   New role (required)', OUT],
};

const AUTOPILOT = ['title string   Title', 'description string   What to do in a run', 'agent string   Agent, name or ID; one of --agent, --squad, --squad-id is required', 'squad string   Squad, name or ID',
  'squad-id string   Squad ID', 'mode string   create_issue or run_only', 'project string   Project ID', 'issue-title-template string   Title of its issues, with {{date}}',
  'subscriber stringArray   Member who is told, again for more', OUT];
const TRIGGER = ['cron string   Cron expression (required for --kind schedule)', 'timezone string   Time zone', 'label string   Name', 'event-filters-file string   Read the filters from a file', OUT];

export const AUTOPILOTS = {
  ...NAMES,
  'autopilot list': ['', 'List autopilots in the workspace', 'status string   Only these', 'full-id   Long IDs in the table', OUT],
  'autopilot get': ['<id>', 'Get autopilot details', 'show-secrets   With live webhook credentials', OUT],
  'autopilot create': ['', 'Create a new autopilot', ...needed(AUTOPILOT, 'title', 'mode')],
  'autopilot update': ['<id>', 'Update an autopilot', ...AUTOPILOT, 'status string   active or paused', 'clear-subscribers   Tell nobody'],
  'autopilot delete': ['<id>', 'Delete an autopilot'],
  'autopilot trigger': ['<id>', 'Start one run by hand', OUT],
  'autopilot runs': ['<id>', 'List runs of an autopilot', 'limit int   How many (default 20)', 'offset int   How many to skip', OUT],
  'autopilot deliveries': ['<id>', 'List webhook deliveries of an autopilot', 'limit int   How many', 'offset int   How many to skip', OUT],
  'autopilot trigger-list': ['<autopilot-id>', 'List triggers of an autopilot', 'full-id   Long IDs in the table', OUT],
  'autopilot trigger-add': ['<autopilot-id>', 'Add a trigger', 'kind string   schedule or webhook', ...TRIGGER],
  'autopilot trigger-update': ['<autopilot-id> <trigger-id>', 'Update a trigger', 'enabled   On or off (default true)', ...TRIGGER, 'clear-event-filters   Take every event'],
  'autopilot trigger-delete': ['<autopilot-id> <trigger-id>', 'Delete a trigger'],
  'autopilot trigger-rotate-url': ['<autopilot-id> <trigger-id>', 'Give a webhook a new address', 'yes   Do not ask', OUT],
};

const PROJECT = ['title string   Title', 'description string   Description', 'status string   Status', 'icon string   Icon, an emoji', 'lead string   Lead, member or agent',
  'start-date string   First day, YYYY-MM-DD', 'due-date string   Last day, YYYY-MM-DD', 'visibility string   workspace or private', 'member stringArray   Who sees a private one', OUT];
const RESOURCE = ['url string   Address of the repository', 'default-branch-hint string   Main branch', 'sparse-paths strings   Only these folders', 'local-path string   Folder on a machine',
  'daemon-id string   The machine', 'ref-label string   Name of the folder', 'execution-mode string   in_place or worktree', 'ref string   What to check out', 'label string   Name', OUT];

export const PROJECTS = {
  ...NAMES,
  'issue list': [...NAMES['issue list'], 'project string   Only of this project'],
  'project list': ['', 'List projects in the workspace', 'status strings   Only these', 'archived   Archived ones', 'limit int   Page size', 'offset int   How many to skip', OUT],
  'project get': ['<id>', 'Get project details', OUT],
  'project create': ['', 'Create a new project', ...needed(PROJECT, 'title'), 'repo stringArray   With this repository, again for more', 'workflow string   Workflow'],
  'project update': ['<id>', 'Update a project', ...PROJECT],
  'project status': ['<id> <status>', 'Change the status of a project', OUT],
  'project delete': ['<id>', 'Delete a project', OUT],
  'project archive': ['<id>', 'Archive a project', OUT],
  'project overview': ['<id>', 'Show all parts of a project', OUT],
  'project progress': ['<id>', 'Show how far a project is', 'history   By week', 'by string   assignee or label', OUT],
  'project checkin-silent': ['<id>', 'End a check of a project without a message', 'note string   What it saw (required)', OUT],
  'project edit-description': ['<id>', 'Replace a part of the description', 'old string   This', 'new string   By this', 'old-file string   From a file', 'new-file string   From a file', OUT],
  'project member list': ['<project-id>', 'List members of a project', OUT],
  'project resource list': ['<project-id>', 'List resources of a project', 'full-id   Long IDs in the table', OUT],
  'project resource add': ['<project-id>', 'Attach a resource', 'type string   github_repo or local_directory', ...RESOURCE],
  'project resource update': ['<project-id> <resource-id>', 'Edit a resource', ...RESOURCE, 'clear-sparse-paths   All folders', 'clear-label   No name', 'position int32   Place in the list'],
  'project resource remove': ['<project-id> <resource-id>', 'Detach a resource', OUT],
};

const RULE = ['agent-id string   Agent to wake', 'instruction string   What to do then', 'instruction-file string   Read it from a file', 'kind string   event, at, every or cron',
  'mode string   once or continuous', 'event strings   Kinds of events', 'filter-actor-type string   member or agent (requires --filter-actor-id)', 'filter-actor-id string   Whose change',
  'filter-agent-id string   Whose run', 'task-id string   Which run', 'parent string   Comment to answer', 'after string   In a while, such as 10m', 'at string   A moment', 'every string   Such as 1h',
  'cron string   Cron expression', 'timezone string   Time zone', 'expires-in string   Ends after', 'expires-at string   Ends at', 'on-timeout string   end or wake', 'until-status string   This status',
  'until-assignee string   Assigned to', 'until-label string   With this label', 'until-property string   Property and value', 'until-children-done   Sub-issues are done', 'stage int32   Up to this stage',
  'until-pr string   checks, merged or conflicts', 'until-issue string   Another issue', 'until-issue-state string   done, ended, in_review or blocked', 'max-fires int32   How often at most', OUT];

export const WAKEUPS = {
  ...NAMES,
  'issue wakeup list': ['<issue-id>', 'List wakeups of an issue', OUT],
  'issue wakeup get': ['<issue-id> <wakeup-id>', 'Get a wakeup', OUT],
  'issue wakeup create': ['<issue-id>', 'Create a wakeup', ...RULE],
  'issue wakeup update': ['<issue-id> <wakeup-id>', 'Replace a wakeup', ...RULE],
  'issue wakeup disable': ['<issue-id> <wakeup-id>', 'Turn a wakeup off', OUT],
  'issue wakeup trigger': ['<issue-id> <wakeup-id>', 'Wake the agent now', OUT],
  'issue wakeup delete': ['<issue-id> <wakeup-id>', 'Delete a wakeup', OUT],
  'issue wakeup checkin': ['<issue-id> <wakeup-id>', 'End a check without a comment', 'note string   What it found'],
  'issue wakeup events': ['', 'List kinds of events'],
  'issue wakeup runs': ['<issue-id> <wakeup-id>', 'List the latest runs of a wakeup', OUT],
};

const ENTRY = 'key string   Name of the value (required)';

export const METADATA = {
  'issue metadata list': ['<issue-id>', 'List the metadata of an issue', OUT],
  'issue metadata get': ['<issue-id>', 'Get one value', ENTRY, OUT],
  'issue metadata set': ['<issue-id>', 'Set one value', ENTRY, 'value string   The value (required)', 'type string   string, number or bool', OUT],
  'issue metadata delete': ['<issue-id>', 'Delete one value', ENTRY, OUT],
};

const TEXT = ['content string   Text', 'content-stdin   Read the text from stdin', 'content-file string   Read the text from a UTF-8 file'];
const SEEN = ['visibility string   workspace or members', 'visible-to strings   Member IDs, "" for none'];
const REVISION = 'base-revision int   The version it was made from';

export const SKILLS = {
  ...NAMES,
  'agent skills add': AGENTS['agent skills add'],
  'agent skills remove': AGENTS['agent skills remove'],
  'skill list': ['', 'List skills in the workspace', OUT],
  'skill get': ['<id>', 'Get skill details', OUT, 'with-content   With the text of every file'],
  'skill create': ['', 'Create a new skill', 'name string   Name (required)', 'description string   Description', ...TEXT, 'config string   Settings as JSON', ...SEEN, OUT],
  'skill update': ['<id>', 'Update a skill', 'name string   Name', 'description string   Description', ...TEXT, 'config string   Settings as JSON', ...SEEN, REVISION, OUT],
  'skill delete': ['<id>', 'Delete a skill', 'yes   Do not ask'],
  'skill import': ['', 'Import a skill', 'url string   Where from', 'file string   A local archive', 'dir string   A local folder', 'on-conflict string   fail, overwrite, rename or skip', OUT],
  'skill refresh': ['<id>', 'Download a skill anew', OUT],
  'skill search': ['<query>', 'Search for skills to install', OUT],
  'skill files list': ['<skill-id>', 'List files of a skill', OUT, 'with-content   With their text'],
  'skill files upsert': ['<skill-id>', 'Write a file of a skill', 'path string   Path (required)', 'content string   Text (required)', ...TEXT.slice(1), REVISION, OUT],
  'skill files delete': ['<skill-id> <file-id>', 'Delete a file of a skill', REVISION],
  'skill label list': ['<skill-id>', 'List labels on a skill', 'full-id   Long IDs', OUT],
  'skill label add': ['<skill-id> <label-id>', 'Put a label on a skill', 'full-id   Long IDs', OUT],
  'skill label remove': ['<skill-id> <label-id>', 'Take a label off a skill', 'full-id   Long IDs', OUT],
};

export const MACHINES = {
  ...NAMES,
  'runtime usage': ['<runtime-id>', 'Get token usage for a runtime', OUT, 'days int   How many days (max 365)'],
  'runtime activity': ['<runtime-id>', 'Get runs of a runtime by the hour', OUT],
  'runtime rename': ['<runtime-id> <name>', 'Name a runtime', 'machine   Every runtime of its machine', OUT],
  'runtime concurrency': ['<runtime-id> <limit|none>', 'Limit the runs at once', OUT],
  'runtime update': ['<runtime-id>', 'Update the program of a machine', 'target-version string   Version (required)', 'wait   Wait for the end', OUT],
  'runtime delete': ['<runtime-id>', 'Delete a runtime', 'cascade   Take it from its agents first', OUT],
  'runtime profile list': ['', 'List custom runtimes', OUT],
  'runtime profile create': ['', 'Create a custom runtime', 'command-name string   Program (required)', OUT],
  'runtime profile set-path': ['<profile-id>', 'Set the path of a program', 'path string   Path (required)'],
};

export const PEOPLE = {
  'workspace member invite': ['<email> [workspace-id|slug|prefix]', 'Invite a member by email', 'role string   member or admin (default "member")', OUT],
};

const LABEL = ['name string   Name', 'color string   Such as #3b82f6', 'description string   Description', OUT];
export const LABELS = {
  'label list': ['', 'List labels in the workspace', OUT, 'full-id   Long IDs', 'resource-type string   issue or skill'],
  'label get': ['<id>', 'Get label details', OUT],
  'label create': ['', 'Create a new label', ...needed(LABEL, 'name', 'color'), 'resource-type string   issue or skill (default "issue")'],
  'label update': ['<id>', 'Update a label', ...LABEL],
  'label delete': ['<id>', 'Delete a label', OUT],
};

const PROPERTY = ['name string   Name', 'description string   Description', 'icon string   Name of a picture', 'option stringArray   "Name" or "Name:#rrggbb" (repeatable)', OUT];
export const PROPERTIES = {
  'property list': ['', 'List property definitions', OUT, 'include-archived   Archived ones too'],
  'property get': ['<id-or-name>', 'Show a property definition', OUT],
  'property create': ['', 'Create a property definition', ...needed(PROPERTY, 'name'), 'type string   text, number, select and others (required)'],
  'property update': ['<id-or-name>', 'Update a property definition', ...PROPERTY],
  'property archive': ['<id-or-name>', 'Archive a property definition', OUT],
  'property unarchive': ['<id-or-name>', 'Restore a property definition', OUT],
};

export const REPOS = {
  'repo list': ['', 'List repositories of the workspace', OUT],
  'repo add': ['[url]...', 'Add repositories to the workspace', 'url stringArray   Address (repeatable)', 'description string   Description', 'sparse-paths strings   Only these folders', 'clear-sparse-paths   All folders again', OUT],
  'repo remove': ['[url]...', 'Remove repositories from the workspace', 'url stringArray   Address (repeatable)', OUT],
  'repo checkout': ['<url>', 'Check out a repository', 'ref string   Branch, tag or commit', 'fresh   Start over'],
};

const SERVER = ['server-config string   Its settings as JSON', 'server-config-stdin   Read them from stdin', 'server-config-file string   Read them from a file', OUT];
export const TOOLS = {
  'workspace mcp list': ['[workspace-id|slug|prefix]', 'List the servers of the workspace', OUT],
  'workspace mcp add': ['<server-name> [workspace-id|slug|prefix]', 'Add a server', ...SERVER],
  'workspace mcp update': ['<server-id> [workspace-id|slug|prefix]', 'Rename or replace a server', 'name string   Name', ...SERVER],
  'workspace mcp remove': ['<server-id> [workspace-id|slug|prefix]', 'Remove a server', OUT],
};

const SPACE = ['name string   Name', 'description string   Description', 'description-stdin   Read it from stdin', 'context string   What agents are told', 'context-stdin   Read it from stdin',
  'issue-prefix string   Start of the issue keys', OUT];
export const WORKSPACE = {
  'workspace get': ['[workspace-id|slug|prefix]', 'Get workspace details', OUT],
  'workspace update': ['[workspace-id|slug|prefix]', 'Update a workspace', ...SPACE],
  'workspace create': ['', 'Create a workspace', 'slug string   Slug', ...SPACE],
  'workspace switch': ['<workspace-id|slug|prefix>', 'Set the default workspace'],
};

const YES = 'yes   Do not ask', TO = 'visibility string   workspace or private', ONE_ISSUE = 'issue string   This issue, by key or ID';
export const INBOX = {
  ...NAMES,
  'inbox list': ['', 'List notifications', 'project string   On issues of this project', 'type string   Of this kind', 'unread   Only unread ones', ONE_ISSUE,
    'since string   Since a time, or a span back from now (2h, 1d, 1w)', 'archived   Archived ones instead', 'snoozed   Snoozed issues instead', OUT],
  'inbox count': ['', 'Show how many are unread', OUT],
  'inbox read': ['[<id>...]', 'Mark notifications read', ONE_ISSUE, 'all   All of them (needs --yes)', YES, OUT],
  'inbox unread': ['<id>...', 'Mark notifications unread', OUT],
  'inbox archive': ['[<id>...]', 'Archive notifications', 'all   All of them (needs --yes)', 'read   Those that were read (needs --yes)', 'completed   Those of finished issues (needs --yes)', YES, OUT],
  'inbox unarchive': ['<id>...', 'Restore archived notifications', OUT],
  'inbox snooze': ['[<id>... | --issue <issue>] --until <time>', 'Snooze issues until a time', ONE_ISSUE, 'until string   When it comes back: a time, a span or a day', OUT],
  'inbox unsnooze': ['[<id>... | --issue <issue>]', 'End the snooze on issues', ONE_ISSUE, 'discard   Remove the reminder', OUT],
};

const JSON_FIRST = 'output string   Output format: table or json (default "json")', WHERE = 'scope string   workspace, private or all', WHY = 'message string   Line for the history';
const CONTENT = ['content string   Text in Markdown', 'content-file string   Read the text from a UTF-8 file', 'content-stdin   Read the text from stdin'];
const READ_AT = 'base-revision int   Revision that was read (required)', INTO = (flag, about) => flag + ' string   Folder ID, or "root" for the top level' + about;
export const DOCS = {
  ...NAMES,
  'doc list': ['', 'List docs and folders', WHERE, OUT],
  'doc search': ['<query>', 'Search docs', WHERE, 'limit int   How many at most (50)', OUT],
  'doc get': ['<doc-id>', 'Get a doc with its content', 'output string   Output format: json or content (default "json")'],
  'doc create': ['', 'Create a doc', 'title string   Title', WHY, ...CONTENT, JSON_FIRST, INTO('folder', ''), TO],
  'doc update': ['<doc-id>', 'Update a doc', 'title string   Title', WHY, ...CONTENT, JSON_FIRST, READ_AT],
  'doc edit': ['<doc-id>', 'Replace quoted text in a doc', 'old string   Text to replace', 'old-file string   Read it from a UTF-8 file', 'new string   What takes its place',
    'new-file string   Read it from a UTF-8 file', 'replace-all   Everywhere', WHY, JSON_FIRST],
  'doc move': ['<doc-id>', 'Move a doc', INTO('folder', ' (required)'), TO, JSON_FIRST],
  'doc history': ['<doc-id>', 'List the versions of a doc', 'version int   Show this one with its content',
    'output string   Output format: table or json for the list (default table); json or content with --version (default json)'],
  'doc restore': ['<doc-id>', 'Restore a version of a doc', 'version int   Number of the version (required)', READ_AT, WHY, JSON_FIRST],
  'doc comment list': ['<doc-id>', 'List the discussions on a doc', 'thread string   Only this one', 'include-resolved   Resolved ones too', OUT],
  'doc comment add': ['<doc-id>', 'Reply in a discussion', 'parent string   Comment to reply to (required)', ...CONTENT, JSON_FIRST],
  'doc folder list': ['', 'List folders', WHERE, OUT],
  'doc folder create': ['', 'Create a folder', 'title string   Title (required)', INTO('parent', ''), TO, JSON_FIRST],
  'doc folder update': ['<folder-id>', 'Rename a folder', 'title string   Title (required)', JSON_FIRST],
  'doc folder move': ['<folder-id>', 'Move a folder', INTO('parent', ' (required)'), TO, JSON_FIRST],
};

const FULL = 'full-id   Full IDs in the table', MANY = ['status', 'priority', 'assignee', 'creator', 'project-filter', 'project-status', 'label', 'relation', 'due', 'property', 'negate'];
const SWITCHES = ['include-no-assignee', 'include-no-project', 'agent-running', 'agent-idle', 'unread', 'show-sub-issues', 'dry-run'];
const WORDS = ['created', 'updated', 'view-mode', 'grouping', 'table-grouping', 'swimlane-grouping', 'gantt-zoom', 'sort', 'direction'];
const DEFINITION = [...MANY.map(x => x + ' stringArray   Filter by this'), ...SWITCHES.map(x => x + '   Switch this'), ...WORDS.map(x => x + ' string   Set this'),
  'definition-file string   JSON file with the definition', 'visibility string   private or workspace', JSON_FIRST];
export const VIEWS = {
  ...NAMES,
  'label list': ['', 'List labels', OUT],
  'view list': ['', 'List saved views', 'scope string   workspace, my or project', 'project string   Of this project', OUT, FULL],
  'view get': ['<view>', 'Get the definition of a view', JSON_FIRST],
  'view issues': ['<view>', 'List the issues of a view', 'limit int   How many, 1 to 100 (default 50)', 'cursor string   Page after this one', 'today string   Day (YYYY-MM-DD) that counts as today',
    'timezone string   Time zone of the days', OUT, FULL, 'fields string   JSON output only: these fields'],
  'view create': ['', 'Create a saved view', 'name string   Name (required, at most 80 characters)', 'scope string   workspace, my or project', 'project string   Project it belongs to',
    'scope-variant string   Tab', ...DEFINITION],
  'view update': ['<view>', 'Change a saved view', 'name string   New name', 'scope-variant string   New tab', ...DEFINITION, 'clear-filters   Drop every filter first'],
  'view duplicate': ['<view>', 'Copy a saved view', 'name string   Name of the copy', ...DEFINITION, 'clear-filters   Drop every filter first'],
  'view delete': ['<view>', 'Delete a saved view', OUT],
};

const PROMPT = ['description string   Description', 'prompt string   What it says', 'prompt-file string   Read it from a UTF-8 file', 'prompt-stdin   Read it from stdin',
  'allow-external-file   A file from anywhere', 'agent string   Agent, name or ID', 'squad string   Squad, name or ID', 'visibility string   private or public', OUT];
export const QUICK_ACTIONS = {
  ...NAMES,
  'quick-action list': ['', 'List quick actions', OUT, 'include-archived   Archived ones too', FULL],
  'quick-action get': ['<id-or-name>', 'Show one quick action', JSON_FIRST],
  'quick-action create': ['', 'Create a quick action', 'name string   Name (required, at most 32 characters)', ...PROMPT],
  'quick-action update': ['<id-or-name>', 'Update a quick action', 'name string   New name', ...PROMPT, 'clear-target   For nobody', 'status string   active or archived'],
  'quick-action archive': ['<id-or-name>', 'Archive a quick action', OUT],
  'quick-action restore': ['<id-or-name>', 'Restore a quick action', OUT],
  'quick-action delete': ['<id-or-name>', 'Delete a quick action', OUT],
  'quick-action run': ['<id-or-name> <issue-id>', 'Run a quick action on an issue', OUT, 'dry-run   Only show the comment'],
};

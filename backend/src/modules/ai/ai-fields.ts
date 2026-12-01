/** Every feature that spends tokens; the usage row is keyed by it. */
export const AI_FEATURES = [
  'chat',
  'summarize',
  'tasksFromText',
  'write',
  'agent',
  'whatsappBot',
] as const;
export type AiFeature = (typeof AI_FEATURES)[number];

/** Entities the summarize endpoint accepts. */
export const AI_SUMMARIZE_ENTITY_TYPES = ['task', 'thread', 'channel', 'doc'] as const;
export type AiSummarizeEntityType = (typeof AI_SUMMARIZE_ENTITY_TYPES)[number];

/** Rewrites the assistant applies to a text the user typed. */
export const AI_WRITE_ACTIONS = ['improve', 'shorten', 'translate', 'fixGrammar'] as const;
export type AiWriteAction = (typeof AI_WRITE_ACTIONS)[number];

/** Scheduled agents of the workspace. */
export const AI_AGENT_TYPES = ['dailySummary', 'overdueDigest', 'bugTriage'] as const;
export type AiAgentType = (typeof AI_AGENT_TYPES)[number];

/** Read-only tools: they never change the workspace. */
export const AI_READ_TOOL_NAMES = [
  'search_tasks',
  'get_task',
  'list_overdue',
  'list_unassigned',
  'summarize_list',
  'my_tasks',
  'member_tasks',
  'workload',
  'list_members',
  'list_lists',
  'list_statuses',
] as const;
export type AiReadToolName = (typeof AI_READ_TOOL_NAMES)[number];

/**
 * Tools that write. Each one runs through the same service the HTTP route uses, so
 * the permission of the requester decides everything: the assistant can never do
 * what the person asking could not do by hand.
 */
export const AI_WRITE_TOOL_NAMES = [
  'create_task',
  'update_task',
  'assign_task',
  'move_task',
  'comment_task',
  'create_list',
] as const;
export type AiWriteToolName = (typeof AI_WRITE_TOOL_NAMES)[number];

/** Tools the model may run on the server, always with the permissions of the user. */
export const AI_TOOL_NAMES = [...AI_READ_TOOL_NAMES, ...AI_WRITE_TOOL_NAMES] as const;
export type AiToolName = AiReadToolName | AiWriteToolName;

export const MAX_AI_PROMPT_LENGTH = 4000;

/** Text accepted by summarize/tasks-from-text/write. */
export const MAX_AI_TEXT_LENGTH = 20_000;

export const MAX_AI_AGENT_NAME_LENGTH = 120;
export const MAX_CRON_LENGTH = 120;

/** Turns of the conversation replayed to the model (older ones are dropped). */
export const MAX_HISTORY_MESSAGES = 20;

/** Characters of a single message kept in the context window. */
export const MAX_CONTEXT_MESSAGE_CHARS = 4000;

/** Characters of the result of one tool call. */
export const MAX_TOOL_RESULT_CHARS = 6000;

/**
 * Rounds of tool calling before the answer is forced. A write usually costs three
 * rounds (find the task, resolve the member, write), so the budget has room for it.
 */
export const MAX_TOOL_ROUNDS = 6;

/** Items any tool returns in one call. */
export const MAX_TOOL_ITEMS = 20;

/** Members and Lists one lookup tool returns. */
export const MAX_TOOL_MEMBERS = 50;
export const MAX_TOOL_LISTS = 50;

/** Tasks one write tool may touch in a single call. */
export const MAX_WRITE_TASKS = 10;

/** Entities read to build the context of the summarize endpoint. */
export const MAX_SUMMARY_ITEMS = 50;

/** Tasks one proposal of tasks-from-text may hold. */
export const MAX_PROPOSED_TASKS = 20;

/** Requests to the AI one user may fire per minute. */
export const AI_RATE_LIMIT = 20;
export const AI_RATE_WINDOW_MS = 60_000;

/** Timeout and attempts of every call to the provider. */
export const AI_REQUEST_TIMEOUT_MS = 60_000;
export const AI_REQUEST_ATTEMPTS = 2;

/** Tasks one agent run reads. */
export const MAX_AGENT_TASKS = 100;

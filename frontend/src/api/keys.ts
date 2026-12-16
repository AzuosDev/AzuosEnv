/** Chaves de cache do TanStack Query. Toda query do app sai daqui. */
export const queryKeys = {
  session: () => ['session'] as const,
  me: () => ['me'] as const,
  sessions: () => ['sessions'] as const,
  notificationSettings: () => ['notification-settings'] as const,
  pushPublicKey: () => ['push-public-key'] as const,
  workspaces: () => ['workspaces'] as const,
  workspace: (workspaceId: string) => ['workspaces', workspaceId] as const,
  tree: (workspaceId: string) => ['workspaces', workspaceId, 'tree'] as const,
  inboxCounts: (workspaceId: string) => ['workspaces', workspaceId, 'inbox', 'counts'] as const,
  members: (workspaceId: string) => ['workspaces', workspaceId, 'members'] as const,
  invites: (workspaceId: string) => ['workspaces', workspaceId, 'invites'] as const,
  teams: (workspaceId: string) => ['workspaces', workspaceId, 'teams'] as const,
  space: (workspaceId: string, spaceId: string) =>
    ['workspaces', workspaceId, 'spaces', spaceId] as const,
  folder: (workspaceId: string, folderId: string) =>
    ['workspaces', workspaceId, 'folders', folderId] as const,
  list: (workspaceId: string, listId: string) =>
    ['workspaces', workspaceId, 'lists', listId] as const,
  statusSet: (workspaceId: string, statusSetId: string) =>
    ['workspaces', workspaceId, 'status-sets', statusSetId] as const,
  permissions: (workspaceId: string, resourceType: string, resourceId: string) =>
    ['workspaces', workspaceId, 'permissions', resourceType, resourceId] as const,
  archived: (workspaceId: string) => ['workspaces', workspaceId, 'archived'] as const,
  trash: (workspaceId: string) => ['workspaces', workspaceId, 'trash'] as const,
  listStatuses: (workspaceId: string, listId: string) =>
    ['workspaces', workspaceId, 'lists', listId, 'statuses'] as const,
  tags: (workspaceId: string, spaceId?: string) =>
    ['workspaces', workspaceId, 'tags', spaceId ?? 'all'] as const,
  views: (workspaceId: string, locationType: string, locationId: string) =>
    ['workspaces', workspaceId, 'views', locationType, locationId] as const,
  tasks: (workspaceId: string, params: Record<string, unknown>) =>
    ['workspaces', workspaceId, 'tasks', params] as const,
  task: (workspaceId: string, idOrCustomId: string) =>
    ['workspaces', workspaceId, 'tasks', 'detail', idOrCustomId] as const,
  subtasks: (workspaceId: string, idOrCustomId: string) =>
    ['workspaces', workspaceId, 'tasks', 'detail', idOrCustomId, 'subtasks'] as const,
  comments: (workspaceId: string, idOrCustomId: string) =>
    ['workspaces', workspaceId, 'tasks', 'detail', idOrCustomId, 'comments'] as const,
  taskActivity: (workspaceId: string, idOrCustomId: string) =>
    ['workspaces', workspaceId, 'tasks', 'detail', idOrCustomId, 'activity'] as const,
  attachments: (workspaceId: string, idOrCustomId: string) =>
    ['workspaces', workspaceId, 'tasks', 'detail', idOrCustomId, 'attachments'] as const,
  dependencies: (workspaceId: string, idOrCustomId: string) =>
    ['workspaces', workspaceId, 'tasks', 'detail', idOrCustomId, 'dependencies'] as const,
  customFields: (workspaceId: string, scope: string, scopeId: string) =>
    ['workspaces', workspaceId, 'custom-fields', scope, scopeId] as const,
  timeEntries: (workspaceId: string, taskId: string) =>
    ['workspaces', workspaceId, 'time', 'entries', taskId] as const,
  /** Lançamentos de um dia do próprio usuário; alimenta a régua da Home. */
  dayEntries: (workspaceId: string, day: string) =>
    ['workspaces', workspaceId, 'time', 'entries', 'day', day] as const,
  timer: (workspaceId: string) => ['workspaces', workspaceId, 'time', 'timer'] as const,
  workload: (workspaceId: string, params: Record<string, unknown>) =>
    ['workspaces', workspaceId, 'workload', params] as const,
  activityFeed: (workspaceId: string, params: Record<string, unknown>) =>
    ['workspaces', workspaceId, 'activity', params] as const,
  taskDependencies: (workspaceId: string, taskIds: string[]) =>
    ['workspaces', workspaceId, 'dependencies', taskIds.join(',')] as const,
  inbox: (workspaceId: string, tab: string) =>
    ['workspaces', workspaceId, 'inbox', 'list', tab] as const,
  replies: (workspaceId: string) => ['workspaces', workspaceId, 'replies'] as const,
  assignedComments: (workspaceId: string, status: string) =>
    ['workspaces', workspaceId, 'assigned-comments', status] as const,
  reminders: (workspaceId: string, status: string) =>
    ['workspaces', workspaceId, 'reminders', status] as const,
  myTasks: (workspaceId: string) => ['workspaces', workspaceId, 'my-tasks'] as const,
  /** Payload único da Home; o dia entra na chave porque o recorte é dele. */
  home: (workspaceId: string, day: string) => ['workspaces', workspaceId, 'home', day] as const,
  favorites: (workspaceId: string) => ['workspaces', workspaceId, 'favorites'] as const,
  recent: (workspaceId: string) => ['workspaces', workspaceId, 'recent'] as const,
  search: (workspaceId: string, term: string) =>
    ['workspaces', workspaceId, 'search', term] as const,
  timesheet: (workspaceId: string, userId: string, weekStart: string) =>
    ['workspaces', workspaceId, 'timesheets', 'grid', userId, weekStart] as const,
  weekEntries: (workspaceId: string, userId: string, weekStart: string) =>
    ['workspaces', workspaceId, 'timesheets', 'entries', userId, weekStart] as const,
  timesheetApprovals: (workspaceId: string) =>
    ['workspaces', workspaceId, 'timesheets', 'approvals'] as const,
  dashboards: (workspaceId: string) => ['workspaces', workspaceId, 'dashboards'] as const,
  dashboard: (workspaceId: string, dashboardId: string) =>
    ['workspaces', workspaceId, 'dashboards', dashboardId] as const,
  cardData: (workspaceId: string, dashboardId: string, cardId: string, params: unknown) =>
    ['workspaces', workspaceId, 'dashboards', dashboardId, 'cards', cardId, params] as const,
  automations: (workspaceId: string, params: Record<string, unknown>) =>
    ['workspaces', workspaceId, 'automations', params] as const,
  automation: (workspaceId: string, automationId: string) =>
    ['workspaces', workspaceId, 'automations', 'detail', automationId] as const,
  automationRuns: (workspaceId: string, automationId: string) =>
    ['workspaces', workspaceId, 'automations', 'detail', automationId, 'runs'] as const,
  automationRecipes: (workspaceId: string) =>
    ['workspaces', workspaceId, 'automations', 'recipes'] as const,
  templates: (workspaceId: string, type: string) =>
    ['workspaces', workspaceId, 'templates', type] as const,
  channels: (workspaceId: string, params: Record<string, unknown>) =>
    ['workspaces', workspaceId, 'channels', 'list', params] as const,
  channel: (workspaceId: string, channelId: string) =>
    ['workspaces', workspaceId, 'channels', 'detail', channelId] as const,
  messages: (workspaceId: string, channelId: string) =>
    ['workspaces', workspaceId, 'channels', 'detail', channelId, 'messages'] as const,
  channelAttachments: (workspaceId: string, channelId: string) =>
    ['workspaces', workspaceId, 'channels', 'detail', channelId, 'attachments'] as const,
  channelReads: (workspaceId: string, channelId: string) =>
    ['workspaces', workspaceId, 'channels', 'detail', channelId, 'reads'] as const,
  messageReplies: (workspaceId: string, messageId: string) =>
    ['workspaces', workspaceId, 'messages', messageId, 'replies'] as const,
  chatActivity: (workspaceId: string) => ['workspaces', workspaceId, 'chat-activity'] as const,
  docs: (workspaceId: string, tab: string, locationType?: string, locationId?: string) =>
    ['workspaces', workspaceId, 'docs', tab, locationType ?? 'any', locationId ?? 'any'] as const,
  doc: (workspaceId: string, docId: string) =>
    ['workspaces', workspaceId, 'docs', 'detail', docId] as const,
  docPages: (workspaceId: string, docId: string) =>
    ['workspaces', workspaceId, 'docs', 'detail', docId, 'pages'] as const,
  docPage: (workspaceId: string, pageId: string) =>
    ['workspaces', workspaceId, 'pages', pageId] as const,
  pageComments: (workspaceId: string, pageId: string) =>
    ['workspaces', workspaceId, 'pages', pageId, 'comments'] as const,
  pageVersions: (workspaceId: string, pageId: string) =>
    ['workspaces', workspaceId, 'pages', pageId, 'versions'] as const,
  publicDoc: (token: string) => ['public', 'docs', token] as const,
  planner: (workspaceId: string, from: string, to: string) =>
    ['workspaces', workspaceId, 'planner', from, to] as const,
  calendarEvents: (workspaceId: string, from: string, to: string) =>
    ['workspaces', workspaceId, 'calendar', from, to] as const,
  goalFolders: (workspaceId: string) => ['workspaces', workspaceId, 'goal-folders'] as const,
  goals: (workspaceId: string, params: Record<string, unknown>) =>
    ['workspaces', workspaceId, 'goals', params] as const,
  goal: (workspaceId: string, goalId: string) =>
    ['workspaces', workspaceId, 'goals', 'detail', goalId] as const,
  forms: (workspaceId: string) => ['workspaces', workspaceId, 'forms'] as const,
  form: (workspaceId: string, formId: string) =>
    ['workspaces', workspaceId, 'forms', 'detail', formId] as const,
  publicForm: (token: string) => ['public', 'forms', token] as const,
  sprintFolders: (workspaceId: string) => ['workspaces', workspaceId, 'sprint-folders'] as const,
  sprintFolder: (workspaceId: string, sprintFolderId: string) =>
    ['workspaces', workspaceId, 'sprint-folders', 'detail', sprintFolderId] as const,
  aiUsage: (workspaceId: string) => ['workspaces', workspaceId, 'ai', 'usage'] as const,
  aiAgents: (workspaceId: string) => ['workspaces', workspaceId, 'ai', 'agents'] as const,
  whiteboards: (workspaceId: string, locationType?: string, locationId?: string) =>
    ['workspaces', workspaceId, 'whiteboards', locationType ?? 'any', locationId ?? 'any'] as const,
  whiteboard: (workspaceId: string, whiteboardId: string) =>
    ['workspaces', workspaceId, 'whiteboards', 'detail', whiteboardId] as const,
  githubIntegrations: (workspaceId: string) =>
    ['workspaces', workspaceId, 'integrations', 'github'] as const,
  googleIntegration: (workspaceId: string) =>
    ['workspaces', workspaceId, 'integrations', 'google'] as const,
  googleCalendars: (workspaceId: string) =>
    ['workspaces', workspaceId, 'integrations', 'google', 'calendars'] as const,
  webhooks: (workspaceId: string) => ['workspaces', workspaceId, 'webhooks'] as const,
  webhookDeliveries: (workspaceId: string, webhookId: string) =>
    ['workspaces', workspaceId, 'webhooks', webhookId, 'deliveries'] as const,
  waAccess: (workspaceId: string) => ['workspaces', workspaceId, 'whatsapp', 'access'] as const,
  waMyAccess: (workspaceId: string) =>
    ['workspaces', workspaceId, 'whatsapp', 'access', 'me'] as const,
  waTeamAlerts: (workspaceId: string) =>
    ['workspaces', workspaceId, 'whatsapp', 'team-alerts'] as const,
  waConnection: (workspaceId: string) =>
    ['workspaces', workspaceId, 'whatsapp', 'connection'] as const,
  waQrCode: (workspaceId: string) =>
    ['workspaces', workspaceId, 'whatsapp', 'connection', 'qr'] as const,
  waTemplates: (workspaceId: string) =>
    ['workspaces', workspaceId, 'whatsapp', 'templates'] as const,
  waConversations: (workspaceId: string, params: Record<string, unknown>) =>
    ['workspaces', workspaceId, 'whatsapp', 'conversations', 'list', params] as const,
  waConversation: (workspaceId: string, conversationId: string) =>
    ['workspaces', workspaceId, 'whatsapp', 'conversations', 'detail', conversationId] as const,
  waMessages: (workspaceId: string, conversationId: string) =>
    [
      'workspaces',
      workspaceId,
      'whatsapp',
      'conversations',
      'detail',
      conversationId,
      'messages',
    ] as const,
  waContacts: (workspaceId: string, term: string) =>
    ['workspaces', workspaceId, 'whatsapp', 'contacts', term] as const,
  waQuickReplies: (workspaceId: string, conversationId: string, term: string) =>
    ['workspaces', workspaceId, 'whatsapp', 'quick-replies', conversationId, term] as const,
  waQuickRepliesAll: (workspaceId: string, term: string) =>
    ['workspaces', workspaceId, 'whatsapp', 'quick-replies', 'all', term] as const,
  waBot: (workspaceId: string) => ['workspaces', workspaceId, 'whatsapp', 'bot'] as const,
  waBotRules: (workspaceId: string) =>
    ['workspaces', workspaceId, 'whatsapp', 'bot', 'rules'] as const,
  waOverview: (workspaceId: string, params: Record<string, unknown>) =>
    ['workspaces', workspaceId, 'whatsapp', 'overview', params] as const,
  apiKeys: () => ['api-keys'] as const,
  auditLogs: (workspaceId: string, params: Record<string, unknown>) =>
    ['workspaces', workspaceId, 'audit-logs', params] as const,
} as const;

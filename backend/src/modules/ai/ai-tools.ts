import { MAX_TOOL_ITEMS, MAX_WRITE_TASKS } from './ai-fields';
import { AiToolDefinition } from './ai-provider';

const TASK_REF = 'Id ou id visível da tarefa (ex.: AZD-142).';
const LIST_REF = 'Id da List ou o nome dela, como o usuário falou.';
const MEMBER_REF = 'Id, e-mail ou nome do membro.';

/**
 * Tools the model may ask for. Every one of them runs on the server with the
 * permissions of the user, so the answer never shows what they cannot open and no
 * write ever lands where the person asking could not write by hand.
 */
export const AI_READ_TOOLS: AiToolDefinition[] = [
  {
    name: 'search_tasks',
    description:
      'Busca tarefas do workspace por nome ou id visível (ex.: AZD-142). Use para encontrar uma tarefa citada pelo usuário.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['query'],
      properties: {
        query: { type: 'string', description: 'Texto do nome ou prefixo do id visível.' },
        limit: { type: 'integer', minimum: 1, maximum: MAX_TOOL_ITEMS },
      },
    },
  },
  {
    name: 'get_task',
    description: 'Detalhes de uma tarefa pelo id ou pelo id visível, com status e prazo.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['idOrCustomId'],
      properties: {
        idOrCustomId: { type: 'string', description: TASK_REF },
      },
    },
  },
  {
    name: 'list_overdue',
    description: 'Tarefas abertas com prazo vencido, do workspace inteiro ou de uma List.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        listId: { type: 'string', description: 'Opcional: restringe a uma List.' },
        limit: { type: 'integer', minimum: 1, maximum: MAX_TOOL_ITEMS },
      },
    },
  },
  {
    name: 'list_unassigned',
    description:
      'Tarefas abertas sem responsável, do workspace inteiro ou de uma List. Use antes de distribuir trabalho.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        list: { type: 'string', description: `Opcional. ${LIST_REF}` },
        limit: { type: 'integer', minimum: 1, maximum: MAX_TOOL_ITEMS },
      },
    },
  },
  {
    name: 'summarize_list',
    description:
      'Números de uma List: tarefas por grupo de status, atrasadas, sem responsável e abertas.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['listId'],
      properties: {
        listId: { type: 'string', description: LIST_REF },
      },
    },
  },
  {
    name: 'my_tasks',
    description: 'Tarefas do próprio usuário por seção (atrasadas, hoje, próximos 7 dias, depois).',
    parameters: { type: 'object', additionalProperties: false, properties: {} },
  },
  {
    name: 'member_tasks',
    description:
      'Tarefas atribuídas a um membro, no workspace inteiro ou numa List, com o total, quantas estão atrasadas e a quebra por status e por List. Use para responder "quantas tarefas fulano tem".',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['member'],
      properties: {
        member: { type: 'string', description: MEMBER_REF },
        list: { type: 'string', description: `Opcional. ${LIST_REF}` },
        scope: {
          type: 'string',
          enum: ['open', 'overdue', 'all'],
          description: 'open (padrão) ignora concluídas; all inclui concluídas e fechadas.',
        },
        limit: { type: 'integer', minimum: 1, maximum: MAX_TOOL_ITEMS },
      },
    },
  },
  {
    name: 'workload',
    description:
      'Carga do time: quantas tarefas abertas e atrasadas cada membro tem, mais o total sem responsável. Use para comparar membros ou ver quem está sobrecarregado. Tarefa com dois responsáveis conta para os dois.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        list: { type: 'string', description: `Opcional. ${LIST_REF}` },
      },
    },
  },
  {
    name: 'list_members',
    description:
      'Membros ativos do workspace com nome, e-mail e cargo. Use para achar o id de quem vai assumir uma tarefa.',
    parameters: { type: 'object', additionalProperties: false, properties: {} },
  },
  {
    name: 'list_lists',
    description:
      'Lists que o usuário enxerga, com o Space de cada uma. Use para achar onde criar ou mover uma tarefa.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        query: { type: 'string', description: 'Opcional: parte do nome da List.' },
      },
    },
  },
  {
    name: 'list_statuses',
    description:
      'Statuses válidos de uma List, com o grupo (notStarted, active, done, closed). Use antes de mudar o status de uma tarefa.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['listId'],
      properties: {
        listId: { type: 'string', description: LIST_REF },
      },
    },
  },
];

/** Tools that change the workspace. */
export const AI_WRITE_TOOLS: AiToolDefinition[] = [
  {
    name: 'create_task',
    description:
      'Cria uma tarefa numa List. Só use depois de confirmar a List; o nome vem no imperativo.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['list', 'name'],
      properties: {
        list: { type: 'string', description: LIST_REF },
        name: { type: 'string', description: 'Nome curto da tarefa, no imperativo.' },
        descriptionText: { type: 'string', description: 'Descrição em texto puro.' },
        status: { type: 'string', description: 'Nome do status ou o grupo dele.' },
        priority: { type: 'string', enum: ['urgent', 'high', 'normal', 'low', 'none'] },
        type: { type: 'string', enum: ['task', 'bug', 'milestone', 'meeting'] },
        assignees: {
          type: 'array',
          items: { type: 'string', description: MEMBER_REF },
          description: 'Responsáveis. Deixe vazio quando o usuário não disser quem é.',
        },
        dueAt: { type: 'string', description: 'Prazo em UTC ISO 8601 já calculado.' },
        estimateMinutes: { type: 'integer', minimum: 0 },
        parent: { type: 'string', description: 'Opcional: tarefa-mãe, para criar uma subtarefa.' },
      },
    },
  },
  {
    name: 'update_task',
    description:
      'Altera campos de uma tarefa existente: nome, descrição, status, prioridade, tipo, prazo ou estimativa. Mande só o que muda.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['idOrCustomId'],
      properties: {
        idOrCustomId: { type: 'string', description: TASK_REF },
        name: { type: 'string' },
        descriptionText: { type: 'string' },
        status: {
          type: 'string',
          description: 'Nome do status ou o grupo (use done para concluir).',
        },
        priority: { type: 'string', enum: ['urgent', 'high', 'normal', 'low', 'none'] },
        type: { type: 'string', enum: ['task', 'bug', 'milestone', 'meeting'] },
        dueAt: { type: 'string', description: 'Prazo em UTC ISO 8601; null tira o prazo.' },
        estimateMinutes: { type: 'integer', minimum: 0 },
      },
    },
  },
  {
    name: 'assign_task',
    description:
      'Define os responsáveis de uma ou várias tarefas. add soma aos atuais, replace troca todos e remove tira os informados.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['tasks', 'assignees'],
      properties: {
        tasks: {
          type: 'array',
          maxItems: MAX_WRITE_TASKS,
          items: { type: 'string', description: TASK_REF },
        },
        assignees: { type: 'array', items: { type: 'string', description: MEMBER_REF } },
        mode: { type: 'string', enum: ['add', 'replace', 'remove'] },
      },
    },
  },
  {
    name: 'move_task',
    description: 'Move uma tarefa para outra List.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['idOrCustomId', 'list'],
      properties: {
        idOrCustomId: { type: 'string', description: TASK_REF },
        list: { type: 'string', description: LIST_REF },
      },
    },
  },
  {
    name: 'comment_task',
    description:
      'Escreve um comentário na tarefa, assinado pelo usuário. Use para registrar uma decisão ou um aviso.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['idOrCustomId', 'text'],
      properties: {
        idOrCustomId: { type: 'string', description: TASK_REF },
        text: { type: 'string', description: 'Texto do comentário.' },
      },
    },
  },
  {
    name: 'create_list',
    description: 'Cria uma List dentro de um Space. Use só quando o usuário pedir a List nova.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['space', 'name'],
      properties: {
        space: { type: 'string', description: 'Id do Space ou o nome dele.' },
        name: { type: 'string' },
        description: { type: 'string' },
        folderId: { type: 'string', description: 'Opcional: id do Folder (só o id).' },
      },
    },
  },
];

export const AI_TOOLS: AiToolDefinition[] = [...AI_READ_TOOLS, ...AI_WRITE_TOOLS];

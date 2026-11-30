import {
  CalendarDays,
  ChartColumn,
  CircleCheckBig,
  Clock,
  FileText,
  MessageSquare,
  MessagesSquare,
  Presentation,
  Settings,
  Sparkles,
  Target,
  Zap,
  type LucideIcon,
} from 'lucide-react';

/**
 * Navegação global (rail de 64 px). `ready` marca o módulo já implementado; os
 * outros abrem a página "Em construção" até a etapa deles. `hint` é a dica que
 * aparece ao passar o mouse: diz o que o módulo guarda, não só o nome dele.
 */
export const NAV_ITEMS = [
  {
    id: 'tarefas',
    label: 'Tarefas',
    hint: 'Tarefas — Spaces, Lists e as visões de Lista, Quadro, Calendário e Gantt',
    icon: CircleCheckBig,
    to: '/w/$wsId',
    ready: true,
  },
  {
    id: 'planner',
    label: 'Planner',
    hint: 'Planner — arraste as tarefas pelos dias e monte a semana',
    icon: CalendarDays,
    to: '/w/$wsId/planner',
    ready: true,
  },
  {
    id: 'chat',
    label: 'Chat',
    hint: 'Chat — canais, mensagens diretas e threads do time',
    icon: MessageSquare,
    to: '/w/$wsId/chat',
    ready: true,
  },
  {
    id: 'docs',
    label: 'Docs',
    hint: 'Docs — documentos e wiki do workspace',
    icon: FileText,
    to: '/w/$wsId/docs',
    ready: true,
  },
  {
    id: 'dashboards',
    label: 'Dashboards',
    hint: 'Dashboards — cartões e gráficos do andamento',
    icon: ChartColumn,
    to: '/w/$wsId/dashboards',
    ready: true,
  },
  {
    id: 'metas',
    label: 'Metas',
    hint: 'Metas — objetivos com alvo e progresso',
    icon: Target,
    to: '/w/$wsId/metas',
    ready: true,
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    hint: 'Central do WhatsApp — atendimento, bot e respostas rápidas',
    icon: MessagesSquare,
    to: '/w/$wsId/whatsapp',
    ready: true,
    /** Só aparece para quem tem nível no módulo do atendimento. */
    gated: true,
  },
  {
    id: 'timesheets',
    label: 'Timesheets',
    hint: 'Timesheets — horas apontadas por pessoa e período',
    icon: Clock,
    to: '/w/$wsId/timesheets',
    ready: true,
  },
  {
    id: 'automacoes',
    label: 'Automações',
    hint: 'Automações — gatilhos e ações automáticas das Lists',
    icon: Zap,
    to: '/w/$wsId/automacoes',
    ready: true,
  },
  {
    id: 'whiteboards',
    label: 'Whiteboards',
    hint: 'Whiteboards — quadro livre para rascunhar junto',
    icon: Presentation,
    to: '/w/$wsId/whiteboards',
    ready: false,
  },
  {
    id: 'ia',
    label: 'IA',
    hint: 'IA — assistente e agentes do workspace',
    icon: Sparkles,
    to: '/w/$wsId/ia',
    ready: false,
  },
] as const;

/** Configurações mora no rodapé do rail, separada dos módulos. */
export const SETTINGS_ITEM = {
  id: 'configuracoes',
  label: 'Configurações',
  hint: 'Configurações — conta, workspace, pessoas e integrações',
  icon: Settings,
  to: '/w/$wsId/configuracoes',
  ready: false,
} as const;

export type NavItem = (typeof NAV_ITEMS)[number] | typeof SETTINGS_ITEM;
export type NavTarget = NavItem['to'];

/** Itens fixos da barra inferior abaixo de 768 px; o resto entra em "Mais". */
export const BOTTOM_NAV_IDS = ['tarefas', 'planner', 'chat', 'docs'] as const;

export const BOTTOM_NAV_ITEMS = NAV_ITEMS.filter((item) =>
  (BOTTOM_NAV_IDS as readonly string[]).includes(item.id),
);

export const MORE_NAV_ITEMS: NavItem[] = [
  ...NAV_ITEMS.filter((item) => !(BOTTOM_NAV_IDS as readonly string[]).includes(item.id)),
  SETTINGS_ITEM,
];

/** Itens que dependem de acesso próprio, não só do papel no workspace. */
const GATED_NAV_IDS = NAV_ITEMS.filter((item) => 'gated' in item && item.gated).map(
  (item) => item.id as string,
);

/** Navegação visível: o WhatsApp sai da lista de quem não tem acesso. */
export function allowedNavItems<T extends { id: string }>(items: T[], waAllowed: boolean): T[] {
  return waAllowed ? items : items.filter((item) => !GATED_NAV_IDS.includes(item.id));
}

export type { LucideIcon };

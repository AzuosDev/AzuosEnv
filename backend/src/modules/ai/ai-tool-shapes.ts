import { TaskDocument } from '../tasks/schemas/task.schema';
import { contextText } from './ai-context';
import { MAX_TOOL_ITEMS } from './ai-fields';

/** Shape of a task as the model sees it: no secrets, no internal ids beyond the keys. */
export interface TaskSummary {
  id: string;
  customId: string;
  name: string;
  statusGroup: string;
  priority: string | null;
  dueAt: string | null;
  listId: string;
  assigneeIds: string[];
}

export function taskSummary(task: TaskDocument): TaskSummary {
  return {
    id: String(task._id),
    customId: task.customId,
    name: contextText(task.name, 300),
    statusGroup: task.statusGroup,
    priority: task.priority ?? null,
    dueAt: task.dueAt?.toISOString() ?? null,
    listId: String(task.listId),
    assigneeIds: task.assigneeIds.map(String),
  };
}

/** Arguments of a tool call, as the model produced them. Never trusted. */
export function argObject(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw || '{}');

    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export function argText(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }

  const clean = value.trim();

  return clean.length === 0 ? undefined : clean;
}

/** A list of references; the model sometimes sends a single string instead. */
export function argTexts(value: unknown): string[] {
  const raw = Array.isArray(value) ? value : [value];

  return raw.map((item) => argText(item)).filter((item): item is string => item !== undefined);
}

export function argBoolean(value: unknown): boolean | undefined {
  if (typeof value === 'boolean') {
    return value;
  }

  if (value === 'true' || value === 'false') {
    return value === 'true';
  }

  return undefined;
}

export function argInteger(value: unknown): number | undefined {
  const parsed = Number(value);

  return Number.isFinite(parsed) ? Math.trunc(parsed) : undefined;
}

export function argLimit(value: unknown, max: number = MAX_TOOL_ITEMS): number {
  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed < 1) {
    return max;
  }

  return Math.min(Math.trunc(parsed), max);
}

/**
 * `null` clears the field, `undefined` leaves it alone and a string has to be a
 * date the model really produced — never a phrase like "amanhã".
 */
export function argDate(value: unknown): string | null | undefined {
  if (value === null) {
    return null;
  }

  const text = argText(value);

  if (text === undefined) {
    return undefined;
  }

  const date = new Date(text);

  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

/** Accent-insensitive key used to match a name the user typed. */
export function matchKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

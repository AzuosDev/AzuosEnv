import type { Workspace } from '@/api/types';

/** Prefixo de um id de tarefa: `AZD-12` → `AZD`. */
export function taskPrefixOf(customId: string): string {
  const [prefix] = customId.split('-');

  return (prefix ?? '').toUpperCase();
}

/**
 * Workspace de um link direto de tarefa. O prefixo do id é do workspace, então
 * o link curto `/t/AZD-12` acha sozinho onde a tarefa mora.
 */
export function workspaceOfTask(workspaces: Workspace[], customId: string): Workspace | undefined {
  const prefix = taskPrefixOf(customId);

  return workspaces.find((workspace) => workspace.taskPrefix.toUpperCase() === prefix);
}

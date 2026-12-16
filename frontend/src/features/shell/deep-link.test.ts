import { describe, expect, it } from 'vitest';
import type { Workspace } from '@/api/types';
import { taskPrefixOf, workspaceOfTask } from './deep-link';

const workspaces = [
  { id: 'w1', taskPrefix: 'AZD' },
  { id: 'w2', taskPrefix: 'OPS' },
] as Workspace[];

describe('deep-link', () => {
  it('lê o prefixo do id da tarefa', () => {
    expect(taskPrefixOf('AZD-12')).toBe('AZD');
    expect(taskPrefixOf('azd-12')).toBe('AZD');
    expect(taskPrefixOf('semtraco')).toBe('SEMTRACO');
  });

  it('acha o workspace pelo prefixo', () => {
    expect(workspaceOfTask(workspaces, 'OPS-3')?.id).toBe('w2');
    expect(workspaceOfTask(workspaces, 'azd-1')?.id).toBe('w1');
  });

  it('devolve nada quando o prefixo não é de nenhum workspace do usuário', () => {
    expect(workspaceOfTask(workspaces, 'XYZ-1')).toBeUndefined();
    expect(workspaceOfTask([], 'AZD-1')).toBeUndefined();
  });
});

import { describe, expect, it } from 'vitest';
import type { Task } from '@/api/types';
import { neighbours } from './subtasks-section';

const items = ['a', 'b', 'c'].map((id) => ({ id }) as Task);

describe('neighbours', () => {
  it('sobe a primeira casa só com o próximo', () => {
    expect(neighbours(items, 'b', -1)).toEqual({ nextId: 'a' });
  });

  it('sobe no meio entre os dois vizinhos', () => {
    expect(neighbours(items, 'c', -1)).toEqual({ previousId: 'a', nextId: 'b' });
  });

  it('desce para o fim só com o anterior', () => {
    expect(neighbours(items, 'b', 1)).toEqual({ previousId: 'c' });
  });

  it('desce no meio entre os dois vizinhos', () => {
    expect(neighbours(items, 'a', 1)).toEqual({ previousId: 'b', nextId: 'c' });
  });

  it('não mexe na ponta nem no que não está na lista', () => {
    expect(neighbours(items, 'a', -1)).toBeNull();
    expect(neighbours(items, 'c', 1)).toBeNull();
    expect(neighbours(items, 'z', -1)).toBeNull();
  });
});

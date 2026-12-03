import { describe, expect, it } from 'vitest';
import { descriptionDoc } from './task-fields';

describe('descriptionDoc', () => {
  it('não gera doc quando o texto está vazio', () => {
    expect(descriptionDoc('')).toBeNull();
    expect(descriptionDoc('   \n  ')).toBeNull();
  });

  it('transforma cada linha em um parágrafo', () => {
    expect(descriptionDoc('Primeira\n\nSegunda')).toEqual({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Primeira' }] },
        { type: 'paragraph' },
        { type: 'paragraph', content: [{ type: 'text', text: 'Segunda' }] },
      ],
    });
  });
});

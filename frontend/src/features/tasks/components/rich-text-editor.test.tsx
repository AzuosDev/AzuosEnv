import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RichTextEditor } from './rich-text-editor';

const doc = {
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Fechar o caixa' }] }],
};

const search = (): Promise<never[]> => Promise.resolve([]);

describe('RichTextEditor', () => {
  it('não avisa mudança ao montar com a descrição vazia', async () => {
    const onChange = vi.fn();

    render(
      <RichTextEditor
        aria-label="Descrição da tarefa"
        value={null}
        placeholder="Escreva a descrição…"
        editable
        searchPeople={search}
        searchTasks={search}
        onChange={onChange}
      />,
    );

    await waitFor(() => {
      expect(document.querySelector('.ProseMirror')).not.toBeNull();
    });

    expect(onChange).not.toHaveBeenCalled();
  });

  it('não avisa mudança ao montar com a descrição preenchida', async () => {
    const onChange = vi.fn();

    render(
      <RichTextEditor
        aria-label="Descrição da tarefa"
        value={doc}
        placeholder="Escreva a descrição…"
        editable
        searchPeople={search}
        searchTasks={search}
        onChange={onChange}
      />,
    );

    await waitFor(() => {
      expect(document.querySelector('.ProseMirror')?.textContent).toContain('Fechar o caixa');
    });

    expect(onChange).not.toHaveBeenCalled();
  });

  it('avisa quando o documento muda de verdade', async () => {
    const onChange = vi.fn();

    render(
      <RichTextEditor
        aria-label="Descrição da tarefa"
        value={null}
        placeholder="Escreva a descrição…"
        editable
        searchPeople={search}
        searchTasks={search}
        onChange={onChange}
      />,
    );

    await waitFor(() => {
      expect(document.querySelector('.ProseMirror')).not.toBeNull();
    });

    // O jsdom não entrega digitação ao ProseMirror; a barra mexe no documento
    // do mesmo jeito e prova que a mudança de verdade continua avisando.
    await userEvent.click(screen.getByRole('button', { name: 'Lista' }));

    await waitFor(() => {
      expect(onChange).toHaveBeenCalled();
    });

    expect(onChange.mock.calls.at(-1)?.[0]).toMatchObject({ type: 'doc' });
  });
});

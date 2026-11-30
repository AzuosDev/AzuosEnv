import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { HintLayer } from './hint-layer';

function Harness() {
  return (
    <div>
      <button type="button" aria-label="Abrir IA" data-hint="Abre a IA do workspace">
        <span aria-hidden="true">✨</span>
      </button>
      <button type="button" aria-label="Fechar" />
      <button type="button" aria-keyshortcuts="Control+K" data-hint="Busca tarefas e Docs">
        Buscar…
      </button>
      <button type="button">Salvar</button>
      <p>texto solto</p>
      <HintLayer delay={0} />
    </div>
  );
}

describe('HintLayer', () => {
  it('mostra a dica do controle sob o mouse e some ao sair', async () => {
    const user = userEvent.setup();

    render(<Harness />);
    await user.hover(screen.getByRole('button', { name: 'Abrir IA' }));

    expect(await screen.findByText('Abre a IA do workspace')).toBeInTheDocument();

    await user.hover(screen.getByText('texto solto'));

    await waitFor(() => {
      expect(screen.queryByText('Abre a IA do workspace')).not.toBeInTheDocument();
    });
  });

  it('troca de dica entre um controle e outro', async () => {
    const user = userEvent.setup();

    render(<Harness />);
    await user.hover(screen.getByRole('button', { name: 'Abrir IA' }));
    await screen.findByText('Abre a IA do workspace');

    await user.hover(screen.getByRole('button', { name: 'Fechar' }));

    expect(await screen.findByText('Fechar')).toBeInTheDocument();
  });

  it('mostra o atalho declarado no controle', async () => {
    const user = userEvent.setup();

    render(<Harness />);
    await user.hover(screen.getByRole('button', { name: /Buscar/ }));

    expect(await screen.findByText('Busca tarefas e Docs')).toBeInTheDocument();
    expect(screen.getByText('Ctrl K')).toBeInTheDocument();
  });

  it('não repete rótulo que já está na tela', async () => {
    const user = userEvent.setup();

    render(<Harness />);
    await user.hover(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => {
      expect(document.querySelector('[data-hint-layer]')).toBeNull();
    });
  });

  it('mostra a dica também no foco pelo teclado', async () => {
    const user = userEvent.setup();

    render(<Harness />);
    await user.tab();

    expect(await screen.findByText('Abre a IA do workspace')).toBeInTheDocument();
  });
});

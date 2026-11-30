import { describe, expect, it, vi } from 'vitest';
import { installSnapshot, subscribeInstall } from './prompt-store';

/** Evento do navegador que não é construível: o teste imita o contrato. */
function fakePrompt(): Event {
  const event = new Event('beforeinstallprompt', { cancelable: true });

  Object.assign(event, {
    prompt: () => Promise.resolve(),
    userChoice: Promise.resolve({ outcome: 'accepted' as const }),
  });

  return event;
}

describe('prompt-store', () => {
  it('guarda o convite do navegador, avisa os inscritos e bloqueia a barrinha', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeInstall(listener);
    const event = fakePrompt();

    window.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(listener).toHaveBeenCalled();
    expect(installSnapshot().prompt).toBe(event);

    unsubscribe();
  });

  it('appinstalled zera o convite e marca o app como instalado', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeInstall(listener);

    window.dispatchEvent(new Event('appinstalled'));

    expect(installSnapshot()).toEqual({ prompt: null, standalone: true });

    unsubscribe();
    listener.mockClear();
    window.dispatchEvent(new Event('appinstalled'));

    expect(listener).not.toHaveBeenCalled();
  });
});

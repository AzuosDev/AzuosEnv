import { describe, expect, it } from 'vitest';
import {
  captureTitle,
  findHintTarget,
  formatKeys,
  hintOf,
  hintTextOf,
  visibleText,
} from './hint-text';

function mount(html: string): HTMLElement {
  const host = document.createElement('div');

  host.innerHTML = html;
  document.body.append(host);

  return host;
}

describe('hintTextOf', () => {
  it('prefere data-hint ao aria-label', () => {
    const host = mount(
      '<button aria-label="Nova tarefa" data-hint="Cria uma tarefa em qualquer List"></button>',
    );

    expect(hintTextOf(host.querySelector('button')!)).toBe('Cria uma tarefa em qualquer List');
  });

  it('usa o aria-label de botão só de ícone, ignorando texto de leitor de tela', () => {
    const host = mount(
      '<button aria-label="Abrir IA"><svg aria-hidden="true"></svg><span class="sr-only">Abrir IA</span></button>',
    );

    expect(hintTextOf(host.querySelector('button')!)).toBe('Abrir IA');
  });

  it('não repete rótulo que já está escrito na tela', () => {
    const host = mount('<button aria-label="Salvar">Salvar</button>');

    expect(hintTextOf(host.querySelector('button')!)).toBeNull();
  });

  it('não repete o nome de campo que já tem label visível', () => {
    const host = mount('<label for="t">Título</label><input id="t" aria-label="Título" />');

    expect(hintTextOf(host.querySelector('input')!)).toBeNull();
  });

  it('devolve null sem rótulo algum', () => {
    const host = mount('<button>Salvar</button>');

    expect(hintTextOf(host.querySelector('button')!)).toBeNull();
  });
});

describe('visibleText', () => {
  it('desconta sr-only e ícone', () => {
    const host = mount(
      '<button><span aria-hidden="true">+</span>Nova<span class="sr-only">tarefa</span></button>',
    );

    expect(visibleText(host.querySelector('button')!)).toBe('nova');
  });
});

describe('captureTitle', () => {
  it('move o title para data-hint e apaga a dica nativa', () => {
    const host = mount('<button title="Parar cronômetro"></button>');
    const button = host.querySelector('button')!;

    captureTitle(button);

    expect(button.hasAttribute('title')).toBe(false);
    expect(button.dataset.hint).toBe('Parar cronômetro');
  });

  it('não deixa o title mais curto vencer o aria-label', () => {
    const host = mount('<button aria-label="Abrir IA" title="IA"></button>');
    const button = host.querySelector('button')!;

    captureTitle(button);

    expect(button.hasAttribute('title')).toBe(false);
    expect(button.dataset.hint).toBeUndefined();
    expect(hintTextOf(button)).toBe('Abrir IA');
  });
});

describe('formatKeys', () => {
  it('traduz o aria-keyshortcuts', () => {
    expect(formatKeys('Control+K')).toBe('Ctrl K');
    expect(formatKeys('Meta+Shift+P')).toBe('⌘ Shift P');
    expect(formatKeys('Escape')).toBe('Esc');
  });

  it('devolve null sem atalho', () => {
    expect(formatKeys(null)).toBeNull();
    expect(formatKeys('  ')).toBeNull();
  });
});

describe('findHintTarget', () => {
  it('sobe do ícone até o botão', () => {
    const host = mount('<button aria-label="Fechar"><svg></svg></button>');

    expect(findHintTarget(host.querySelector('svg'))).toBe(host.querySelector('button'));
  });

  it('respeita data-no-hint', () => {
    const host = mount('<div data-no-hint><button aria-label="Fechar"></button></div>');

    expect(findHintTarget(host.querySelector('button'))).toBeNull();
  });

  it('ignora texto solto', () => {
    const host = mount('<p>só texto</p>');

    expect(findHintTarget(host.querySelector('p'))).toBeNull();
  });
});

describe('hintOf', () => {
  it('junta texto, atalho e lado', () => {
    const host = mount(
      '<a href="#" data-hint="Chat do time" data-hint-side="right" aria-keyshortcuts="Control+K"></a>',
    );

    expect(hintOf(host.querySelector('a')!)).toEqual({
      text: 'Chat do time',
      keys: 'Ctrl K',
      side: 'right',
    });
  });

  it('cai no lado de baixo quando data-hint-side não vale', () => {
    const host = mount('<button data-hint="Dica" data-hint-side="torto"></button>');

    expect(hintOf(host.querySelector('button')!)?.side).toBe('bottom');
  });
});

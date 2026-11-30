import { describe, expect, it } from 'vitest';
import { HINT_GAP, HINT_MARGIN, placeHint } from './hint-position';

const viewport = { width: 1280, height: 800 };
const hint = { width: 200, height: 28 };

describe('placeHint', () => {
  it('abre embaixo e centralizado no alvo', () => {
    const place = placeHint({
      anchor: { left: 600, top: 100, width: 40, height: 40 },
      hint,
      viewport,
    });

    expect(place).toEqual({ left: 520, top: 140 + HINT_GAP, side: 'bottom' });
  });

  it('vira para cima quando não cabe embaixo', () => {
    const place = placeHint({
      anchor: { left: 600, top: 760, width: 40, height: 40 },
      hint,
      viewport,
    });

    expect(place.side).toBe('top');
    expect(place.top).toBe(760 - hint.height - HINT_GAP);
  });

  it('prende dentro da janela em vez de cortar', () => {
    const place = placeHint({
      anchor: { left: 1260, top: 100, width: 20, height: 20 },
      hint,
      viewport,
    });

    expect(place.left).toBe(viewport.width - hint.width - HINT_MARGIN);
  });

  it('abre à direita do rail quando pedido', () => {
    const place = placeHint({
      anchor: { left: 10, top: 300, width: 44, height: 44 },
      hint,
      viewport,
      side: 'right',
    });

    expect(place).toEqual({ left: 54 + HINT_GAP, top: 300 + 22 - 14, side: 'right' });
  });

  it('vira para a direita quando não cabe à esquerda', () => {
    const place = placeHint({
      anchor: { left: 4, top: 300, width: 44, height: 44 },
      hint,
      viewport,
      side: 'left',
    });

    expect(place.side).toBe('right');
  });
});

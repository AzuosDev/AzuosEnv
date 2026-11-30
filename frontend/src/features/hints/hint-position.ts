import type { HintSide } from './hint-text';

/** Onde a dica cabe: lado pedido, lado oposto ou o que tiver mais espaço. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Placement {
  left: number;
  top: number;
  side: HintSide;
}

/** Distância entre o alvo e a dica. */
export const HINT_GAP = 8;
/** Folga mínima até a borda da janela. */
export const HINT_MARGIN = 8;

const OPPOSITE: Record<HintSide, HintSide> = {
  top: 'bottom',
  bottom: 'top',
  left: 'right',
  right: 'left',
};

function room(side: HintSide, anchor: Box, viewport: Size): number {
  switch (side) {
    case 'top':
      return anchor.top - HINT_MARGIN;
    case 'bottom':
      return viewport.height - (anchor.top + anchor.height) - HINT_MARGIN;
    case 'left':
      return anchor.left - HINT_MARGIN;
    case 'right':
      return viewport.width - (anchor.left + anchor.width) - HINT_MARGIN;
  }
}

function needed(side: HintSide, hint: Size): number {
  return (side === 'top' || side === 'bottom' ? hint.height : hint.width) + HINT_GAP;
}

function clamp(value: number, min: number, max: number): number {
  return Math.round(Math.min(Math.max(value, min), max));
}

/**
 * Posição em coordenadas de janela (`position: fixed`). O lado vira para o
 * oposto quando não cabe e, quando nenhum dos dois cabe, fica com o maior
 * espaço; depois o eixo livre é preso dentro da janela para a dica nunca
 * nascer cortada nem criar rolagem.
 */
export function placeHint(input: {
  anchor: Box;
  hint: Size;
  viewport: Size;
  side?: HintSide;
}): Placement {
  const wanted = input.side ?? 'bottom';
  const other = OPPOSITE[wanted];
  const fits = room(wanted, input.anchor, input.viewport) >= needed(wanted, input.hint);
  const fitsOther = room(other, input.anchor, input.viewport) >= needed(other, input.hint);

  let side = wanted;

  if (!fits) {
    side =
      fitsOther ||
      room(other, input.anchor, input.viewport) > room(wanted, input.anchor, input.viewport)
        ? other
        : wanted;
  }

  const { anchor, hint, viewport } = input;
  const maxLeft = Math.max(HINT_MARGIN, viewport.width - hint.width - HINT_MARGIN);
  const maxTop = Math.max(HINT_MARGIN, viewport.height - hint.height - HINT_MARGIN);

  if (side === 'top' || side === 'bottom') {
    const top =
      side === 'top' ? anchor.top - hint.height - HINT_GAP : anchor.top + anchor.height + HINT_GAP;

    return {
      left: clamp(anchor.left + anchor.width / 2 - hint.width / 2, HINT_MARGIN, maxLeft),
      top: clamp(top, HINT_MARGIN, maxTop),
      side,
    };
  }

  const left =
    side === 'left' ? anchor.left - hint.width - HINT_GAP : anchor.left + anchor.width + HINT_GAP;

  return {
    left: clamp(left, HINT_MARGIN, maxLeft),
    top: clamp(anchor.top + anchor.height / 2 - hint.height / 2, HINT_MARGIN, maxTop),
    side,
  };
}

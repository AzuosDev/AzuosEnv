import { useEffect, useState } from 'react';
import { findHintTarget, hintOf, type Hint } from './hint-text';

/** Tempo parado sobre o alvo antes da dica aparecer. */
export const HINT_DELAY = 420;
/** Dica já aberta: trocar de alvo é quase imediato, como toda tooltip. */
export const HINT_SWITCH_DELAY = 60;

export interface ActiveHint extends Hint {
  anchor: HTMLElement;
}

/** `:focus-visible` não existe em todo motor de teste; na dúvida, mostra. */
function focusVisible(el: Element): boolean {
  try {
    return el.matches(':focus-visible');
  } catch {
    return true;
  }
}

/**
 * Observa o ponteiro e o foco na janela inteira e devolve a dica do controle
 * sob o mouse. Um só ouvinte no `document` cobre todas as telas — nenhuma
 * precisa montar tooltip — e nada acontece em aparelho sem mouse.
 */
export function useHintTracker(delay: number = HINT_DELAY): ActiveHint | null {
  const [active, setActive] = useState<ActiveHint | null>(null);

  useEffect(() => {
    const noHover =
      typeof window.matchMedia === 'function' && window.matchMedia('(hover: none)').matches;

    if (noHover) {
      return;
    }

    let timer: number | undefined;
    let hovered: HTMLElement | null = null;
    let open = false;
    // Com o botão do mouse apertado o gesto é arrastar (dnd-kit, alça da
    // barra, quadro): dica no meio do arraste só estorva.
    let pressed = false;

    const clearTimer = () => {
      if (timer !== undefined) {
        window.clearTimeout(timer);
        timer = undefined;
      }
    };

    const hide = () => {
      clearTimer();
      hovered = null;
      open = false;
      setActive(null);
    };

    const show = (el: HTMLElement) => {
      const hint = hintOf(el);

      if (!hint) {
        hide();
        return;
      }

      open = true;
      setActive({ ...hint, anchor: el });
    };

    const consider = (node: EventTarget | null, immediate: boolean) => {
      const el = findHintTarget(node);

      if (!el) {
        if (hovered) {
          hide();
        }

        return;
      }

      if (el === hovered) {
        return;
      }

      hovered = el;
      clearTimer();

      if (immediate) {
        show(el);
        return;
      }

      const wait = open ? HINT_SWITCH_DELAY : delay;

      timer = window.setTimeout(() => {
        timer = undefined;

        if (hovered === el) {
          show(el);
        }
      }, wait);
    };

    const onPointer = (event: PointerEvent) => {
      if (pressed || event.pointerType === 'touch') {
        return;
      }

      consider(event.target, false);
    };

    const onFocus = (event: FocusEvent) => {
      const el = findHintTarget(event.target);

      if (el && focusVisible(el)) {
        consider(el, true);
      }
    };

    const onBlur = (event: FocusEvent) => {
      if (event.target === hovered) {
        hide();
      }
    };

    document.addEventListener('pointerover', onPointer);
    document.addEventListener('pointermove', onPointer, { passive: true });
    const onPress = () => {
      pressed = true;
      hide();
    };

    const onRelease = () => {
      pressed = false;
    };

    document.addEventListener('pointerdown', onPress);
    document.addEventListener('pointerup', onRelease);
    document.addEventListener('pointercancel', onRelease);
    document.addEventListener('dragstart', hide);
    document.addEventListener('pointerleave', hide);
    document.addEventListener('focusin', onFocus);
    document.addEventListener('focusout', onBlur);
    // Qualquer tecla esconde; Tab mostra de novo pelo foco, logo depois.
    document.addEventListener('keydown', hide);
    document.addEventListener('scroll', hide, { capture: true, passive: true });
    window.addEventListener('blur', hide);
    window.addEventListener('resize', hide);

    return () => {
      clearTimer();
      document.removeEventListener('pointerover', onPointer);
      document.removeEventListener('pointermove', onPointer);
      document.removeEventListener('pointerdown', onPress);
      document.removeEventListener('pointerup', onRelease);
      document.removeEventListener('pointercancel', onRelease);
      document.removeEventListener('dragstart', hide);
      document.removeEventListener('pointerleave', hide);
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('focusout', onBlur);
      document.removeEventListener('keydown', hide);
      document.removeEventListener('scroll', hide, { capture: true });
      window.removeEventListener('blur', hide);
      window.removeEventListener('resize', hide);
    };
  }, [delay]);

  return active;
}

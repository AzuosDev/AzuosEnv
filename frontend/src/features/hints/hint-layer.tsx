import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { placeHint, type Placement } from './hint-position';
import { useHintTracker, type ActiveHint } from './use-hint';

function boxOf(el: HTMLElement) {
  const rect = el.getBoundingClientRect();

  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
}

/**
 * A camada única de dicas do app. Sobe uma vez na raiz: ao passar o mouse (ou
 * ao focar pelo teclado) em qualquer botão, link, campo ou ação, mostra o que
 * aquilo faz, lido do `data-hint`/`aria-label` que o elemento já tem.
 */
export function HintLayer({ delay }: { delay?: number }) {
  const hint = useHintTracker(delay);

  return hint ? createPortal(<HintBubble hint={hint} />, document.body) : null;
}

function HintBubble({ hint }: { hint: ActiveHint }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [place, setPlace] = useState<Placement | null>(null);

  // Mede a bolha depois de montada para virar de lado e caber na janela; até
  // ter medida ela fica transparente, para não piscar fora de lugar.
  useLayoutEffect(() => {
    const bubble = ref.current;

    if (!bubble || !hint.anchor.isConnected) {
      return;
    }

    const box = bubble.getBoundingClientRect();

    setPlace(
      placeHint({
        anchor: boxOf(hint.anchor),
        hint: { width: box.width, height: box.height },
        viewport: { width: window.innerWidth, height: window.innerHeight },
        side: hint.side,
      }),
    );
  }, [hint]);

  return (
    <div
      ref={ref}
      // O texto vem do rótulo acessível do próprio controle: o leitor de tela
      // já o anuncia, então repetir aqui seria dizer tudo duas vezes.
      aria-hidden="true"
      data-hint-layer=""
      data-side={place?.side ?? hint.side}
      style={{ left: place?.left ?? 0, top: place?.top ?? 0, opacity: place ? 1 : 0 }}
      className="pointer-events-none fixed z-50 flex max-w-[18rem] items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-2 py-1 text-[12px] leading-snug text-ink transition-opacity duration-100 motion-reduce:transition-none"
    >
      <span className="min-w-0">{hint.text}</span>
      {hint.keys ? (
        <span className="shrink-0 rounded-md border border-line px-1 py-px text-[11px] text-muted">
          {hint.keys}
        </span>
      ) : null}
    </div>
  );
}

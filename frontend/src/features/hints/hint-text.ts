/**
 * De onde sai o texto da dica que aparece ao passar o mouse. A regra é ler o
 * que o elemento já declara para o leitor de tela (`data-hint`, `aria-label`,
 * `title`), então nenhuma tela precisa montar tooltip à mão: quem tem rótulo
 * acessível tem dica.
 */

/** O que conta como alvo de dica: controle, ação ou qualquer `data-hint`. */
export const HINT_SELECTOR = [
  '[data-hint]',
  'button',
  'a[href]',
  'summary',
  'input',
  'select',
  'textarea',
  '[role="button"]',
  '[role="link"]',
  '[role="menuitem"]',
  '[role="menuitemcheckbox"]',
  '[role="menuitemradio"]',
  '[role="tab"]',
  '[role="switch"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="option"]',
  '[role="separator"][tabindex]',
  '[role="status"]',
].join(',');

export type HintSide = 'top' | 'bottom' | 'left' | 'right';

export interface Hint {
  text: string;
  /** Atalho de teclado declarado em `aria-keyshortcuts`, já legível. */
  keys: string | null;
  side: HintSide;
}

const SIDES: readonly string[] = ['top', 'bottom', 'left', 'right'];

function normalize(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * O texto que o olho já lê no elemento. Conteúdo só para leitor de tela
 * (`sr-only`) e ícone (`aria-hidden`) não contam, senão um botão de ícone com
 * rótulo escondido pareceria rotulado na tela e ficaria sem dica.
 */
export function visibleText(el: Element): string {
  let text = el.textContent ?? '';

  for (const hidden of el.querySelectorAll('.sr-only, [aria-hidden="true"]')) {
    const inner = hidden.textContent ?? '';

    if (inner.trim()) {
      text = text.split(inner).join(' ');
    }
  }

  return normalize(text);
}

/** Campo com `<label>` visível não precisa repetir o nome numa dica. */
function hasVisibleLabel(el: Element): boolean {
  const labels = (el as HTMLInputElement).labels;

  if (!labels) {
    return false;
  }

  return Array.from(labels).some((label) => visibleText(label).length > 0);
}

/**
 * `title` abre a dica nativa do navegador, que ignora os tokens e aparece
 * junto da nossa. Mover para `data-hint` no primeiro hover apaga a nativa sem
 * perder o texto; se o React recolocar o atributo, o próximo hover move de novo.
 */
export function captureTitle(el: HTMLElement): void {
  const title = el.getAttribute('title')?.trim();

  if (!title) {
    return;
  }

  el.removeAttribute('title');

  // `aria-label` costuma ser mais explicativo que `title`, e vem antes dele.
  if (!el.dataset.hint && !el.getAttribute('aria-label')) {
    el.dataset.hint = title;
  }
}

export function hintTextOf(el: HTMLElement): string | null {
  const explicit = el.dataset.hint?.trim();

  if (explicit) {
    return explicit;
  }

  const label = (el.getAttribute('aria-label') ?? el.getAttribute('title') ?? '').trim();

  if (!label) {
    return null;
  }

  // Rótulo que já está escrito na tela não vira dica: repetiria a interface.
  const visible = visibleText(el);

  if (visible && (visible === normalize(label) || visible.includes(normalize(label)))) {
    return null;
  }

  if (!visible && hasVisibleLabel(el)) {
    return null;
  }

  return label;
}

const KEY_NAMES: Record<string, string> = {
  control: 'Ctrl',
  meta: '⌘',
  alt: 'Alt',
  shift: 'Shift',
  escape: 'Esc',
  enter: 'Enter',
  arrowup: '↑',
  arrowdown: '↓',
  arrowleft: '←',
  arrowright: '→',
};

/** `aria-keyshortcuts="Control+K"` → `Ctrl K`. Só o primeiro atalho entra. */
export function formatKeys(value: string | null): string | null {
  const first = value?.trim().split(/\s+/)[0];

  if (!first) {
    return null;
  }

  return first
    .split('+')
    .map((part) => KEY_NAMES[part.toLowerCase()] ?? (part.length === 1 ? part.toUpperCase() : part))
    .join(' ');
}

function sideOf(el: HTMLElement): HintSide {
  const side = el.dataset.hintSide;

  return side && SIDES.includes(side) ? (side as HintSide) : 'bottom';
}

/** Sobe do nó do evento até o controle mais próximo que mereça dica. */
export function findHintTarget(node: EventTarget | null): HTMLElement | null {
  if (!(node instanceof Element)) {
    return null;
  }

  const target = node.closest<HTMLElement>(HINT_SELECTOR);

  if (!target || target.closest('[data-no-hint]')) {
    return null;
  }

  return target;
}

/** A dica de um alvo, ou null quando ele não tem nada a dizer. */
export function hintOf(el: HTMLElement): Hint | null {
  captureTitle(el);

  const text = hintTextOf(el);

  if (!text) {
    return null;
  }

  return { text, keys: formatKeys(el.getAttribute('aria-keyshortcuts')), side: sideOf(el) };
}

/** O convite nativo do navegador, que só o próprio evento sabe disparar. */
export interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform?: string }>;
}

export interface InstallSnapshot {
  /** Evento guardado do beforeinstallprompt; null quando não há convite. */
  prompt: InstallPromptEvent | null;
  /** O app está aberto em janela própria (instalado). */
  standalone: boolean;
}

let snapshot: InstallSnapshot = { prompt: null, standalone: false };
let started = false;
const listeners = new Set<() => void>();

function emit(next: InstallSnapshot): void {
  snapshot = next;

  for (const listener of listeners) {
    listener();
  }
}

/** O app roda em janela própria: display-mode no padrão, navigator no iOS. */
export function standaloneNow(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }

  const legacy = (window.navigator as { standalone?: boolean }).standalone === true;

  return legacy || window.matchMedia?.('(display-mode: standalone)').matches === true;
}

/**
 * Escuta o convite de instalação. Roda no start do app, antes do React: o
 * beforeinstallprompt chega uma vez, cedo, e quem não o guardar perde o
 * convite — o navegador não o emite de novo na mesma visita.
 */
export function watchInstall(): void {
  if (started || typeof window === 'undefined') {
    return;
  }

  started = true;
  snapshot = { prompt: null, standalone: standaloneNow() };

  window.addEventListener('beforeinstallprompt', ((event: Event) => {
    // Sem o preventDefault o Chrome mostra a barrinha dele; o convite é nosso.
    event.preventDefault();
    emit({ prompt: event as InstallPromptEvent, standalone: snapshot.standalone });
  }) as EventListener);

  window.addEventListener('appinstalled', () => {
    emit({ prompt: null, standalone: true });
  });

  // Instalou e abriu no app: a janela muda de display-mode sem recarregar.
  window
    .matchMedia?.('(display-mode: standalone)')
    .addEventListener?.('change', (event: MediaQueryListEvent) => {
      emit({ prompt: snapshot.prompt, standalone: event.matches || standaloneNow() });
    });
}

export function subscribeInstall(listener: () => void): () => void {
  watchInstall();
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

export function installSnapshot(): InstallSnapshot {
  return snapshot;
}

/** O convite foi usado: o navegador não o reaproveita. */
export function clearInstallPrompt(): void {
  emit({ prompt: null, standalone: snapshot.standalone });
}

import { useMemo, useState, useSyncExternalStore } from 'react';
import { toast } from '@/components/ui/toast';
import { detectPlatform, installGuide, installState } from './install';
import type { InstallGuide, InstallState } from './install';
import {
  clearInstallPrompt,
  installSnapshot,
  subscribeInstall,
  type InstallPromptEvent,
} from './prompt-store';

export interface Install {
  state: InstallState;
  /** Passo a passo para quando o navegador não abre o convite nativo. */
  guide: InstallGuide;
  busy: boolean;
  /** Abre o convite do navegador. Só faz algo com state 'ready'. */
  install: () => Promise<void>;
}

/** Estado da instalação neste aparelho e o convite nativo, quando existe. */
export function useInstall(): Install {
  const snapshot = useSyncExternalStore(subscribeInstall, installSnapshot, installSnapshot);
  const [busy, setBusy] = useState(false);
  const guide = useMemo(
    () =>
      installGuide(
        detectPlatform(window.navigator.userAgent, window.navigator.maxTouchPoints ?? 0),
      ),
    [],
  );
  const state = installState({
    standalone: snapshot.standalone,
    canPrompt: snapshot.prompt !== null,
  });

  const install = async (): Promise<void> => {
    const event: InstallPromptEvent | null = snapshot.prompt;

    if (!event || busy) {
      return;
    }

    setBusy(true);

    try {
      await event.prompt();

      const { outcome } = await event.userChoice;

      // Recusa não gasta o convite: o botão continua valendo nesta visita.
      if (outcome === 'accepted') {
        clearInstallPrompt();
        toast.success('Azuos Env instalado. Ele já aparece junto dos outros apps.');
      }
    } catch {
      toast.error('O navegador não abriu o convite. Instale pelo menu dele.');
    } finally {
      setBusy(false);
    }
  };

  return { state, guide, busy, install };
}

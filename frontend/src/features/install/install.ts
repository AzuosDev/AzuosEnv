/** Onde o app está sendo aberto, para dizer como instalar sem o convite nativo. */
export type InstallPlatform =
  'ios' | 'android' | 'chromium-desktop' | 'safari-desktop' | 'firefox-desktop' | 'other';

/** 'installed' já roda em janela própria; 'ready' tem convite nativo pronto. */
export type InstallState = 'installed' | 'ready' | 'manual';

/** Caminho manual da instalação neste aparelho. */
export interface InstallGuide {
  title: string;
  steps: string[];
}

/**
 * Plataforma a partir do user agent. A ordem importa: Chrome e Edge carregam
 * "Safari" no agente, e o iPad em "site para computador" se anuncia como
 * Macintosh — o que o entrega é o toque.
 */
export function detectPlatform(userAgent: string, touchPoints = 0): InstallPlatform {
  if (/iPhone|iPad|iPod/.test(userAgent)) {
    return 'ios';
  }

  if (/Macintosh/.test(userAgent) && touchPoints > 1) {
    return 'ios';
  }

  if (/Android/.test(userAgent)) {
    return 'android';
  }

  if (/Firefox\/|FxiOS/.test(userAgent)) {
    return 'firefox-desktop';
  }

  if (/Edg\/|OPR\/|Opera|Chrome\/|Chromium/.test(userAgent)) {
    return 'chromium-desktop';
  }

  if (/Safari\//.test(userAgent)) {
    return 'safari-desktop';
  }

  return 'other';
}

const GUIDES: Record<InstallPlatform, InstallGuide> = {
  ios: {
    title: 'No iPhone e no iPad',
    steps: [
      'Abra o Azuos Env no Safari.',
      'Toque em Compartilhar, o quadrado com a flecha para cima.',
      'Escolha "Adicionar à Tela de Início".',
      'Confirme em "Adicionar".',
    ],
  },
  android: {
    title: 'No Android',
    steps: [
      'Abra o menu do navegador, os três pontos.',
      'Escolha "Instalar aplicativo" ou "Adicionar à tela inicial".',
      'Confirme em "Instalar".',
    ],
  },
  'chromium-desktop': {
    title: 'No computador (Chrome, Edge ou Opera)',
    steps: [
      'Clique no ícone de instalar, no fim da barra de endereço.',
      'Sem o ícone, abra o menu do navegador e escolha "Instalar" ou "Apps".',
      'Confirme em "Instalar".',
    ],
  },
  'safari-desktop': {
    title: 'No Mac, pelo Safari',
    steps: [
      'Abra o menu Arquivo do Safari.',
      'Escolha "Adicionar ao Dock".',
      'Confirme em "Adicionar".',
    ],
  },
  'firefox-desktop': {
    title: 'No Firefox do computador',
    steps: [
      'O Firefox no computador não instala aplicativos da web.',
      'Abra o Azuos Env no Chrome, no Edge ou no Safari para instalar.',
      'No celular, o Firefox instala pelo menu dos três pontos.',
    ],
  },
  other: {
    title: 'Neste navegador',
    steps: [
      'Abra o menu do navegador.',
      'Procure "Instalar aplicativo", "Adicionar à tela inicial" ou "Adicionar ao Dock".',
      'Confirme a instalação.',
    ],
  },
};

/** O passo a passo da plataforma. */
export function installGuide(platform: InstallPlatform): InstallGuide {
  return GUIDES[platform];
}

/** Já instalado vence o convite: em janela própria não há o que oferecer. */
export function installState({
  standalone,
  canPrompt,
}: {
  standalone: boolean;
  canPrompt: boolean;
}): InstallState {
  if (standalone) {
    return 'installed';
  }

  return canPrompt ? 'ready' : 'manual';
}

import { describe, expect, it } from 'vitest';
import { detectPlatform, installGuide, installState, type InstallPlatform } from './install';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPAD_DESKTOP =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
const ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const EDGE = `${CHROME} Edg/126.0.0.0`;
const SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
const FIREFOX = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0';

describe('detectPlatform', () => {
  it('reconhece iPhone, Android, Chrome, Edge, Safari e Firefox', () => {
    expect(detectPlatform(IPHONE)).toBe('ios');
    expect(detectPlatform(ANDROID)).toBe('android');
    expect(detectPlatform(CHROME)).toBe('chromium-desktop');
    expect(detectPlatform(EDGE)).toBe('chromium-desktop');
    expect(detectPlatform(SAFARI)).toBe('safari-desktop');
    expect(detectPlatform(FIREFOX)).toBe('firefox-desktop');
  });

  it('iPad em "site para computador" é iOS pelo toque, não Mac', () => {
    expect(detectPlatform(IPAD_DESKTOP, 5)).toBe('ios');
    expect(detectPlatform(IPAD_DESKTOP, 0)).toBe('safari-desktop');
  });

  it('agente desconhecido cai no caminho genérico', () => {
    expect(detectPlatform('curl/8.6.0')).toBe('other');
    expect(detectPlatform('')).toBe('other');
  });
});

describe('installGuide', () => {
  it('toda plataforma tem título e passos', () => {
    const platforms: InstallPlatform[] = [
      'ios',
      'android',
      'chromium-desktop',
      'safari-desktop',
      'firefox-desktop',
      'other',
    ];

    for (const platform of platforms) {
      const guide = installGuide(platform);

      expect(guide.title.length, platform).toBeGreaterThan(0);
      expect(guide.steps.length, platform).toBeGreaterThanOrEqual(2);
    }
  });

  it('o iPhone é instruído pelo Compartilhar do Safari', () => {
    expect(installGuide('ios').steps.join(' ')).toContain('Tela de Início');
  });
});

describe('installState', () => {
  it('janela própria vence o convite', () => {
    expect(installState({ standalone: true, canPrompt: true })).toBe('installed');
    expect(installState({ standalone: true, canPrompt: false })).toBe('installed');
  });

  it('com convite é instalação por botão; sem convite, manual', () => {
    expect(installState({ standalone: false, canPrompt: true })).toBe('ready');
    expect(installState({ standalone: false, canPrompt: false })).toBe('manual');
  });
});

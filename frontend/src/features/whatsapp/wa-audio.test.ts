import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  WA_WAVE_BARS,
  nextWaAudioRate,
  pauseOtherWaAudio,
  peaksFromSamples,
  playNextWaAudio,
  pseudoPeaks,
  registerWaAudio,
  waAudioRateLabel,
} from './wa-audio';

const cleanup: (() => void)[] = [];

function addPlayer(id: string, sentAt: string, direction: string) {
  const play = vi.fn();
  const pause = vi.fn();

  cleanup.push(registerWaAudio(id, { sentAt, direction, play, pause }));

  return { play, pause };
}

afterEach(() => {
  while (cleanup.length > 0) {
    cleanup.pop()?.();
  }
});

describe('onda do áudio', () => {
  it('usa o pico de cada bloco e normaliza pelo mais alto', () => {
    const samples = new Float32Array([0.1, 0.2, 1, 0.9, -0.5, 0.25]);
    const peaks = peaksFromSamples(samples, 3);

    expect(peaks).toHaveLength(3);
    expect(peaks[1]).toBe(1);
    expect(Math.max(...peaks)).toBeLessThanOrEqual(1);
    expect(Math.min(...peaks)).toBeGreaterThan(0);
  });

  it('silêncio vira barras na altura mínima', () => {
    expect(peaksFromSamples(new Float32Array([0, 0, 0, 0]), 4)).toEqual([0.12, 0.12, 0.12, 0.12]);
  });

  it('barras do id são sempre as mesmas e ficam entre 0 e 1', () => {
    const first = pseudoPeaks('msg-1');

    expect(first).toHaveLength(WA_WAVE_BARS);
    expect(first).toEqual(pseudoPeaks('msg-1'));
    expect(first).not.toEqual(pseudoPeaks('msg-2'));
    expect(first.every((peak) => peak > 0 && peak <= 1)).toBe(true);
  });
});

describe('velocidade', () => {
  it('cicla 1 → 1,5 → 2 → 1', () => {
    expect(nextWaAudioRate(1)).toBe(1.5);
    expect(nextWaAudioRate(1.5)).toBe(2);
    expect(nextWaAudioRate(2)).toBe(1);
  });

  it('rotula em pt-BR', () => {
    expect(waAudioRateLabel(1.5)).toBe('1,5×');
  });
});

describe('fila de reprodução', () => {
  it('tocar um pausa os outros', () => {
    const first = addPlayer('a', '2026-01-01T10:00:00.000Z', 'inbound');
    const second = addPlayer('b', '2026-01-01T10:01:00.000Z', 'inbound');

    pauseOtherWaAudio('a');

    expect(first.pause).not.toHaveBeenCalled();
    expect(second.pause).toHaveBeenCalledTimes(1);
  });

  it('ao terminar toca o próximo do mesmo remetente', () => {
    addPlayer('a', '2026-01-01T10:00:00.000Z', 'inbound');
    const second = addPlayer('b', '2026-01-01T10:01:00.000Z', 'inbound');

    playNextWaAudio('a');

    expect(second.play).toHaveBeenCalledTimes(1);
  });

  it('não segue quando o próximo áudio é do outro lado', () => {
    addPlayer('a', '2026-01-01T10:00:00.000Z', 'inbound');
    const second = addPlayer('b', '2026-01-01T10:01:00.000Z', 'outbound');

    playNextWaAudio('a');

    expect(second.play).not.toHaveBeenCalled();
  });
});

/**
 * Regras do player de áudio da conversa: onda, cache da onda e o controle de
 * qual áudio toca. Fica fora do componente para a onda ser calculada uma vez
 * por mensagem e para um áudio pausar os outros sem estado global no React.
 */

/** Quantidade de barras da onda, como no WhatsApp. */
export const WA_WAVE_BARS = 40;

/** Altura mínima da barra (fração), para a onda nunca sumir no silêncio. */
const MIN_PEAK = 0.12;

/** Velocidades do botão de velocidade, na ordem do ciclo. */
export const WA_AUDIO_RATES = [1, 1.5, 2] as const;

export type WaAudioRate = (typeof WA_AUDIO_RATES)[number];

/** Próxima velocidade do ciclo 1× → 1,5× → 2× → 1×. */
export function nextWaAudioRate(rate: number): WaAudioRate {
  const index = WA_AUDIO_RATES.indexOf(rate as WaAudioRate);

  return WA_AUDIO_RATES[(index + 1) % WA_AUDIO_RATES.length] ?? 1;
}

/** Rótulo em pt-BR da velocidade (1,5× com vírgula). */
export function waAudioRateLabel(rate: number): string {
  return `${rate.toLocaleString('pt-BR')}×`;
}

/** Divide as amostras em `bars` blocos e usa o pico de cada um, normalizado. */
export function peaksFromSamples(samples: Float32Array, bars = WA_WAVE_BARS): number[] {
  if (samples.length === 0) {
    return [];
  }

  const size = Math.max(1, Math.floor(samples.length / bars));
  const peaks: number[] = [];

  for (let index = 0; index < bars; index += 1) {
    const start = index * size;
    let peak = 0;

    for (let offset = 0; offset < size && start + offset < samples.length; offset += 1) {
      peak = Math.max(peak, Math.abs(samples[start + offset] ?? 0));
    }

    peaks.push(peak);
  }

  const loudest = Math.max(...peaks);

  if (loudest <= 0) {
    return peaks.map(() => MIN_PEAK);
  }

  return peaks.map((peak) => Math.min(1, Math.max(MIN_PEAK, peak / loudest)));
}

/** Gerador determinístico: a mesma mensagem desenha sempre a mesma onda. */
export function pseudoPeaks(seed: string, bars = WA_WAVE_BARS): number[] {
  let state = 0x811c9dc5;

  for (let index = 0; index < seed.length; index += 1) {
    state = Math.imul(state ^ seed.charCodeAt(index), 0x01000193) >>> 0;
  }

  const peaks: number[] = [];

  for (let index = 0; index < bars; index += 1) {
    state = (state + 0x6d2b79f5) >>> 0;

    let value = Math.imul(state ^ (state >>> 15), 1 | state) >>> 0;

    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) >>> 0;

    const unit = ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    // Envelope suave: a onda cresce no meio da fala, como numa gravação real.
    const envelope = 0.55 + 0.45 * Math.sin((index / bars) * Math.PI);

    peaks.push(Math.min(1, Math.max(MIN_PEAK, unit * envelope + 0.15)));
  }

  return peaks;
}

const waveforms = new Map<string, number[]>();

/** Onda já calculada desta mensagem, quando existe. */
export function cachedWaveform(messageId: string): number[] | undefined {
  return waveforms.get(messageId);
}

type DecoderWindow = typeof globalThis & {
  AudioContext?: new () => AudioContext;
  webkitAudioContext?: new () => AudioContext;
};

/**
 * Onda do arquivo pela Web Audio API, guardada em cache por mensagem. Se o
 * navegador não decodificar o formato (ogg/opus no Safari, por exemplo), cai
 * nas barras determinísticas do id.
 */
export async function waveformOf(messageId: string, blob: Blob): Promise<number[]> {
  const cached = waveforms.get(messageId);

  if (cached) {
    return cached;
  }

  const Decoder =
    (globalThis as DecoderWindow).AudioContext ?? (globalThis as DecoderWindow).webkitAudioContext;
  let peaks: number[] = [];

  if (Decoder) {
    let context: AudioContext | null = null;

    try {
      context = new Decoder();

      const buffer = await context.decodeAudioData(await blob.arrayBuffer());

      peaks = peaksFromSamples(buffer.getChannelData(0));
    } catch {
      peaks = [];
    } finally {
      void context?.close().catch(() => {
        // Fechar o contexto é melhor esforço: o player não depende disso.
      });
    }
  }

  const result = peaks.length === WA_WAVE_BARS ? peaks : pseudoPeaks(messageId);

  waveforms.set(messageId, result);

  return result;
}

export interface WaAudioEntry {
  /** Momento da mensagem: define a ordem da fila de reprodução. */
  sentAt: string;
  direction: string;
  play: () => void;
  pause: () => void;
}

const players = new Map<string, WaAudioEntry>();

/** Registra o player e devolve a função que o tira do registro. */
export function registerWaAudio(messageId: string, entry: WaAudioEntry): () => void {
  players.set(messageId, entry);

  return () => {
    players.delete(messageId);
  };
}

/** Só um áudio toca por vez: o que começou pausa todos os outros. */
export function pauseOtherWaAudio(messageId: string): void {
  for (const [id, entry] of players) {
    if (id !== messageId) {
      entry.pause();
    }
  }
}

/** Ao terminar, segue para o próximo áudio do mesmo remetente. */
export function playNextWaAudio(messageId: string): void {
  const ordered = [...players.entries()].sort(([aId, a], [bId, b]) =>
    a.sentAt === b.sentAt ? aId.localeCompare(bId) : a.sentAt.localeCompare(b.sentAt),
  );
  const index = ordered.findIndex(([id]) => id === messageId);
  const current = index === -1 ? undefined : ordered[index];
  const next = index === -1 ? undefined : ordered[index + 1];

  if (current && next && current[1].direction === next[1].direction) {
    next[1].play();
  }
}

const heard = new Set<string>();

/** Marca o áudio como ouvido (o microfone do avatar fica azul). */
export function markWaAudioHeard(messageId: string): void {
  heard.add(messageId);
}

export function wasWaAudioHeard(messageId: string): boolean {
  return heard.has(messageId);
}

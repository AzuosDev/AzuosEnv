import { Download, FileText, MapPin, Mic, Pause, Play, User } from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import type { WaMessage } from '@/api/types';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';
import { downloadWaMedia } from '../api';
import {
  cachedWaveform,
  markWaAudioHeard,
  nextWaAudioRate,
  pauseOtherWaAudio,
  playNextWaAudio,
  pseudoPeaks,
  registerWaAudio,
  waAudioRateLabel,
  wasWaAudioHeard,
  waveformOf,
} from '../wa-audio';
import { initialsOf } from '../whatsapp-model';

/**
 * Bytes do arquivo da mensagem como URL local. O arquivo vem pela API porque o
 * link da Meta expira e o access token vive só em memória.
 */
function useWaBlobUrl(
  wsId: string,
  conversationId: string,
  messageId: string,
  enabled: boolean,
): { url: string | null; failed: boolean } {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;

    setFailed(false);

    void downloadWaMedia(wsId, conversationId, messageId)
      .then((blob) => {
        if (cancelled) {
          return;
        }

        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => {
        if (!cancelled) {
          setFailed(true);
        }
      });

    return () => {
      cancelled = true;

      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }

      setUrl(null);
    };
  }, [wsId, conversationId, messageId, enabled]);

  return { url, failed };
}

export interface WaMediaProps {
  wsId: string;
  conversationId: string;
  message: WaMessage;
  /** Horário e checks da bolha; o player do áudio os mostra no próprio rodapé. */
  meta?: ReactNode;
  /** Nome do contato, para as iniciais do avatar do áudio recebido. */
  contactName?: string;
}

function sizeLabel(bytes: number): string {
  if (bytes <= 0) {
    return '';
  }

  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString('pt-BR')} kB`;
  }

  return `${(bytes / (1024 * 1024)).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
}

function clockLabel(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return '0:00';
  }

  const whole = Math.floor(seconds);

  return `${String(Math.floor(whole / 60))}:${String(whole % 60).padStart(2, '0')}`;
}

/** Imagem e figurinha: prévia clicável que abre o arquivo em outra aba. */
function WaImageBubble({ wsId, conversationId, message }: WaMediaProps) {
  const { url, failed } = useWaBlobUrl(wsId, conversationId, message.id, true);
  const label = message.media?.caption || 'Imagem da conversa';

  if (failed) {
    return <p className="text-[13px] text-wa-muted">Não foi possível carregar a imagem.</p>;
  }

  if (!url) {
    return (
      <div className="flex h-40 w-full items-center justify-center rounded-lg bg-wa-header">
        <Spinner label="Carregando a imagem" />
      </div>
    );
  }

  return (
    <a href={url} target="_blank" rel="noreferrer" className="block">
      <img
        src={url}
        alt={label}
        className="max-h-72 w-full rounded-lg object-cover"
        loading="lazy"
      />
    </a>
  );
}

function WaVideoBubble({ wsId, conversationId, message }: WaMediaProps) {
  const { url, failed } = useWaBlobUrl(wsId, conversationId, message.id, true);

  if (failed) {
    return <p className="text-[13px] text-wa-muted">Não foi possível carregar o vídeo.</p>;
  }

  if (!url) {
    return (
      <div className="flex h-40 w-full items-center justify-center rounded-lg bg-wa-header">
        <Spinner label="Carregando o vídeo" />
      </div>
    );
  }

  return (
    <video src={url} controls preload="metadata" className="max-h-72 w-full rounded-lg">
      <track kind="captions" />
    </video>
  );
}

/** Avatar de 40 px com o microfone, ou a pílula de velocidade enquanto toca. */
function WaAudioAside({
  outbound,
  contactName,
  heard,
  playing,
  rate,
  onRate,
}: {
  outbound: boolean;
  contactName: string;
  heard: boolean;
  playing: boolean;
  rate: number;
  onRate: () => void;
}) {
  if (playing) {
    return (
      <button
        type="button"
        onClick={onRate}
        aria-label={`Velocidade do áudio: ${waAudioRateLabel(rate)}`}
        className="relative flex h-10 min-w-[40px] shrink-0 items-center justify-center rounded-full bg-wa-header px-2 text-[12px] font-semibold text-wa-text before:absolute before:-inset-[2px] before:content-['']"
      >
        {waAudioRateLabel(rate)}
      </button>
    );
  }

  return (
    <span className="relative block h-10 w-10 shrink-0">
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-wa-header text-[13px] font-semibold text-wa-muted">
        {outbound ? (
          <User className="h-5 w-5" aria-hidden="true" />
        ) : (
          initialsOf(contactName || 'Cliente')
        )}
      </span>
      <Mic
        className={cn(
          'absolute bottom-0 h-3.5 w-3.5',
          outbound ? 'left-0' : 'right-0',
          heard ? 'text-wa-read' : 'text-wa-accent',
        )}
        aria-hidden="true"
      />
    </span>
  );
}

/** Player do áudio no estilo do WhatsApp: onda, posição e velocidade. */
function WaAudioBubble({ wsId, conversationId, message, meta, contactName = '' }: WaMediaProps) {
  const { url, failed } = useWaBlobUrl(wsId, conversationId, message.id, true);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rate, setRate] = useState(1);
  const [heard, setHeard] = useState(() => wasWaAudioHeard(message.id));
  const [peaks, setPeaks] = useState<number[]>(
    () => cachedWaveform(message.id) ?? pseudoPeaks(message.id),
  );
  const outbound = message.direction === 'outbound';

  // Só um áudio toca por vez e, ao terminar, segue para o próximo do mesmo
  // remetente: o registro guarda este player enquanto a bolha está na tela.
  useEffect(
    () =>
      registerWaAudio(message.id, {
        sentAt: message.sentAt,
        direction: message.direction,
        play: () => {
          void audioRef.current?.play();
        },
        pause: () => {
          audioRef.current?.pause();
        },
      }),
    [message.id, message.sentAt, message.direction],
  );

  // A onda real sai do arquivo decodificado uma única vez por mensagem.
  useEffect(() => {
    if (!url || cachedWaveform(message.id)) {
      return;
    }

    let cancelled = false;

    void fetch(url)
      .then((response) => response.blob())
      .then((blob) => waveformOf(message.id, blob))
      .then((result) => {
        if (!cancelled) {
          setPeaks(result);
        }
      })
      .catch(() => {
        // Sem decodificação, ficam as barras determinísticas do id.
      });

    return () => {
      cancelled = true;
    };
  }, [url, message.id]);

  if (failed) {
    return <p className="text-[13px] text-wa-muted">Não foi possível carregar o áudio.</p>;
  }

  if (!url) {
    return (
      <div className="flex h-[52px] w-[260px] max-w-full items-center">
        <Spinner label="Carregando o áudio" />
      </div>
    );
  }

  const total = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const progress = total > 0 ? Math.min(1, position / total) : 0;
  const aside = (
    <WaAudioAside
      outbound={outbound}
      contactName={contactName}
      heard={heard}
      playing={playing}
      rate={rate}
      onRate={() => {
        const next = nextWaAudioRate(rate);

        setRate(next);

        if (audioRef.current) {
          audioRef.current.playbackRate = next;
        }
      }}
    />
  );

  const seek = (seconds: number): void => {
    setPosition(seconds);

    if (audioRef.current) {
      audioRef.current.currentTime = seconds;
    }
  };

  return (
    <div className="flex w-[300px] max-w-full flex-col">
      <div className="flex items-center gap-2">
        {outbound ? null : aside}

        <button
          type="button"
          onClick={() => {
            const audio = audioRef.current;

            if (!audio) {
              return;
            }

            if (audio.paused) {
              void audio.play();
            } else {
              audio.pause();
            }
          }}
          aria-label={playing ? 'Pausar o áudio' : 'Tocar o áudio'}
          className="relative flex h-6 w-6 shrink-0 items-center justify-center text-wa-muted before:absolute before:-inset-[10px] before:content-[''] hover:text-wa-text"
        >
          {playing ? (
            <Pause className="h-6 w-6" aria-hidden="true" />
          ) : (
            <Play className="h-6 w-6" aria-hidden="true" />
          )}
        </button>

        <div className="relative flex h-[26px] min-w-0 flex-1 items-center gap-[2px]">
          {peaks.map((peak, index) => (
            <span
              key={`${message.id}-${String(index)}`}
              className={cn(
                'min-w-[2px] flex-1 rounded-full',
                index / peaks.length <= progress ? 'bg-wa-accent' : 'bg-wa-muted',
              )}
              style={{ height: `${String(Math.round(peak * 100))}%` }}
            />
          ))}

          <span
            className="pointer-events-none absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-wa-accent"
            style={{ left: `${String(progress * 100)}%` }}
          />

          <input
            type="range"
            min={0}
            max={Math.max(1, Math.floor(total))}
            step={1}
            value={Math.floor(position)}
            aria-label="Posição do áudio"
            onChange={(event) => {
              seek(Number(event.target.value));
            }}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </div>

        {outbound ? aside : null}
      </div>

      <div className="mt-0.5 flex items-center justify-between gap-2">
        <span className="text-[11px] text-wa-muted">
          {clockLabel(playing || position > 0 ? position : total)}
        </span>
        {meta}
      </div>

      <audio
        ref={audioRef}
        src={url}
        preload="metadata"
        onPlay={() => {
          setPlaying(true);
          setHeard(true);
          markWaAudioHeard(message.id);
          pauseOtherWaAudio(message.id);
        }}
        onPause={() => {
          setPlaying(false);
        }}
        onTimeUpdate={(event) => {
          setPosition(event.currentTarget.currentTime);
        }}
        onLoadedMetadata={(event) => {
          setDuration(event.currentTarget.duration);
        }}
        onEnded={() => {
          setPlaying(false);
          setPosition(0);
          playNextWaAudio(message.id);
        }}
      >
        <track kind="captions" />
      </audio>
    </div>
  );
}

/** Documento: nome, tamanho e o botão que salva o arquivo. */
function WaDocumentBubble({ wsId, conversationId, message }: WaMediaProps) {
  const [downloading, setDownloading] = useState(false);
  const name = message.media?.filename || 'Documento';
  const size = sizeLabel(message.media?.size ?? 0);

  const save = (): void => {
    setDownloading(true);

    void downloadWaMedia(wsId, conversationId, message.id)
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');

        link.href = url;
        link.download = name;
        link.click();
        URL.revokeObjectURL(url);
      })
      .catch(() => {
        // O aviso de erro fica no próprio botão, que volta a ficar disponível.
      })
      .finally(() => {
        setDownloading(false);
      });
  };

  return (
    <div className="flex items-center gap-2 rounded-lg bg-wa-header/60 p-2">
      <FileText className="h-5 w-5 shrink-0 text-wa-muted" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate text-[13px]">
        {name}
        {size === '' ? '' : ` · ${size}`}
      </span>
      <button
        type="button"
        onClick={save}
        disabled={downloading}
        aria-label={`Baixar ${name}`}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-wa-muted hover:text-wa-text md:h-9 md:w-9"
      >
        <Download className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

interface WaLocationPayload {
  latitude?: number;
  longitude?: number;
  name?: string;
  address?: string;
}

/** Localização: endereço e link para o mapa, sem embutir mapa de terceiro. */
function WaLocationBubble({ message }: { message: WaMessage }) {
  const payload = (message.payload ?? {}) as WaLocationPayload;
  const latitude = payload.latitude;
  const longitude = payload.longitude;
  const title = payload.name ?? 'Localização';

  return (
    <div className="flex items-start gap-2">
      <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-wa-accent" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-[13px] font-semibold">{title}</p>
        {payload.address ? <p className="text-[13px]">{payload.address}</p> : null}
        {typeof latitude === 'number' && typeof longitude === 'number' ? (
          <a
            href={`https://www.openstreetmap.org/?mlat=${String(latitude)}&mlon=${String(longitude)}`}
            target="_blank"
            rel="noreferrer"
            className="text-[13px] text-wa-accent underline"
          >
            Abrir no mapa
          </a>
        ) : null}
      </div>
    </div>
  );
}

/** Conteúdo da bolha que não é texto puro. */
export function WaMediaContent({ wsId, conversationId, message, meta, contactName }: WaMediaProps) {
  if (message.type === 'image' || message.type === 'sticker') {
    return <WaImageBubble wsId={wsId} conversationId={conversationId} message={message} />;
  }

  if (message.type === 'video') {
    return <WaVideoBubble wsId={wsId} conversationId={conversationId} message={message} />;
  }

  if (message.type === 'audio') {
    return (
      <WaAudioBubble
        wsId={wsId}
        conversationId={conversationId}
        message={message}
        meta={meta}
        contactName={contactName ?? ''}
      />
    );
  }

  if (message.type === 'document') {
    return <WaDocumentBubble wsId={wsId} conversationId={conversationId} message={message} />;
  }

  if (message.type === 'location') {
    return <WaLocationBubble message={message} />;
  }

  return null;
}

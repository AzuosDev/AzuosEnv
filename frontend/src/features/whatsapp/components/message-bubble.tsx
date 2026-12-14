import { format, parseISO } from 'date-fns';
import { AlertCircle, Ban, Check, CheckCheck, CornerUpLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import type { WaMessage } from '@/api/types';
import { cn } from '@/lib/utils';
import {
  WA_REVOKED_LABEL,
  WA_TYPE_LABEL,
  checkOf,
  interactiveOf,
  previewOf,
} from '../whatsapp-model';
import { WaMediaContent } from './wa-media';

export interface MessageBubbleProps {
  wsId: string;
  conversationId: string;
  message: WaMessage;
  /** Nome do contato, para o avatar do áudio recebido. */
  contactName: string;
  /** Mensagem citada, quando ela está entre as já carregadas. */
  quoted: WaMessage | null;
  /** Emojis que reagiram a esta mensagem. */
  reactions: string[];
  /** Última bolha da sequência do mesmo lado: só ela leva rabicho. */
  tail: boolean;
  onReply: (message: WaMessage) => void;
}

function timeLabel(iso: string): string {
  const date = parseISO(iso);

  return Number.isNaN(date.getTime()) ? '' : format(date, 'HH:mm');
}

/** ✓ enviado, ✓✓ entregue, ✓✓ azul lido, aviso no falhado. */
function StatusCheck({ message }: { message: WaMessage }) {
  const check = checkOf(message);

  if (check === 'none') {
    return null;
  }

  if (check === 'failed') {
    return (
      <span className="inline-flex items-center text-danger" title="Falha no envio">
        <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="sr-only">Falha no envio</span>
      </span>
    );
  }

  if (check === 'sent') {
    return (
      <>
        <Check className="h-[15px] w-[15px]" aria-hidden="true" />
        <span className="sr-only">Enviada</span>
      </>
    );
  }

  return (
    <>
      <CheckCheck
        className={cn('h-[15px] w-[15px]', check === 'read' && 'text-wa-read')}
        aria-hidden="true"
      />
      <span className="sr-only">{check === 'read' ? 'Lida' : 'Entregue'}</span>
    </>
  );
}

/** Bolha da conversa: recebida à esquerda, enviada à direita, com rabicho. */
export function MessageBubble({
  wsId,
  conversationId,
  message,
  contactName,
  quoted,
  reactions,
  tail,
  onReply,
}: MessageBubbleProps) {
  const outbound = message.direction === 'outbound';
  // Apagada pelo cliente: a bolha fica na conversa, sem conteúdo nenhum.
  const revoked = message.revokedAt !== null;
  const text =
    !revoked && (message.type === 'text' || message.type === 'template') ? message.body : '';
  const caption = revoked ? '' : (message.media?.caption ?? '');
  const unsupported = !revoked && (message.type === 'unsupported' || message.type === 'contacts');
  const audio = !revoked && message.type === 'audio';
  const menu = interactiveOf(message);

  // Selo do bot, "Editada", horário e checks moram todos na mesma linha, no fim
  // do texto, como no WhatsApp.
  const metaContent: ReactNode = (
    <>
      {message.fromBot ? (
        <span className="text-[10px] font-semibold uppercase tracking-wider text-wa-accent">
          Bot
        </span>
      ) : null}
      {message.editedAt && !revoked ? <span>Editada</span> : null}
      <time dateTime={message.sentAt}>{timeLabel(message.sentAt)}</time>
      <StatusCheck message={message} />
    </>
  );
  const metaClass = 'inline-flex items-center gap-1 text-[11px] leading-[15px] text-wa-muted';
  // Flutuante no fim do texto: a última linha divide espaço com o horário e,
  // quando não cabe, o horário desce sozinho — sem linha própria reservada.
  const floatingMeta = (
    <span className={cn(metaClass, 'float-right ml-2 translate-y-[4px]')}>{metaContent}</span>
  );
  const rowMeta = <span className={cn(metaClass, 'ml-auto')}>{metaContent}</span>;
  const hasBody =
    text !== '' || (caption !== '' && message.type !== 'document') || unsupported || menu !== null;

  const replyButton = (
    <button
      type="button"
      onClick={() => {
        onReply(message);
      }}
      aria-label="Responder a esta mensagem"
      className="hidden h-8 w-8 shrink-0 items-center justify-center self-end rounded-full text-wa-muted opacity-0 hover:text-wa-text group-focus-within:opacity-100 group-hover:opacity-100 md:flex"
    >
      <CornerUpLeft className="h-4 w-4" aria-hidden="true" />
    </button>
  );

  return (
    <div
      className={cn(
        'group flex w-full gap-1.5',
        outbound ? 'justify-end' : 'justify-start',
        // Mesma sequência: 2 px entre as bolhas; remetente novo: 12 px.
        tail ? 'mt-3' : 'mt-[2px]',
        reactions.length > 0 && 'mb-3',
      )}
    >
      {outbound ? replyButton : null}

      <div
        className={cn(
          'relative max-w-[85%] rounded-[7.5px] pb-[8px] pl-[9px] pr-[7px] pt-[6px] text-[14.2px] leading-[19px] text-wa-text md:max-w-[65%]',
          outbound ? 'bg-wa-out' : 'bg-wa-in',
          tail && (outbound ? 'wa-tail-out rounded-tr-none' : 'wa-tail-in rounded-tl-none'),
        )}
      >
        {quoted ? (
          <div
            className={cn(
              'mb-[3px] rounded-[6px] border-l-[3px] px-2 py-1 text-[12px] leading-[17px]',
              outbound ? 'border-wa-accent bg-wa-quote-out' : 'border-wa-brand bg-wa-quote-in',
            )}
          >
            <span className="font-semibold">
              {quoted.direction === 'outbound' ? 'Você' : 'Cliente'}
            </span>
            <span className="block truncate text-wa-muted">{previewOf(quoted)}</span>
          </div>
        ) : null}

        {revoked ? (
          <p className="flex items-center gap-1 italic text-wa-muted">
            <Ban className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {WA_REVOKED_LABEL}
            {rowMeta}
          </p>
        ) : (
          <WaMediaContent
            wsId={wsId}
            conversationId={conversationId}
            message={message}
            contactName={contactName}
            meta={rowMeta}
          />
        )}

        {text === '' ? null : (
          <p className="whitespace-pre-wrap break-words">
            {text}
            {floatingMeta}
          </p>
        )}
        {caption === '' || message.type === 'document' ? null : (
          <p className="whitespace-pre-wrap break-words">
            {caption}
            {floatingMeta}
          </p>
        )}
        {unsupported ? (
          <p className="italic text-wa-muted">
            {WA_TYPE_LABEL[message.type]}
            {floatingMeta}
          </p>
        ) : null}
        {menu ? (
          <div className="text-[14.2px] leading-[19px]">
            {menu.header === '' ? null : <p className="font-semibold">{menu.header}</p>}
            {menu.body === '' ? null : (
              <p className="whitespace-pre-wrap break-words">
                {menu.body}
                {menu.footer === '' && menu.options.length === 0 ? floatingMeta : null}
              </p>
            )}
            {menu.footer === '' ? null : (
              <p className="mt-[2px] text-[13px] leading-[17px] text-wa-muted">
                {menu.footer}
                {menu.options.length === 0 ? floatingMeta : null}
              </p>
            )}
            {menu.options.length === 0 ? null : (
              <ul className="mt-[6px] space-y-[2px] border-t border-wa-line pt-[6px]">
                {menu.options.map((option) => (
                  <li
                    key={option.id || option.title}
                    className="rounded-[6px] px-2 py-[5px] text-center text-[14px] leading-[19px] text-wa-accent"
                  >
                    {option.title}
                  </li>
                ))}
              </ul>
            )}
            {menu.options.length > 0 ? <span className="flex">{rowMeta}</span> : null}
          </div>
        ) : null}

        {hasBody || revoked || audio ? null : <span className="flex">{rowMeta}</span>}

        {reactions.length > 0 ? (
          <span className="absolute -bottom-3 left-2 rounded-full border border-wa-line bg-wa-panel px-1.5 py-0.5 text-[11px]">
            {reactions.join(' ')}
          </span>
        ) : null}
      </div>

      {outbound ? null : replyButton}

      {message.error ? (
        <span className="sr-only">{message.error.message || 'Falha no envio'}</span>
      ) : null}
    </div>
  );
}

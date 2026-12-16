import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { errorMessage } from '@/api/errors';
import type { SaveWaTeamAlertsInput, WaTeamAlerts } from '@/api/types';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { toast } from '@/components/ui/toast';
import { saveWaTeamAlerts, waTeamAlertsQuery } from '../api';

/** Os três avisos de atendimento, na ordem em que acontecem na conversa. */
const TOGGLES = [
  {
    key: 'newConversation',
    title: 'Conversa nova',
    description: 'Quando um cliente novo escreve e a conversa entra na fila.',
  },
  {
    key: 'transfer',
    title: 'Transferência para atendente',
    description: 'Quem recebe a conversa é avisado no WhatsApp dele.',
  },
  {
    key: 'awaitingReply',
    title: 'Cliente aguardando resposta',
    description: 'Mensagem nova do cliente numa conversa que é a equipe que responde.',
  },
] as const satisfies readonly { key: keyof WaTeamAlerts; title: string; description: string }[];

export interface TeamAlertsCardProps {
  wsId: string;
}

/**
 * Avisos de atendimento que a equipe recebe por WhatsApp. Vale para o workspace
 * inteiro; quem recebe de fato é quem pôs o número no próprio perfil.
 */
export function TeamAlertsCard({ wsId }: TeamAlertsCardProps) {
  const queryClient = useQueryClient();
  const alerts = useQuery(waTeamAlertsQuery(wsId));
  const [cooldown, setCooldown] = useState('');
  const [saving, setSaving] = useState(false);

  // O campo só segue o servidor enquanto ninguém está digitando nele.
  useEffect(() => {
    if (alerts.data && !saving) {
      setCooldown(String(alerts.data.cooldownMinutes));
    }
  }, [alerts.data, saving]);

  const save = (body: SaveWaTeamAlertsInput): void => {
    setSaving(true);

    void saveWaTeamAlerts(wsId, body)
      .then((saved) => {
        queryClient.setQueryData(waTeamAlertsQuery(wsId).queryKey, saved);
        toast.success('Avisos salvos.');
      })
      .catch((error: unknown) => {
        toast.error(errorMessage(error));
      })
      .finally(() => {
        setSaving(false);
      });
  };

  const commitCooldown = (): void => {
    const minutes = Number(cooldown);

    if (!Number.isInteger(minutes) || minutes < 0 || minutes > 1440) {
      toast.error('O intervalo vai de 0 a 1440 minutos.');
      setCooldown(String(alerts.data?.cooldownMinutes ?? 10));

      return;
    }

    if (minutes !== alerts.data?.cooldownMinutes) {
      save({ cooldownMinutes: minutes });
    }
  };

  const data = alerts.data;

  return (
    <section
      aria-label="Avisos da equipe por WhatsApp"
      className="rounded-2xl border border-wa-line bg-wa-panel p-3 md:p-4"
    >
      <h2 className="text-[14px] font-semibold text-wa-text">Avisos por WhatsApp</h2>
      <p className="mt-1 text-[13px] text-wa-muted">
        A equipe é avisada no WhatsApp pessoal. Cada pessoa liga o próprio número em Configurações ›
        Notificações.
      </p>

      <ul className="mt-3 flex flex-col">
        {TOGGLES.map((toggle) => (
          <li
            key={toggle.key}
            className="flex min-h-11 flex-wrap items-center justify-between gap-3 border-b border-wa-line py-2.5"
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-[13.5px] font-medium text-wa-text">{toggle.title}</span>
              <span className="text-[12.5px] text-wa-muted">{toggle.description}</span>
            </span>

            <Switch
              checked={data ? data[toggle.key] : false}
              disabled={!data || saving}
              aria-label={toggle.title}
              onCheckedChange={(checked) => {
                save({ [toggle.key]: checked });
              }}
            />
          </li>
        ))}
      </ul>

      <label className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-[13.5px] font-medium text-wa-text">
            Intervalo entre avisos da mesma conversa
          </span>
          <span className="text-[12.5px] text-wa-muted">
            Em minutos. 0 avisa em toda mensagem do cliente.
          </span>
        </span>

        <Input
          type="number"
          min={0}
          max={1440}
          inputMode="numeric"
          value={cooldown}
          disabled={!data || saving}
          className="w-24 border-wa-line bg-wa-header text-wa-text"
          onChange={(event) => {
            setCooldown(event.target.value);
          }}
          onBlur={commitCooldown}
        />
      </label>
    </section>
  );
}

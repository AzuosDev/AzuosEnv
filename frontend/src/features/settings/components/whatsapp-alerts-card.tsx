import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { errorMessage } from '@/api/errors';
import type { AuthUser, WhatsappAlerts } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { toast } from '@/components/ui/toast';
import { Field } from '@/features/auth/components/field';
import { setSession, useSession } from '@/features/auth/session';
import { updateProfile } from '../api';
import { alertPhoneField, isAlertPhoneValid, normalizeAlertPhone } from '../whatsapp-alerts';
import { SettingsCard, SettingsRow } from './settings-card';

/** Os quatro assuntos que o aviso por WhatsApp cobre. */
const TOPICS = [
  {
    key: 'attendance',
    title: 'Atendimento',
    description: 'Conversa nova, transferência e cliente esperando resposta na Central.',
  },
  {
    key: 'assigned',
    title: 'Tarefas atribuídas',
    description: 'Quando alguém põe uma tarefa no seu nome.',
  },
  { key: 'mentions', title: 'Menções', description: 'Quando citam você num comentário.' },
  {
    key: 'dueDates',
    title: 'Prazos',
    description: 'Um resumo por dia, às 08:00, com o que vence hoje e o que está atrasado.',
  },
] as const satisfies readonly { key: keyof WhatsappAlerts; title: string; description: string }[];

/**
 * WhatsApp para alertas: o número pessoal que recebe os avisos e quais assuntos
 * chegam nele. Sem número, nada é enviado.
 */
export function WhatsappAlertsCard() {
  const user = useSession();

  return user ? <Card user={user} /> : null;
}

function Card({ user }: { user: AuthUser }) {
  const queryClient = useQueryClient();
  const [phone, setPhone] = useState(() => alertPhoneField(user.whatsappAlertPhone));
  const [topics, setTopics] = useState<WhatsappAlerts>(user.whatsappAlerts);
  const invalid = !isAlertPhoneValid(phone);

  const save = useMutation({
    mutationFn: () =>
      updateProfile({ whatsappAlertPhone: normalizeAlertPhone(phone), whatsappAlerts: topics }),
    onSuccess: (updated) => {
      setSession(queryClient, updated);
      setPhone(alertPhoneField(updated.whatsappAlertPhone));
      setTopics(updated.whatsappAlerts);
      toast.success(
        updated.whatsappAlertPhone ? 'Avisos salvos.' : 'Avisos por WhatsApp desligados.',
      );
    },
    onError: (error: unknown) => {
      toast.error(errorMessage(error));
    },
  });

  return (
    <SettingsCard
      title="WhatsApp para alertas"
      description="Seu número pessoal, em E.164. Deixe vazio para não receber nada por WhatsApp."
    >
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();

          if (!invalid) {
            save.mutate();
          }
        }}
      >
        <Field
          id="whatsappAlertPhone"
          label="Número para alertas"
          hint="Com país e DDD, por exemplo +5585988880001."
          {...(invalid ? { error: 'Informe o número com país e DDD.' } : {})}
        >
          <Input
            id="whatsappAlertPhone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="+5585988880001"
            value={phone}
            aria-invalid={invalid}
            onChange={(event) => {
              setPhone(event.target.value);
            }}
          />
        </Field>

        <div className="flex flex-col">
          {TOPICS.map((topic, index) => (
            <SettingsRow
              key={topic.key}
              title={topic.title}
              description={topic.description}
              last={index === TOPICS.length - 1}
              control={
                <Switch
                  checked={topics[topic.key]}
                  aria-label={topic.title}
                  onCheckedChange={(checked) => {
                    setTopics({ ...topics, [topic.key]: checked });
                  }}
                />
              }
            />
          ))}
        </div>

        <div className="flex">
          <Button type="submit" disabled={save.isPending || invalid}>
            {save.isPending ? <Spinner label="Salvando" /> : 'Salvar avisos'}
          </Button>
        </div>
      </form>
    </SettingsCard>
  );
}

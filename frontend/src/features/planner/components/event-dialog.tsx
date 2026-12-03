import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  AlignLeft,
  CalendarDays,
  Clock,
  MapPin,
  Users,
  Video,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import type { CalendarEvent, CreateEventInput, UpdateEventInput } from '@/api/types';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DateInput } from '@/components/ui/date-input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SelectNative } from '@/components/ui/select-native';
import { Textarea } from '@/components/ui/textarea';
import { googleIntegrationQuery } from '@/features/admin/api';
import { membersQuery } from '@/features/settings/api';
import { AssigneesPicker } from '@/features/tasks/components/task-pickers';
import { FormAlert } from '@/features/auth/components/field';
import {
  BUSY_OPTIONS,
  RECURRENCE_OPTIONS,
  REMINDER_OPTIONS,
  VISIBILITY_OPTIONS,
  bodyOf,
  draftError,
  draftOf,
  recurrenceLabel,
  type EventDraft,
  type EventVisibility,
} from '../event-form';

export interface EventDialogProps {
  wsId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Dia sugerido quando o evento é novo. */
  day: string;
  event: CalendarEvent | null;
  onCreate: (body: CreateEventInput) => void;
  onUpdate: (eventId: string, body: UpdateEventInput) => void;
}

/** Linha com ícone, no desenho do criador de eventos do Google. */
function Row({
  icon: Icon,
  label,
  children,
}: {
  icon: LucideIcon;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 gap-3">
      <Icon className="mt-2.5 h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <span className="sr-only">{label}</span>
        {children}
      </div>
    </div>
  );
}

/**
 * Evento da agenda nos mesmos campos do Google, porque o Planner publica na
 * agenda conectada: dia e horário, convidados, Meet, local, descrição e, no pé,
 * em qual agenda o evento cai, com livre/ocupado, visibilidade e lembrete.
 */
export function EventDialog({
  wsId,
  open,
  onOpenChange,
  day,
  event,
  onCreate,
  onUpdate,
}: EventDialogProps) {
  const [draft, setDraft] = useState<EventDraft>(() => draftOf(event, day));
  const [touched, setTouched] = useState(false);
  const google = useQuery({ ...googleIntegrationQuery(wsId), enabled: open });
  const members = useQuery({ ...membersQuery(wsId), enabled: open });

  useEffect(() => {
    if (open) {
      setDraft(draftOf(event, day));
      setTouched(false);
    }
  }, [day, event, open]);

  const patch = (change: Partial<EventDraft>): void => {
    setDraft((current) => ({ ...current, ...change }));
    setTouched(true);
  };

  const error = draftError(draft);
  const memberList = members.data ?? [];
  const guests = memberList.filter((member) => draft.attendeeIds.includes(member.userId.id));
  const connected = google.data?.connected === true;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="overflow-hidden md:max-w-xl">
        <DialogHeader>
          <DialogTitle>{event ? 'Editar evento' : 'Novo evento'}</DialogTitle>
          <DialogDescription>
            {connected
              ? 'Os mesmos campos da agenda do Google, que recebe o evento na próxima sincronização.'
              : 'Os mesmos campos da agenda do Google; conecte a conta para o evento chegar lá.'}
          </DialogDescription>
        </DialogHeader>

        <form
          className="flex min-h-0 flex-1 flex-col gap-4"
          onSubmit={(submit) => {
            submit.preventDefault();

            if (error) {
              return;
            }

            if (event) {
              onUpdate(event.id, bodyOf(draft));
            } else {
              onCreate(bodyOf(draft));
            }

            onOpenChange(false);
          }}
        >
          {/* Só os campos rolam: o rodapé com "Criar evento" fica sempre à vista. */}
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
            <div>
              <Label htmlFor="event-title" className="sr-only">
                Título
              </Label>
              <Input
                id="event-title"
                autoFocus
                value={draft.title}
                placeholder="Adicionar título"
                className="h-11 border-transparent bg-transparent px-0 text-[17px] font-semibold focus-visible:border-accent"
                onChange={(change) => {
                  patch({ title: change.target.value });
                }}
              />
            </div>

            <Row icon={Clock} label="Dia e horário">
              <div className="flex flex-wrap items-center gap-2">
                <DateInput
                  id="event-day"
                  clearable={false}
                  value={draft.day}
                  aria-label={draft.allDay ? 'Primeiro dia' : 'Dia'}
                  onChange={(next) => {
                    patch({ day: next, endDay: draft.endDay < next ? next : draft.endDay });
                  }}
                />
                {draft.allDay ? (
                  <DateInput
                    id="event-end-day"
                    clearable={false}
                    value={draft.endDay}
                    aria-label="Último dia"
                    onChange={(next) => {
                      patch({ endDay: next });
                    }}
                  />
                ) : (
                  <div className="flex min-w-0 flex-1 basis-52 items-center gap-2">
                    <Input
                      id="event-start"
                      type="time"
                      step={900}
                      aria-label="Início"
                      className="min-w-0 flex-1"
                      value={draft.start}
                      onChange={(change) => {
                        patch({ start: change.target.value });
                      }}
                    />
                    <span className="shrink-0 text-[13px] text-muted">até</span>
                    <Input
                      id="event-end"
                      type="time"
                      step={900}
                      aria-label="Fim"
                      className="min-w-0 flex-1"
                      value={draft.end}
                      onChange={(change) => {
                        patch({ end: change.target.value });
                      }}
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <label className="flex min-h-11 items-center gap-2 text-[13px] text-body md:min-h-9">
                  <Checkbox
                    checked={draft.allDay}
                    onCheckedChange={(checked) => {
                      patch({ allDay: checked === true });
                    }}
                  />
                  Dia inteiro
                </label>
                <SelectNative
                  aria-label="Repetição"
                  className="min-w-0 flex-1 basis-52"
                  value={
                    RECURRENCE_OPTIONS.some((option) => option.value === draft.recurrence)
                      ? draft.recurrence
                      : 'custom'
                  }
                  onChange={(change) => {
                    patch({
                      recurrence:
                        change.target.value === 'custom' ? draft.recurrence : change.target.value,
                    });
                  }}
                >
                  {RECURRENCE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                  {RECURRENCE_OPTIONS.some((option) => option.value === draft.recurrence) ? null : (
                    <option value="custom">{recurrenceLabel(draft.recurrence)}</option>
                  )}
                </SelectNative>
              </div>
            </Row>

            <Row icon={Users} label="Convidados">
              <AssigneesPicker
                members={memberList}
                value={draft.attendeeIds}
                onChange={(attendeeIds) => {
                  patch({ attendeeIds });
                }}
              >
                <Button
                  type="button"
                  variant="nav"
                  className="h-auto min-h-11 justify-start px-2 text-left md:min-h-9"
                >
                  {guests.length === 0 ? (
                    <span className="text-muted">Adicionar convidados</span>
                  ) : (
                    <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                      {guests.map((member) => (
                        <span key={member.id} className="flex items-center gap-1.5">
                          <Avatar
                            name={member.userId.name}
                            src={member.userId.avatarUrl}
                            className="h-5 w-5"
                          />
                          <span className="truncate text-[13px]">{member.userId.name}</span>
                        </span>
                      ))}
                    </span>
                  )}
                </Button>
              </AssigneesPicker>
            </Row>

            <Row icon={Video} label="Videoconferência">
              <label className="flex min-h-11 items-center gap-2 text-[13px] text-body md:min-h-9">
                <Checkbox
                  checked={draft.conference}
                  onCheckedChange={(checked) => {
                    patch({ conference: checked === true });
                  }}
                />
                Adicionar videoconferência do Google Meet
              </label>
              <Input
                id="event-meet"
                type="url"
                aria-label="Link da reunião"
                value={draft.meetUrl}
                placeholder="Ou cole um link: https://meet.google.com/abc-defg-hij"
                onChange={(change) => {
                  patch({ meetUrl: change.target.value });
                }}
              />
            </Row>

            <Row icon={MapPin} label="Local">
              <Input
                id="event-location"
                aria-label="Local"
                value={draft.location}
                placeholder="Adicionar local"
                maxLength={300}
                onChange={(change) => {
                  patch({ location: change.target.value });
                }}
              />
            </Row>

            <Row icon={AlignLeft} label="Descrição">
              <Textarea
                id="event-description"
                aria-label="Descrição"
                rows={3}
                value={draft.description}
                placeholder="Adicionar descrição"
                maxLength={8000}
                onChange={(change) => {
                  patch({ description: change.target.value });
                }}
              />
            </Row>

            <Row icon={CalendarDays} label="Agenda">
              <p className="text-[13px] text-body">
                {connected ? (
                  <>
                    Agenda do Google
                    {google.data?.email ? ` · ${google.data.email}` : ''}
                  </>
                ) : (
                  <>
                    Só no Azuos.{' '}
                    <Link
                      to="/w/$wsId/configuracoes/integracoes"
                      params={{ wsId }}
                      className="text-accent"
                    >
                      Conectar Google Agenda
                    </Link>
                  </>
                )}
              </p>
              <div className="grid gap-2 sm:grid-cols-3">
                <SelectNative
                  aria-label="Livre ou ocupado"
                  className="min-w-0"
                  value={draft.busy ? 'busy' : 'free'}
                  onChange={(change) => {
                    patch({ busy: change.target.value === 'busy' });
                  }}
                >
                  {BUSY_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </SelectNative>
                <SelectNative
                  aria-label="Visibilidade"
                  className="min-w-0"
                  value={draft.visibility}
                  onChange={(change) => {
                    patch({ visibility: change.target.value as EventVisibility });
                  }}
                >
                  {VISIBILITY_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </SelectNative>
                <SelectNative
                  aria-label="Lembrete"
                  className="min-w-0"
                  value={draft.reminder}
                  onChange={(change) => {
                    patch({ reminder: change.target.value });
                  }}
                >
                  {REMINDER_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </SelectNative>
              </div>
            </Row>
          </div>

          {touched && error ? <FormAlert>{error}</FormAlert> : null}

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                onOpenChange(false);
              }}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={error !== null}>
              {event ? 'Salvar' : 'Criar evento'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

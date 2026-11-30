import { Link } from '@tanstack/react-router';
import { Check, Download, Folder, List, Rocket, Square, SquareCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { useHierarchy } from '@/features/hierarchy/components/hierarchy-provider';
import { cn } from '@/lib/utils';
import { Panel } from './panel';

export interface FirstRunProps {
  wsId: string;
  /** Nome de quem abriu, para a tela falar com a pessoa. */
  name: string;
  /** Já existe alguém além de quem abriu? Muda o passo da equipe. */
  hasTeam: boolean;
  /** O módulo do WhatsApp já respondeu com algum nível para esta pessoa. */
  hasWhatsapp: boolean;
}

interface StepProps {
  index: number;
  done: boolean;
  title: string;
  description: string;
  action: ReactNode;
}

function Step({ index, done, title, description, action }: StepProps) {
  return (
    <li className="flex items-center gap-4 border-t border-line px-4 py-3.5 first:border-t-0">
      <span
        className={cn(
          'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-[1.5px] text-[11.5px] font-bold',
          done ? 'border-success bg-success text-paper' : 'border-line text-muted',
        )}
        aria-hidden="true"
      >
        {done ? <Check className="h-3.5 w-3.5" /> : index}
      </span>

      <span className="min-w-0 flex-1">
        <span
          className={cn(
            'block text-[13.5px] font-semibold',
            done ? 'font-medium text-muted' : 'text-ink',
          )}
        >
          {title}
        </span>
        <span className="mt-0.5 block text-[12px] leading-relaxed text-muted">{description}</span>
      </span>

      {done ? <span className="shrink-0 text-[12px] font-semibold text-muted">feito</span> : action}
    </li>
  );
}

interface NodeProps {
  icon: ReactNode;
  title: string;
  detail: string;
  indent: number;
  accent?: boolean;
}

function DiagramNode({ icon, title, detail, indent, accent }: NodeProps) {
  return (
    <div style={{ marginLeft: `${String(indent * 18)}px` }}>
      {indent > 0 ? <span className="ml-[25px] block h-4 w-0.5 rounded-sm bg-scene-line" /> : null}
      <div
        className={cn(
          'flex items-center gap-3 rounded-xl border bg-surface-2 px-3 py-2.5',
          accent ? 'border-scene-line' : 'border-line',
        )}
      >
        <span
          className={cn(
            'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
            accent ? 'bg-accent text-on-signal' : 'bg-scene text-accent',
          )}
          aria-hidden="true"
        >
          {icon}
        </span>
        <span className="min-w-0">
          <span className="block text-[12.5px] font-semibold text-ink">{title}</span>
          <span className="block truncate text-[11.5px] text-muted">{detail}</span>
        </span>
      </div>
    </div>
  );
}

/**
 * Primeiro acesso: o workspace existe e está vazio. Em vez de "Comece por uma
 * List", a tela mostra o caminho e já leva a cada passo.
 */
export function FirstRun({ wsId, name, hasTeam, hasWhatsapp }: FirstRunProps) {
  const { open } = useHierarchy();
  const first = name.trim().split(/\s+/)[0] ?? name;
  const steps = [true, false, hasTeam, hasWhatsapp];
  const done = steps.filter(Boolean).length;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="heading max-w-[22ch] text-2xl md:text-[30px]">
          Bem-vindo ao Azuos Env, {first}
        </h1>
        <p className="mt-2.5 max-w-[62ch] text-[14px] leading-relaxed text-body">
          Seu workspace está criado e vazio. Em quatro passos ele passa a mostrar o seu dia aqui
          mesmo: tarefas, agenda, tempo e a fila do WhatsApp.
        </p>

        <div
          className="mt-5 flex max-w-[420px] gap-1.5"
          role="img"
          aria-label={`${String(done)} de ${String(steps.length)} passos concluídos`}
        >
          {steps.map((complete, index) => (
            <span
              key={index}
              className={cn('h-[5px] flex-1 rounded-full', complete ? 'bg-accent' : 'bg-surface-2')}
            />
          ))}
        </div>
        <p className="mt-2.5 text-[12px] text-muted">
          <b className="font-semibold tabular-nums text-ink">
            {done} de {steps.length}
          </b>{' '}
          passos concluídos
        </p>
      </div>

      <div className="flex min-w-0 flex-col gap-5 lg:flex-row lg:items-start">
        <Panel
          title="Para começar"
          icon={<Rocket className="h-4 w-4" aria-hidden="true" />}
          meta="some sozinho quando terminar"
          className="min-w-0 flex-[999_1_480px]"
        >
          <ul className="flex flex-col">
            <Step
              index={1}
              done
              title="Criar o workspace"
              description="Feito no cadastro; o prefixo dos IDs das tarefas sai daqui."
              action={null}
            />
            <Step
              index={2}
              done={false}
              title="Criar o primeiro Space"
              description="Um Space por cliente ou por área. Dentro dele ficam as Folders e as Lists."
              action={
                <Button
                  size="sm"
                  className="shrink-0"
                  onClick={() => {
                    open({ type: 'createSpace' });
                  }}
                >
                  Criar Space
                </Button>
              }
            />
            <Step
              index={3}
              done={hasTeam}
              title="Chamar a equipe"
              description="Convite por e-mail com o papel já definido: admin, member, limited ou guest."
              action={
                <Button variant="ghost" size="sm" asChild className="shrink-0">
                  <Link to="/w/$wsId/configuracoes/pessoas" params={{ wsId }}>
                    Convidar
                  </Link>
                </Button>
              }
            />
            <Step
              index={4}
              done={hasWhatsapp}
              title="Conectar o WhatsApp"
              description="Leia o QR Code na Central e as conversas do número passam a cair aqui."
              action={
                <Button variant="ghost" size="sm" asChild className="shrink-0">
                  <Link to="/w/$wsId/whatsapp" params={{ wsId }} search={{ aba: 'conexao' }}>
                    Conectar
                  </Link>
                </Button>
              }
            />
          </ul>

          <div className="flex items-center gap-4 border-t border-line bg-surface-2 px-4 py-3.5">
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-scene text-accent"
              aria-hidden="true"
            >
              <Download className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-semibold text-ink">Vem do ClickUp?</span>
              <span className="mt-0.5 block text-[12px] leading-relaxed text-muted">
                Importe Spaces, Folders, Lists, tarefas e comentários de uma vez.
              </span>
            </span>
            <Button variant="ghost" size="sm" asChild className="shrink-0">
              <Link to="/w/$wsId/configuracoes/dados" params={{ wsId }}>
                Importar
              </Link>
            </Button>
          </div>
        </Panel>

        <Panel
          title="Como o Azuos se organiza"
          icon={<Square className="h-4 w-4" aria-hidden="true" />}
          className="min-w-0 flex-[1_1_320px] lg:max-w-[400px]"
          bodyClassName="p-4"
        >
          <DiagramNode
            icon={<Square className="h-4 w-4" />}
            title="Space"
            detail="o cliente ou a área"
            indent={0}
          />
          <DiagramNode
            icon={<Folder className="h-4 w-4" />}
            title="Folder"
            detail="a frente de trabalho"
            indent={1}
          />
          <DiagramNode
            icon={<List className="h-4 w-4" />}
            title="List"
            detail="onde as tarefas moram"
            indent={2}
          />
          <DiagramNode
            icon={<SquareCheck className="h-4 w-4" />}
            title="Tarefa"
            detail="com prazo, tempo e comentários"
            indent={3}
            accent
          />
        </Panel>
      </div>
    </div>
  );
}

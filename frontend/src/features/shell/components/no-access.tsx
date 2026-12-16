import { Link } from '@tanstack/react-router';
import { ShieldOff } from 'lucide-react';
import { Button } from '@/components/ui/button';

export interface NoAccessProps {
  /** O que a pessoa tentou abrir, em uma frase. */
  what: string;
}

/**
 * Fim de linha de um link direto: a sessão existe, mas o item não é de nenhum
 * workspace desta conta — ou foi apagado. Dizer isso é melhor que um 404 seco.
 */
export function NoAccess({ what }: NoAccessProps) {
  return (
    <main className="stage relative flex min-h-dvh w-full items-center justify-center px-4 py-8">
      <div className="dot-grid pointer-events-none absolute inset-0" aria-hidden="true" />
      <section className="relative flex w-full max-w-md flex-col items-center gap-4 rounded-2xl border border-line bg-surface p-6 text-center">
        <span
          aria-hidden="true"
          className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-2 text-muted"
        >
          <ShieldOff className="h-6 w-6" />
        </span>

        <div>
          <h1 className="heading text-xl">Sem acesso</h1>
          <p className="mt-2 text-[13px] text-muted">
            {what} não está em nenhum workspace desta conta, ou você não tem acesso a ele. Peça o
            acesso a um gestor ou entre com outra conta.
          </p>
        </div>

        <Button asChild>
          <Link to="/workspaces">Ir para meus workspaces</Link>
        </Button>
      </section>
    </main>
  );
}

import { Link } from '@tanstack/react-router';
import { Download, LogOut, MonitorSmartphone, SlidersHorizontal, UserRound } from 'lucide-react';
import { useState } from 'react';
import { Avatar } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { AuthUser } from '@/api/types';
import { InstallDialog } from '@/features/install/components/install-dialog';
import { useInstall } from '@/features/install/use-install';
import { useLogout } from '../hooks/use-logout';

export interface UserMenuProps {
  user: AuthUser;
  /** Dentro de um workspace, o menu também leva a Perfil e Preferências. */
  wsId?: string;
}

/** Menu da conta: identifica o usuário, leva às preferências e encerra a sessão. */
export function UserMenu({ user, wsId }: UserMenuProps) {
  const logout = useLogout();
  const install = useInstall();
  const [installOpen, setInstallOpen] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="Conta"
          data-hint="Sua conta: perfil, tema, instalar o app e sair"
          className="flex h-11 w-11 items-center justify-center rounded-xl border border-line hover:bg-surface-2 md:h-10 md:w-10"
        >
          <Avatar name={user.name} {...(user.avatarUrl ? { src: user.avatarUrl } : {})} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel>
            <span className="block truncate text-ink">{user.name}</span>
            <span className="block truncate text-[12px] text-muted">{user.email}</span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {wsId ? (
            <>
              <DropdownMenuItem asChild>
                <Link to="/w/$wsId/configuracoes/perfil" params={{ wsId }} className="no-underline">
                  <UserRound className="h-4 w-4" aria-hidden="true" />
                  Perfil
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link
                  to="/w/$wsId/configuracoes/preferencias"
                  params={{ wsId }}
                  className="no-underline"
                >
                  <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                  Preferências
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          ) : null}
          {install.state === 'installed' ? null : (
            <>
              <DropdownMenuItem
                disabled={install.busy}
                onSelect={() => {
                  // Convite nativo pronto: um clique instala. Sem ele, o
                  // diálogo mostra o caminho deste navegador.
                  if (install.state === 'ready') {
                    void install.install();

                    return;
                  }

                  setInstallOpen(true);
                }}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Instalar o app
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem
            disabled={logout.isPending}
            onSelect={() => {
              logout.mutate('current');
            }}
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sair
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={logout.isPending}
            onSelect={() => {
              logout.mutate('all');
            }}
          >
            <MonitorSmartphone className="h-4 w-4" aria-hidden="true" />
            Sair de todos os dispositivos
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <InstallDialog open={installOpen} onOpenChange={setInstallOpen} />
    </>
  );
}

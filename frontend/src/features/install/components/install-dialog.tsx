import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useInstall } from '../use-install';
import { InstallGuideSteps } from './install-guide-steps';

export interface InstallDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Convite de instalação fora das Configurações. Em bottom sheet abaixo de 768
 * px, como todo diálogo do app.
 */
export function InstallDialog({ open, onOpenChange }: InstallDialogProps) {
  const install = useInstall();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Instalar o Azuos Env</DialogTitle>
          <DialogDescription>
            O app abre em janela própria, sem a barra do navegador, com ícone no celular e no
            computador — e funciona sem conexão.
          </DialogDescription>
        </DialogHeader>

        {install.state === 'ready' ? (
          <p className="text-[13px] text-body">
            O navegador vai pedir a confirmação. Depois o Azuos Env fica entre os aplicativos do
            aparelho, e o atalho abre direto no seu workspace.
          </p>
        ) : (
          <InstallGuideSteps guide={install.guide} />
        )}

        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">{install.state === 'ready' ? 'Agora não' : 'Entendi'}</Button>
          </DialogClose>
          {install.state === 'ready' ? (
            <Button
              disabled={install.busy}
              onClick={() => {
                void install.install().then(() => {
                  onOpenChange(false);
                });
              }}
            >
              <Download aria-hidden="true" className="h-4 w-4" />
              {install.busy ? 'Instalando…' : 'Instalar o app'}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

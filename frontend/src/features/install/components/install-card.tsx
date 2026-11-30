import { CheckCircle2, Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SettingsCard, SettingsRow } from '@/features/settings/components/settings-card';
import { useInstall } from '../use-install';
import { InstallGuideSteps } from './install-guide-steps';

/**
 * Instalação do app neste aparelho. Com o convite nativo pronto, um botão
 * resolve; sem ele (iPhone, Safari, Firefox), mostra o caminho do navegador.
 */
export function InstallCard() {
  const install = useInstall();

  return (
    <SettingsCard
      title="Instalar o app"
      description="O Azuos Env abre em janela própria, sem a barra do navegador, com ícone no celular e no computador. Instalado, ele também funciona sem conexão."
    >
      {install.state === 'installed' ? (
        <SettingsRow
          last
          title={
            <span className="flex items-center gap-2">
              <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-signal" />
              App instalado neste aparelho
            </span>
          }
          description="Você está na janela do app. Para instalar em outro aparelho, abra o Azuos Env nele e volte aqui."
        />
      ) : install.state === 'ready' ? (
        <SettingsRow
          last
          title="Pronto para instalar"
          description="O navegador abre a confirmação; depois o app fica entre os seus aplicativos."
          control={
            <Button
              disabled={install.busy}
              onClick={() => {
                void install.install();
              }}
            >
              <Download aria-hidden="true" className="h-4 w-4" />
              {install.busy ? 'Instalando…' : 'Instalar o app'}
            </Button>
          }
        />
      ) : (
        <InstallGuideSteps guide={install.guide} />
      )}
    </SettingsCard>
  );
}

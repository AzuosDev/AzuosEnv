import { createFileRoute } from '@tanstack/react-router';
import { useSession } from '@/features/auth/session';
import { InstallCard } from '@/features/install/components/install-card';
import { PreferencesForm } from '@/features/settings/components/preferences-form';

function Page() {
  const user = useSession();

  return (
    <div className="flex flex-col gap-4">
      {user ? <PreferencesForm user={user} /> : null}
      <InstallCard />
    </div>
  );
}

export const Route = createFileRoute('/_app/w/$wsId/configuracoes/preferencias')({
  component: Page,
});

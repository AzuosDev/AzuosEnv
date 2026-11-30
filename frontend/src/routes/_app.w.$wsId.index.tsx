import { createFileRoute } from '@tanstack/react-router';
import { HomePage } from '@/features/home/components/home-page';
import { treeQuery } from '@/features/shell/api';
import { workspaceQuery } from '@/features/settings/api';
import { PageSkeleton } from '@/features/shell/components/page-skeleton';

/**
 * Home do workspace. O loader só garante a árvore e o papel — o que decide
 * entre o primeiro acesso e o painel do dia. Cada bloco busca o resto sozinho,
 * com o próprio esqueleto, para a tela pintar sem esperar a consulta mais lenta.
 */
export const Route = createFileRoute('/_app/w/$wsId/')({
  loader: async ({ context, params }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(treeQuery(params.wsId)),
      context.queryClient.ensureQueryData(workspaceQuery(params.wsId)),
    ]);
  },
  component: function WorkspaceHomeRoute() {
    const { wsId } = Route.useParams();

    return <HomePage wsId={wsId} />;
  },
  pendingComponent: PageSkeleton,
});

import { createFileRoute, redirect } from '@tanstack/react-router';
import { workspaceOfTask } from '@/features/shell/deep-link';
import { NoAccess } from '@/features/shell/components/no-access';
import { PageSkeleton } from '@/features/shell/components/page-skeleton';
import { workspacesQuery } from '@/features/workspaces/api';

/**
 * Link curto da tarefa, o que vai nos avisos por WhatsApp: `/t/AZD-12`. Sem
 * sessão o grupo `_app` manda para o login e volta para cá; com sessão, o
 * prefixo do id diz o workspace e a rota real abre no lugar de sempre.
 */
function TaskLinkFallback() {
  const { customId } = Route.useParams();

  return <NoAccess what={`A tarefa ${customId}`} />;
}

export const Route = createFileRoute('/_app/t/$customId')({
  loader: async ({ context, params }) => {
    const workspaces = await context.queryClient.ensureQueryData(workspacesQuery);
    const workspace = workspaceOfTask(workspaces, params.customId);

    if (workspace) {
      throw redirect({
        to: '/w/$wsId/t/$customId',
        params: { wsId: workspace.id, customId: params.customId },
        replace: true,
      });
    }
  },
  component: TaskLinkFallback,
  pendingComponent: PageSkeleton,
});

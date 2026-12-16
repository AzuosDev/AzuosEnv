import { createFileRoute, redirect } from '@tanstack/react-router';
import { api } from '@/api/client';
import { NoAccess } from '@/features/shell/components/no-access';
import { PageSkeleton } from '@/features/shell/components/page-skeleton';
import { workspacesQuery } from '@/features/workspaces/api';

/**
 * Link direto da conversa, o que vai nos avisos de atendimento:
 * `/whatsapp/conversas/:id`. O id da conversa não diz o workspace, então a rota
 * pergunta a cada workspace da conta qual deles conhece a conversa — quem não
 * tem acesso ao módulo recebe 404 e o laço segue adiante.
 */
async function workspaceOfConversation(
  workspaceIds: string[],
  conversationId: string,
): Promise<string | null> {
  for (const wsId of workspaceIds) {
    const { response } = await api.GET(
      '/api/v1/workspaces/{wsId}/whatsapp/conversations/{conversationId}',
      { params: { path: { wsId, conversationId } } },
    );

    if (response.ok) {
      return wsId;
    }
  }

  return null;
}

export const Route = createFileRoute('/_app/whatsapp/conversas/$conversationId')({
  loader: async ({ context, params }) => {
    const workspaces = await context.queryClient.ensureQueryData(workspacesQuery);
    const wsId = await workspaceOfConversation(
      workspaces.map((workspace) => workspace.id),
      params.conversationId,
    );

    if (wsId) {
      throw redirect({
        to: '/w/$wsId/whatsapp',
        params: { wsId },
        search: { aba: 'conversas', conversa: params.conversationId },
        replace: true,
      });
    }
  },
  component: () => <NoAccess what="Esta conversa do WhatsApp" />,
  pendingComponent: PageSkeleton,
});

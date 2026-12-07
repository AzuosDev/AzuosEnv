import { createFileRoute } from '@tanstack/react-router';
import { workspaceQuery } from '@/features/settings/api';
import { GoalsPage } from '@/features/goals/components/goals-page';

function Page() {
  const { wsId } = Route.useParams();

  return <GoalsPage wsId={wsId} />;
}

export const Route = createFileRoute('/_app/w/$wsId/metas/')({
  component: Page,
  loader: ({ context, params }) => context.queryClient.ensureQueryData(workspaceQuery(params.wsId)),
});

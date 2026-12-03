import { UserPlus } from 'lucide-react';
import type { WorkspaceMemberItem } from '@/api/types';
import { Avatar } from '@/components/ui/avatar';

export interface AssigneeStackProps {
  ids: string[];
  members: WorkspaceMemberItem[];
  max?: number;
  /**
   * Em linha estreita (subtarefa): sem ninguém vira um círculo tracejado e o
   * nome de quem é responsável fica fora, porque a largura é do título.
   */
  compact?: boolean;
}

/** Avatares dos responsáveis; o que não cabe vira "+n". */
export function AssigneeStack({ ids, members, max = 3, compact = false }: AssigneeStackProps) {
  if (ids.length === 0) {
    return compact ? (
      <span className="flex h-6 w-6 items-center justify-center rounded-full border border-dashed border-line text-muted">
        <UserPlus className="h-3 w-3" aria-hidden="true" />
      </span>
    ) : (
      <span className="text-[12.5px] text-muted">Sem responsável</span>
    );
  }

  const people = ids
    .map((id) => members.find((member) => member.userId.id === id)?.userId)
    .filter((user): user is NonNullable<typeof user> => Boolean(user));
  const shown = people.slice(0, max);
  const rest = ids.length - shown.length;

  return (
    <span className="flex items-center gap-1">
      {shown.map((user) => (
        <Avatar key={user.id} name={user.name} src={user.avatarUrl} className="h-6 w-6" />
      ))}
      {rest > 0 ? <span className="text-[12px] text-muted">+{rest}</span> : null}
      {shown.length === 1 && !compact ? (
        <span className="hidden truncate text-[12.5px] text-body lg:inline">{shown[0]?.name}</span>
      ) : null}
    </span>
  );
}

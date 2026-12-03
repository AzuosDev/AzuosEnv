import { Link } from '@tanstack/react-router';
import { CountBadge } from '@/components/ui/count-badge';
import { cn } from '@/lib/utils';
import { useWaAccess } from '@/features/whatsapp/hooks/use-wa-access';
import { NAV_ITEMS, SETTINGS_ITEM, allowedNavItems, type NavItem } from '../nav-items';
import { unreadLabel } from '../nav-badge';

function RailLink({
  item,
  wsId,
  active,
  badge = 0,
}: {
  item: NavItem;
  wsId: string;
  active: boolean;
  /** Não lidas do módulo; 0 esconde o selo. */
  badge?: number;
}) {
  const Icon = item.icon;

  return (
    <Link
      to={item.to}
      params={{ wsId }}
      aria-label={badge > 0 ? `${item.label} — ${unreadLabel(badge)}` : item.label}
      aria-current={active ? 'page' : undefined}
      // A dica sai pela camada global (HintLayer), ao lado do rail.
      data-hint={item.hint}
      data-hint-side="right"
      className={cn(
        'relative flex h-11 w-11 items-center justify-center rounded-lg text-body no-underline hover:bg-surface-2 hover:text-ink',
        active && 'bg-accent/15 text-ink',
      )}
    >
      <Icon className="h-5 w-5" aria-hidden="true" />
      <CountBadge
        count={badge}
        tone="wa"
        className="absolute right-1 top-1 h-4 min-w-4 px-1 text-[10px]"
      />
    </Link>
  );
}

/** Rail de 64 px com os módulos; abaixo de 768 px dá lugar à barra inferior. */
export function NavRail({ wsId, activeId }: { wsId: string; activeId: string | null }) {
  const { level, unread } = useWaAccess(wsId);
  const items = allowedNavItems([...NAV_ITEMS], level !== null);

  return (
    <nav
      aria-label="Navegação global"
      className="hidden w-16 shrink-0 flex-col items-center gap-1.5 border-r border-line bg-paper-2 py-3.5 md:flex"
    >
      <Link
        to="/w/$wsId"
        params={{ wsId }}
        aria-label="Azuos Env — início"
        data-hint="Início do workspace"
        data-hint-side="right"
        className="btn-signal mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl text-[13px] font-bold no-underline"
      >
        &lt;/&gt;
      </Link>

      {items.map((item) => (
        <RailLink
          key={item.id}
          item={item}
          wsId={wsId}
          active={activeId === item.id}
          badge={item.id === 'whatsapp' ? unread : 0}
        />
      ))}

      <span className="flex-1" />

      <RailLink item={SETTINGS_ITEM} wsId={wsId} active={activeId === SETTINGS_ITEM.id} />
    </nav>
  );
}

import { SidebarLogo } from "@/components/ui/dashboard-sidebar";
import type { NotificationItem } from "@/components/ui/notifications";
import { unreadCount, useNotifLocal } from "@/lib/notifLocal";

/**
 * App iPhone, onglets du bas : le seul bouton du haut est le logo. Il ouvre le Menu, où vivent la
 * recherche et les notifications ; le nombre de notifications non lues est posé dessus.
 */
export function BoutonLogo({ items, onClick }: { items: NotificationItem[]; onClick: () => void }) {
  const { read, archived } = useNotifLocal();
  const n = unreadCount(items.filter((x) => !x.read).map((x) => x.id), read, archived);
  return (
    <button type="button" data-haptic="nav" onClick={onClick} aria-label={n ? `Menu, ${n} non lues` : "Menu"} className="relative h-11 w-11">
      <SidebarLogo className="h-11 w-11 rounded-full" />
      {n > 0 && (
        <span aria-hidden className="absolute -right-2 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-badge px-1 text-[12px] font-medium leading-none tabular-nums text-on-badge ring-2 ring-background">
          {n > 9 ? "9+" : n}
        </span>
      )}
    </button>
  );
}

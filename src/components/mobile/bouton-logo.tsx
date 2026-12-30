import { SidebarLogo } from "@/components/ui/dashboard-sidebar";

/** App iPhone, onglets du bas : le logo ouvre le Menu. La cloche des notifications est juste à sa gauche. */
export function BoutonLogo({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" data-haptic="nav" onClick={onClick} aria-label="Menu" className="h-11 w-11">
      <SidebarLogo className="h-11 w-11 rounded-full" />
    </button>
  );
}

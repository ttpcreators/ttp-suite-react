import { SUPABASE_URL } from "@/lib/supabase";
import { roleDemo } from "@/lib/demo/role";
import { useT } from "@/lib/i18n";

/**
 * En haut des deux accueils, pendant la démonstration seulement. Gianni s'y est retrouvé sans le savoir et prenait
 * les exemples pour ses vraies données (31 déc. 2026) : elle se voit, et se quitte d'un toucher.
 */
export function RepereDemo() {
  const t = useT();
  if (!roleDemo()) return null;
  return (
    <div role="note" className="mb-4 flex items-center justify-between gap-3 rounded-[20px] border border-border bg-surface py-2.5 pl-4 pr-2.5">
      <p className="min-w-0 text-[15px] text-foreground">{t("Démo : tout est inventé")}</p>
      {/* La même sortie que « Déconnexion » (src/lib/demo/etat.ts) : tout est effacé, puis l'écran de connexion. */}
      <button type="button" onClick={() => void fetch(`${SUPABASE_URL}/auth/v1/logout`, { method: "POST" })} className="min-h-11 shrink-0 rounded-full bg-primary px-4 text-[14px] font-medium text-primary-foreground">
        {t("Quitter")}
      </button>
    </div>
  );
}

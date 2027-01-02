import { SUPABASE_URL } from "@/lib/supabase";
import { roleDemo } from "@/lib/demo/role";
import { useT } from "@/lib/i18n";

/**
 * Pendant la démonstration seulement, sur toutes les pages des deux espaces. Gianni s'y est retrouvé sans le savoir
 * et prenait les exemples pour ses vraies données (31 déc. 2026) : elle se voit, et se quitte d'un toucher.
 * Au téléphone, juste au-dessus de la barre du bas, assez fin pour ne jamais couvrir un champ de réponse ; dans le coin
 * sur un grand écran. Toujours sous les fenêtres et les messages.
 */
export function RepereDemo() {
  const t = useT();
  if (!roleDemo()) return null;
  return (
    <div role="note" aria-label={t("Démo : tout est inventé")} className="repere-demo fixed bottom-[calc(max(0.75rem,env(safe-area-inset-bottom)-0.625rem)+4.25rem)] left-4 z-[46] flex h-[30px] items-center rounded-full bg-primary pl-3.5 text-primary-foreground md:bottom-4 md:left-auto md:right-4">
      <span className="text-[13px]">{t("Démo")}</span>
      {/* La même sortie que « Déconnexion » (src/lib/demo/etat.ts) : tout est effacé, puis l'écran de connexion. */}
      <button type="button" onClick={() => void fetch(`${SUPABASE_URL}/auth/v1/logout`, { method: "POST" })} className="relative ml-2.5 h-full min-h-0 shrink-0 rounded-r-full border-l border-primary-foreground/30 pl-2.5 pr-3.5 text-[13px] font-medium before:absolute before:-inset-y-[7px] before:inset-x-0 before:content-['']">
        {t("Quitter")}
      </button>
    </div>
  );
}

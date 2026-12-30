/**
 * Feuille « Prévenir le créateur » (nouveauté du 18 décembre 2026) : ouverte juste après qu'une
 * tâche « Contacter Nova pour Léa » est cochée, avec le message déjà écrit. Rien ne part sans le
 * clic sur « Prévenir Léa » : une notification sur son téléphone (daily-digest, comme les autres
 * notifications de l'agence au créateur). Logique : src/lib/prevenirCreateur.ts.
 */
import { useEffect, useState } from "react";
import { Bell, X } from "@/components/icons";
import { Overlay } from "@/components/mobile/ios-sheet";
import { toast } from "@/components/ui/toast";
import { supabase } from "@/lib/supabase";
import { notifyCreator } from "@/lib/push";
import { cn } from "@/lib/utils";
import { MESSAGE_MAX, messagePrevenir, refusMessage, type APrevenir } from "@/lib/prevenirCreateur";
import { EVENT_PREVENIR } from "@/lib/prevenirCreateurEvent";

const field = "w-full rounded-lg border border-border bg-surface px-3 py-2 text-[14px] text-foreground outline-none placeholder:text-faint focus:border-primary";
const ghostBtn = "flex h-11 items-center justify-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-[13px] font-medium text-foreground transition-colors hover:bg-rowhover sm:h-9 sm:text-[12.5px]";
const mainBtn = "flex h-11 items-center justify-center gap-1.5 rounded-full bg-primary px-4 text-[13px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50 sm:h-9";

export function PrevenirCreateurHost() {
  const [p, setP] = useState<APrevenir | null>(null);
  const [texte, setTexte] = useState("");
  useEffect(() => {
    const ouvrir = (e: Event) => {
      const d = (e as CustomEvent<APrevenir>).detail;
      if (!d) return;
      setP(d);
      setTexte(messagePrevenir(d));
      // Créateur à l'espace en anglais : le message proposé est en anglais.
      void supabase
        .from("creators")
        .select("lang")
        .eq("name", d.createur)
        .maybeSingle()
        .then(({ data }) => {
          if ((data as { lang?: string } | null)?.lang === "en") setTexte((cur) => (cur === messagePrevenir(d) ? messagePrevenir(d, "en") : cur));
        });
    };
    window.addEventListener(EVENT_PREVENIR, ouvrir);
    return () => window.removeEventListener(EVENT_PREVENIR, ouvrir);
  }, []);
  if (!p) return null;
  const prenom = p.createur.trim().split(/\s+/)[0];
  const refus = refusMessage(texte);
  const fermer = () => setP(null);
  const envoyer = () => {
    if (refus) return;
    notifyCreator("message", p.createur, texte.trim());
    toast(`${prenom} est prévenu ✓`);
    setP(null);
  };
  return (
    <Overlay className="fixed inset-0 z-[1150] flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClose={fermer} label={`Prévenir ${prenom}`}>
      <div
        role="dialog"
        aria-label={`Prévenir ${prenom}`}
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-border bg-surface shadow-xl sm:rounded-2xl"
      >
        <div className="flex items-center gap-2 border-b border-border px-5 py-3">
          <Bell className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-foreground">Prévenir {p.createur}</span>
          <button type="button" onClick={fermer} aria-label="Fermer" className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-faint hover:bg-rowhover hover:text-foreground sm:h-8 sm:w-8">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-2 px-5 py-4">
          <textarea value={texte} onChange={(e) => setTexte(e.target.value)} rows={3} aria-label="Message" className={cn(field, "resize-none leading-relaxed")} />
          <div className="flex items-center justify-between gap-3 text-[12px] text-muted-foreground">
            <span className={refus && texte.trim() ? "text-late" : undefined}>{refus && texte.trim() ? refus : "Notification sur son téléphone"}</span>
            <span className="tabular-nums">
              {texte.trim().length}/{MESSAGE_MAX}
            </span>
          </div>
        </div>
        <div className="pied-fiche flex items-center justify-end gap-2 border-t border-border px-5 py-3">
          <button type="button" onClick={fermer} className={ghostBtn}>
            Plus tard
          </button>
          <button type="button" onClick={envoyer} disabled={!!refus} className={mainBtn}>
            Prévenir {prenom}
          </button>
        </div>
      </div>
    </Overlay>
  );
}

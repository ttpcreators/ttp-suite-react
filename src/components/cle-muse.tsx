import { useState } from "react";
import { Copy } from "@/components/icons";
import { askConfirm } from "@/components/ui/action-menu";
import { Spin } from "@/components/ui/loader";
import { toast } from "@/components/ui/toast";
import { fmtDay } from "@/lib/dates";
import { creerCleAgent, messagePourAgent } from "@/lib/cleAgentDb";

/**
 * Relier Muse (Marc, 30 déc. 2026) : un second agent, à côté d'Alfred. Muse n'a pas de page
 * d'accord : il reçoit une clé, montrée une seule fois. Deux gestes, dans l'ordre : coller le message
 * dans Muse, puis la clé dans la fenêtre qu'il ouvre. La couper : Connexions Claude, comme les autres.
 */
const NOM = "Muse";
const BOUTON = "flex h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-[15px] transition-colors disabled:opacity-50 md:h-9 md:text-[13px]";

export function CleMuse({ relie, apres }: { relie: { dernierUsage: string | null } | null; apres: () => void }) {
  const [cle, setCle] = useState("");
  const [occupe, setOccupe] = useState(false);
  const relier = async () => {
    if (relie && !(await askConfirm({ title: "Nouvelle clé ?", message: "L'ancienne ne marchera plus.", confirmLabel: "Créer la clé" }))) return;
    setOccupe(true);
    const r = await creerCleAgent(NOM);
    setOccupe(false);
    if ("erreur" in r) return toast(r.erreur);
    setCle(r.cle);
    apres();
  };
  const copier = async (texte: string, fait: string) => {
    try {
      await navigator.clipboard.writeText(texte);
      toast(fait);
    } catch {
      toast("Copie impossible");
    }
  };
  if (cle) {
    return (
      <ol className="flex flex-col gap-4">
        {[
          { titre: "Colle ce message dans Muse", detail: "Il prépare la connexion.", bouton: "Copier le message", go: () => copier(messagePourAgent(NOM), "Message copié ✓") },
          { titre: "Donne-lui la clé", detail: "Dans la fenêtre qu'il ouvre, jamais dans la discussion. Elle ne s'affiche qu'ici.", bouton: "Copier la clé", go: () => copier(cle, "Clé copiée ✓") },
        ].map((x, i) => (
          <li key={x.titre} className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <span className="w-6 shrink-0 text-[28px] font-light leading-none tabular-nums text-foreground">{i + 1}</span>
            <span className="min-w-0 flex-1 basis-44">
              <span className="block text-[15px] text-foreground md:text-[13px]">{x.titre}</span>
              <span className="block text-[13px] leading-snug text-muted-foreground md:text-[12px]">{x.detail}</span>
            </span>
            <button type="button" onClick={() => void x.go()} className={`${BOUTON} bg-primary text-primary-foreground hover:opacity-90`}>
              <Copy className="h-4 w-4" /> {x.bouton}
            </button>
          </li>
        ))}
      </ol>
    );
  }
  return (
    <div className="flex items-center gap-3">
      <span className="min-w-0 flex-1 text-[13px] leading-snug text-muted-foreground">
        {!relie ? "Il partage les données et le journal de l'agence. Ses envois attendent ton accord." : relie.dernierUsage ? `Relié · utilisé le ${fmtDay(relie.dernierUsage)}` : "Relié · pas encore utilisé"}
      </span>
      <button type="button" onClick={() => void relier()} disabled={occupe}
        className={relie ? `${BOUTON} bg-field text-foreground hover:bg-rowhover` : `${BOUTON} bg-primary text-primary-foreground hover:opacity-90`}>
        {occupe && <Spin className="h-4 w-4" />} {relie ? "Nouvelle clé" : "Relier Muse"}
      </button>
    </div>
  );
}

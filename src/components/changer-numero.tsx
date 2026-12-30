import { useState, type FormEvent, type ReactNode } from "react";
import { AlertTriangle, ArrowRight, Calendar, X } from "@/components/icons";
import { Overlay } from "@/components/mobile/ios-sheet";
import { TextField } from "@/components/ui/form";
import { HelpTip } from "@/components/ui/help-tip";
import { Spin } from "@/components/ui/loader";
import { decouper, lireNumero, suitesNumero, type NumeroPris, type QuoiNumero } from "@/lib/changerNumero";
import { cn } from "@/lib/utils";
import { anneeParis } from "../../supabase/functions/_shared/factureNumero.ts";

/**
 * « Changer le numéro » d'une facture, d'un devis ou d'un contrat : l'ancien, le nouveau, et ce que ça
 * entraîne avant de valider. Un numéro déjà pris est refusé ici, puis encore à l'écriture (`onChanger`,
 * qui affiche lui-même ce qui n'a pas marché et rend false : la fenêtre reste ouverte).
 */
export function ChangerNumero({ quoi, nom, actuel, tete = "", autres, compteurs, notes = [], aide, onChanger, onClose }: {
  quoi: QuoiNumero;
  /** De quel document il s'agit : « Nova × Léa ». */
  nom: string;
  actuel: string;
  /** Début de la série, si le numéro actuel est écrit autrement (« D- », « TTP- »). */
  tete?: string;
  autres: readonly NumeroPris[];
  /** Contrats : derniers numéros donnés par série. */
  compteurs?: Readonly<Record<string, unknown>>;
  /** Phrases propres à ce document : déjà envoyé, cité par une autre facture… */
  notes?: readonly string[];
  aide?: ReactNode;
  onChanger: (ref: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const depart = decouper(actuel);
  const [annee, setAnnee] = useState(depart?.annee ?? String(anneeParis()));
  const [numero, setNumero] = useState(depart?.numero ?? "");
  const [encours, setEncours] = useState(false);
  const { ref, erreur } = lireNumero({ actuel, tete: depart?.tete ?? tete, annee, numero, autres });
  const suites = ref ? [...suitesNumero({ quoi, actuel, nouveau: ref, autres, compteurs }), ...notes] : [];
  const fermer = () => { if (!encours) onClose(); };

  async function valider(e: FormEvent) {
    e.preventDefault();
    if (!ref || encours) return;
    setEncours(true);
    if (await onChanger(ref)) return onClose();
    setEncours(false);
  }

  return (
    <Overlay className="fixed inset-0 z-[90] flex items-start justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm sm:p-6" onClose={fermer} label="Changer le numéro">
      <form noValidate onSubmit={(e) => void valider(e)} className="my-2 w-full max-w-lg rounded-2xl border border-border bg-card shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2 text-sm font-titre text-foreground">Changer le numéro {aide && <HelpTip title="Changer un numéro">{aide}</HelpTip>}</div>
          <button type="button" aria-label="Fermer" onClick={fermer} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="px-5 py-4">
          <div className="truncate text-[13px] text-muted-foreground">{nom}</div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[20px] font-titre tabular-nums" aria-live="polite">
            <span className={cn(ref ? "text-faint line-through decoration-1" : "text-foreground")}>{actuel || "Sans numéro"}</span>
            {ref && (
              <>
                <ArrowRight className="h-4 w-4 shrink-0 text-faint" />
                <span className="text-foreground">{ref}</span>
              </>
            )}
          </div>
          <div className="mt-4 flex gap-3">
            <TextField icon={Calendar} label="Année" value={annee} onChange={setAnnee} keyboard="numeric" className="sm:min-w-0!" />
            <TextField label="Numéro" value={numero} onChange={setNumero} keyboard="numeric" className="sm:min-w-0!" />
          </div>
          {erreur ? (
            <p role="alert" className="mt-3 flex items-start gap-1.5 text-[13px] leading-snug text-danger">
              <AlertTriangle className="mt-px h-4 w-4 shrink-0" /> {erreur}
            </p>
          ) : (
            suites.length > 0 && (
              <ul className="mt-3 flex flex-col gap-1.5 text-[13px] leading-snug text-muted-foreground">
                {suites.map((s) => <li key={s}>{s}</li>)}
              </ul>
            )
          )}
        </div>
        <div className="pied-fiche flex items-center justify-end gap-2 border-t border-border px-5 py-3.5 max-sm:[&>button]:min-h-11 max-sm:[&>button]:flex-1">
          <button type="button" disabled={encours} onClick={fermer} className="rounded-lg border border-border bg-surface px-4 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground">Annuler</button>
          <button type="submit" disabled={!ref || encours} className="rounded-lg bg-primary px-4 py-2 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60">{encours ? <Spin size={14} /> : "Changer"}</button>
        </div>
      </form>
    </Overlay>
  );
}

/*
 * « Mes tâches » : l'espace de chacun (Aujourd'hui côté agence, espace freelance).
 * Trois onglets : À faire (les miennes), Données (celles que j'ai données à quelqu'un),
 * Libres (celui qui a le temps la prend : « Je m'en charge »). Sobre : texte blanc et gris,
 * aucun dégradé ni lueur.
 */
import { useState } from "react";
import { Tabs } from "@/components/ui/animated-tabs";
import { fmtDay, todayISO } from "@/lib/dates";
import { cn } from "@/lib/utils";

export type TacheCarte = {
  id: string;
  text: string;
  /** Ligne grise sous le titre : « Pour Gianni », « de Marc », créateur, échéance… */
  sous: string;
  late?: boolean;
};

type Onglet = "afaire" | "donnees" | "libres";
const MONTRES = 5;

export function MesTaches({
  aFaire,
  donnees,
  libres,
  onOpen,
  onPrendre,
  titre = "Mes tâches",
}: {
  aFaire: TacheCarte[];
  donnees: TacheCarte[];
  libres: TacheCarte[];
  onOpen?: (id: string) => void;
  onPrendre?: (id: string) => void;
  titre?: string;
}) {
  const [onglet, setOnglet] = useState<Onglet>(aFaire.length || !libres.length ? "afaire" : "libres");
  const [tout, setTout] = useState(false);
  if (!aFaire.length && !donnees.length && !libres.length) return null;
  const liste = onglet === "afaire" ? aFaire : onglet === "donnees" ? donnees : libres;
  const montres = tout ? liste : liste.slice(0, MONTRES);
  const reste = liste.length - montres.length;
  const vide = onglet === "afaire" ? "Rien à faire pour toi." : onglet === "donnees" ? "Tu n'as confié aucune tâche en cours." : "Aucune tâche libre.";

  return (
    <section className="mb-6 overflow-hidden rounded-[20px] border border-border bg-surface shadow-card" aria-label={titre}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
        <h2 className="text-[17px] font-medium leading-tight text-foreground">{titre}</h2>
        <Tabs
          size="sm"
          label={titre}
          items={[
            { value: "afaire", label: `À faire ${aFaire.length}` },
            { value: "donnees", label: `Confiées ${donnees.length}` },
            { value: "libres", label: `Libres ${libres.length}` },
          ]}
          value={onglet}
          onValueChange={(v) => {
            setOnglet(v as Onglet);
            setTout(false);
          }}
        />
      </div>
      <div className="divide-y divide-border border-t border-border">
        {montres.length === 0 ? (
          <p className="px-4 py-4 text-[13px] text-muted-foreground sm:px-5">{vide}</p>
        ) : (
          montres.map((t) => (
            <div key={t.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
              <button
                type="button"
                disabled={!onOpen}
                onClick={() => onOpen?.(t.id)}
                className="min-w-0 flex-1 text-left outline-none focus-visible:underline disabled:cursor-default"
              >
                <span className="block truncate text-[14px] font-medium text-foreground">{t.text}</span>
                <span className={cn("mt-0.5 block truncate text-[12px] text-muted-foreground sm:text-[13px]", t.late && "text-late")}>{t.sous}</span>
              </button>
              {onglet === "libres" && onPrendre && (
                <button
                  type="button"
                  onClick={() => onPrendre(t.id)}
                  className="inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-[12px] border border-input bg-surface px-3 text-[13px] text-foreground transition-colors hover:bg-rowhover max-sm:h-11"
                >
                  Je m'en charge
                </button>
              )}
            </div>
          ))
        )}
      </div>
      {reste > 0 && (
        <button
          type="button"
          onClick={() => setTout(true)}
          className="flex w-full items-center gap-2 border-t border-border px-4 py-2.5 text-left text-[13px] text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground sm:px-5"
        >
          Voir {reste > 1 ? `les ${reste} autres` : "l'autre"}
        </button>
      )}
    </section>
  );
}

/** Ligne grise d'une tâche : qui (selon l'onglet), créateur, échéance. */
export function sousTitre(parts: (string | null | undefined)[], due: string | null | undefined): { sous: string; late: boolean } {
  const iso = due && /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : null;
  const late = !!iso && iso < todayISO();
  const quand = iso ? (late ? `en retard depuis le ${fmtDay(iso)}` : `pour le ${fmtDay(iso)}`) : null;
  return { sous: [...parts, quand].filter(Boolean).join(" · "), late };
}

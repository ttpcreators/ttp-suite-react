/*
 * « Mes tâches » : l'espace de chacun (Aujourd'hui côté agence, espace freelance).
 * Trois onglets : À faire (les miennes), Données (celles que j'ai données à quelqu'un),
 * Libres (celui qui a le temps la prend : « Je m'en charge »). Sobre : texte blanc et gris,
 * aucun dégradé ni lueur.
 */
import { useState } from "react";
import { Tabs } from "@/components/ui/animated-tabs";
import { BlocAccueil, LigneACocher } from "@/components/accueil-iphone";
import { PhoneDropdown } from "@/components/ui/phone-dropdown";
import { estMiseEnPageIphone } from "@/lib/appNative";
import { fmtAgoDays, fmtDay, todayISO } from "@/lib/dates";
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
  onCocher,
  titre = "Mes tâches",
}: {
  aFaire: TacheCarte[];
  donnees: TacheCarte[];
  libres: TacheCarte[];
  onOpen?: (id: string) => void;
  onPrendre?: (id: string) => void;
  /** App iPhone : le rond devant la tâche la termine. */
  onCocher?: (id: string) => Promise<unknown>;
  titre?: string;
}) {
  const [onglet, setOnglet] = useState<Onglet>(aFaire.length || !libres.length ? "afaire" : "libres");
  const [tout, setTout] = useState(false);
  if (!aFaire.length && !donnees.length && !libres.length) return null;
  const liste = onglet === "afaire" ? aFaire : onglet === "donnees" ? donnees : libres;
  const montres = tout ? liste : liste.slice(0, MONTRES);
  const reste = liste.length - montres.length;
  const vide = onglet === "afaire" ? "Rien à faire pour toi." : onglet === "donnees" ? "Tu n'as confié aucune tâche en cours." : "Aucune tâche libre.";

  // App iPhone : le titre et son nombre sur le fond, une liste à cocher, le choix de la liste à droite.
  if (estMiseEnPageIphone() && onCocher)
    return (
      <BlocAccueil
        titre={onglet === "afaire" ? "À faire" : onglet === "donnees" ? "Confiées" : "Libres"}
        compte={liste.length}
        droite={
          (donnees.length > 0 || libres.length > 0) && (
            <PhoneDropdown
              label={titre}
              className="-my-1.5 bg-transparent pr-0 text-muted-foreground"
              items={[
                { value: "afaire", label: "Les miennes", count: aFaire.length },
                { value: "donnees", label: "Confiées", count: donnees.length },
                { value: "libres", label: "Libres", count: libres.length },
              ]}
              value={onglet}
              onChange={(v) => {
                setOnglet(v as Onglet);
                setTout(false);
              }}
            />
          )
        }
      >
        <div className={cn("lignes", onglet === "afaire" && montres.length > 0 && "[--retrait:52px]")}>
          {montres.length === 0 && <p className="px-4 py-4 text-[15px] text-muted-foreground">{vide}</p>}
          {montres.map((t) =>
            onglet === "afaire" ? (
              <LigneACocher key={t.id} titre={t.text} detail={t.sous} late={t.late} cocher="Terminer" onCocher={() => onCocher(t.id)} onOpen={onOpen && (() => onOpen(t.id))} />
            ) : (
              <div key={t.id} className="flex items-center gap-3 px-4 py-3">
                <button type="button" disabled={!onOpen} onClick={() => onOpen?.(t.id)} className="min-w-0 flex-1 text-left">
                  <span className="line-clamp-2 text-[15px] leading-snug text-foreground">{t.text}</span>
                  <span className={cn("block truncate text-[13px] leading-snug", t.late ? "text-late" : "text-muted-foreground")}>{t.sous}</span>
                </button>
                {onglet === "libres" && onPrendre && (
                  <button type="button" onClick={() => onPrendre(t.id)} className="h-9 shrink-0 rounded-full bg-field px-3.5 text-[13px] text-primary">
                    Prendre
                  </button>
                )}
              </div>
            ),
          )}
          {reste > 0 && (
            <button type="button" onClick={() => setTout(true)} className="px-4 py-3 text-left text-[15px] text-primary">
              Voir {reste > 1 ? `les ${reste} autres` : "l'autre"}
            </button>
          )}
        </div>
      </BlocAccueil>
    );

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
                <span className="line-clamp-2 text-[14px] font-medium text-foreground">{t.text}</span>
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
  const quand = iso ? (late ? `${fmtAgoDays(Math.round((Date.parse(todayISO()) - Date.parse(iso)) / 86_400_000))} de retard` : iso === todayISO() ? "aujourd'hui" : `pour le ${fmtDay(iso)}`) : null;
  return { sous: [...parts, quand].filter(Boolean).join(" · "), late };
}

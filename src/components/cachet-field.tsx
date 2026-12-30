import { useEffect, useRef, useState } from "react";
import { Field, Picker } from "@/components/ui/form";
import { useDansFeuille } from "@/components/ui/feuille-contexte";
import { TitreChamp } from "@/components/ui/titre-champ";
import { cn } from "@/lib/utils";
import { TONE_TEXT } from "@/lib/statusTone";
import {
  CACHET_DEVISES, DEVISE_SIGNE, NATURES_CACHET, cachetDeNature, lireCachet, natureAvecMontant, natureDuCachet,
  type CachetDevise, type NatureCachet,
} from "../../supabase/functions/_shared/cachet.ts";

/**
 * Champ « Cachet » d'une collab : une nature (montant fixe, gifting, affiliation seule,
 * fixe + affiliation), puis un montant HT et sa devise (EUR par défaut) quand la nature en
 * demande un. La colonne reste un texte, écrit sous UNE forme (« 1 500 € HT », « gifting »,
 * « affiliation », « 1 500 € HT + affiliation » : supabase/functions/_shared/cachet.ts).
 * Un ancien texte illisible ouvre le champ sans nature et reste affiché (« Avant : … ») ; il
 * est gardé tel quel tant qu'aucune nature n'est choisie. Un montant manquant ou illisible
 * ne change jamais la valeur : `onInvalid(message)` prévient le formulaire, qui bloque
 * l'enregistrement ; `onInvalid(null)` quand tout se relit.
 */
type State = { nature: NatureCachet | ""; amount: string; devise: CachetDevise; legacy: string };

const montantTexte = (n: number) => String(n).replace(".", ",");

function stateOf(value: string): State {
  const l = lireCachet(value);
  const nature = natureDuCachet(l);
  const amount = natureAvecMontant(nature) && l.montant != null ? montantTexte(l.montant) : "";
  // Sans nature mais pas vide (texte illisible) : gardé tel quel et affiché.
  const legacy = !nature && value.trim() ? value.trim() : "";
  return { nature, amount, devise: l.devise, legacy };
}

const NATURE_OPTIONS = [{ value: "", label: "Aucun" }, ...NATURES_CACHET.map((n) => ({ value: n.value, label: n.label }))];
const DEVISE_OPTIONS = CACHET_DEVISES.map((d) => ({ value: d, label: d === "CHF" ? "CHF" : `${DEVISE_SIGNE[d]} ${d}` }));

export function CachetField({ value, onChange, onInvalid, label = "Cachet", className }: {
  value: string;
  onChange: (v: string) => void;
  /** Message qui bloque l'enregistrement (montant manquant ou illisible), ou null. */
  onInvalid?: (erreur: string | null) => void;
  label?: string;
  className?: string;
}) {
  const [st, setSt] = useState<State>(() => stateOf(value));
  // Dernière valeur envoyée au parent : une autre valeur (formulaire vidé, autre collab) recharge le champ.
  const sent = useRef(value);
  useEffect(() => {
    if (value === sent.current) return;
    sent.current = value;
    setSt(stateOf(value));
    onInvalid?.(null);
    // onInvalid : fonction du parent, pas une donnée à suivre.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const update = (patch: Partial<State>) => {
    const next = { ...st, ...patch };
    setSt(next);
    const r = cachetDeNature(next.nature, next.amount, next.devise, next.legacy);
    onInvalid?.("erreur" in r ? r.erreur : null);
    // Montant manquant ou illisible : la valeur précédente reste, rien n'est envoyé.
    if ("erreur" in r) return;
    sent.current = r.valeur;
    onChange(r.valeur);
  };

  const r = cachetDeNature(st.nature, st.amount, st.devise, st.legacy);
  // L'erreur s'affiche dès qu'un montant est tapé ; un montant encore vide attend l'enregistrement.
  const erreur = "erreur" in r && st.amount.trim() ? r.erreur : null;
  const withAmount = natureAvecMontant(st.nature);
  // Feuille du téléphone : une ligne pour la nature, une pour le montant, une pour la devise.
  const feuille = useDansFeuille();
  if (feuille)
    return (
      <>
        <Field label={label} forme="ligne">
          <Picker ariaLabel={`${label} : nature`} placeholder="Choisir" value={st.nature} onChange={(v) => update({ nature: v as NatureCachet | "" })} options={NATURE_OPTIONS} />
        </Field>
        {withAmount && (
          <>
            <Field label="Montant HT" forme="ligne">
              <input
                inputMode="decimal"
                aria-label={`${label} : montant HT`}
                value={st.amount}
                onChange={(e) => update({ amount: e.target.value.replace(/[^\d\s.,]/g, "") })}
                placeholder="1 500"
                className="w-full min-w-0 bg-transparent py-3.5 text-right text-[17px] tabular-nums text-foreground outline-none placeholder:text-faint"
              />
            </Field>
            <Field label="Devise" forme="ligne">
              <Picker ariaLabel={`${label} : devise`} value={st.devise} onChange={(v) => update({ devise: v as CachetDevise })} options={DEVISE_OPTIONS} />
            </Field>
          </>
        )}
        {(erreur || st.legacy) && (
          <p className={cn("px-4 pt-2 text-[13px] [overflow-wrap:anywhere]", erreur ? TONE_TEXT.wait : "text-muted-foreground")}>
            {erreur ?? `Avant : « ${st.legacy} »${st.nature ? " · remplacé à l'enregistrement" : ""}`}
          </p>
        )}
      </>
    );
  return (
    <div className={cn("flex min-w-0 flex-1 flex-col gap-1.5 sm:min-w-[260px]", className)}>
      <span className="text-[12px] font-medium text-muted-foreground"><TitreChamp>{label}</TitreChamp></span>
      <Picker ariaLabel={`${label} : nature`} placeholder="Nature" value={st.nature} onChange={(v) => update({ nature: v as NatureCachet | "" })} options={NATURE_OPTIONS} />
      {withAmount && (
        <div className="flex items-center gap-2">
          <div className="champ flex h-[42px] min-w-0 flex-1 items-center gap-2 rounded-lg border border-border bg-surface px-3 text-sm text-foreground transition-shadow focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
            <input
              inputMode="decimal"
              aria-label={`${label} : montant HT`}
              value={st.amount}
              onChange={(e) => update({ amount: e.target.value.replace(/[^\d\s.,]/g, "") })}
              placeholder="Montant HT"
              className="min-w-0 flex-1 bg-transparent text-sm tabular-nums text-foreground outline-none placeholder:text-faint"
            />
            <span className="shrink-0 text-[12px] text-faint">HT</span>
          </div>
          <Picker ariaLabel={`${label} : devise`} className="w-[92px] shrink-0" value={st.devise} onChange={(v) => update({ devise: v as CachetDevise })} options={DEVISE_OPTIONS} />
        </div>
      )}
      {erreur && <span className={cn("text-[11px]", TONE_TEXT.wait)}>{erreur}</span>}
      {st.legacy && (
        <span className="text-[11px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">
          Avant : « {st.legacy} »{st.nature ? " · remplacé à l'enregistrement" : ""}
        </span>
      )}
    </div>
  );
}

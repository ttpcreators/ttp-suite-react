import { useEffect, useState } from "react";
import { Fenetre } from "@/components/creator-demarrage";
import { Checkbox } from "@/components/ui/checkbox";
import { StatusPill } from "@/components/ui/status-pill";
import { toast } from "@/components/ui/toast";
import { euro2 } from "@/lib/factureHtml";
import { annulees, erreursInfos, etatFacture, factureCreateurHTML, finIban, ibanLisible, TEXTE_ACCORD, type Etat, type FactureCreateur, type InfosFacturation, type SaisieInfos } from "@/lib/factureCreateur";
import { enregistrerInfos, lireFacturesCreateur, lireInfosFacturation } from "@/lib/factureCreateurDb";
import { fmtDay, todayISO } from "@/lib/dates";
import { useT } from "@/lib/i18n";
import { keyboardProps, type KeyboardKind } from "@/lib/inputKeyboard";
import { printHtml } from "@/lib/printPdf";
import type { StatusTone } from "@/lib/statusTone";
import { useLiveKey } from "@/lib/useLive";
import { cn } from "@/lib/utils";

/*
 * Espace créateur : ses informations de facturation (RIB, TVA, accord), qu'il est seul à pouvoir
 * écrire, et les factures que l'agence a émises en son nom. Règles : src/lib/factureCreateur.ts.
 */

const CARTE = "rounded-[20px] bg-surface p-4 md:p-5";
const GROS = "h-12 w-full rounded-full bg-primary text-[15px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50";

/** Carte « Facturation » de Mes informations. Rien tant que la base n'est pas prête. */
export function CarteFacturation({ creatorId, nom, siren, adresse, apercu, locale }: {
  creatorId: string; nom: string; siren: string | null; adresse: string | null;
  /** Vue par l'agence : lecture seule, seul le créateur peut écrire. */
  apercu: boolean; locale: string;
}) {
  const t = useT();
  const live = useLiveKey();
  const [infos, setInfos] = useState<InfosFacturation | null | undefined>(undefined);
  const [ouvert, setOuvert] = useState(false);
  useEffect(() => {
    let alive = true;
    void lireInfosFacturation(creatorId).then((r) => alive && "data" in r && setInfos(r.data[0] ?? null));
    return () => { alive = false; };
  }, [creatorId, live]);
  if (infos === undefined) return null;

  const manque = [!siren?.trim() && "SIREN", !adresse?.trim() && t("Adresse").toLowerCase()].filter(Boolean).join(", ");
  const pret = !!infos?.accord_at;
  return (
    <div className={CARTE}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[15px] font-semibold text-foreground">{t("Facturation")}</div>
          <div className="mt-0.5 text-[13px] leading-snug text-muted-foreground">
            {!infos ? t("Ton RIB et ta TVA, pour que les marques te paient directement.")
              : pret ? t("Accord donné le {date}, compte finissant par {fin}.", { fin: finIban(infos.iban), date: fmtDay(infos.accord_at, locale) })
              : t("Compte finissant par {fin}. Il manque ton accord.", { fin: finIban(infos.iban) })}
          </div>
          {manque && <div className="mt-1 text-[13px] text-wait">{t("À ajouter au-dessus : {manque}.", { manque })}</div>}
        </div>
        {!apercu && (
          <button type="button" onClick={() => setOuvert(true)} className={cn("h-11 shrink-0 rounded-full px-4 text-[14px] font-semibold transition-opacity hover:opacity-90", infos && pret ? "bg-field text-foreground" : "bg-primary text-primary-foreground")}>
            {infos ? (pret ? t("Modifier") : t("Compléter")) : t("Remplir")}
          </button>
        )}
      </div>
      {ouvert && <Formulaire nom={nom} infos={infos} onClose={() => setOuvert(false)} onFait={(r) => { setInfos(r); setOuvert(false); toast(t("Infos enregistrées ✓")); }} />}
    </div>
  );
}

function Formulaire({ nom, infos, onClose, onFait }: { nom: string; infos: InfosFacturation | null; onClose: () => void; onFait: (r: InfosFacturation) => void }) {
  const t = useT();
  const [s, setS] = useState<SaisieInfos>({
    nom: infos?.nom ?? nom, societe: infos?.societe ?? false, mentions: infos?.mentions ?? "", regime: infos?.regime_tva ?? "", numeroTva: infos?.numero_tva ?? "",
    titulaire: infos?.titulaire ?? nom, iban: ibanLisible(infos?.iban), bic: infos?.bic ?? "", accord: !!infos?.accord_at,
  });
  const [essaye, setEssaye] = useState(false);
  const [busy, setBusy] = useState(false);
  const faute = essaye ? erreursInfos(s) : {};
  const set = (p: Partial<SaisieInfos>) => setS((x) => ({ ...x, ...p }));

  const enregistrer = async () => {
    setEssaye(true);
    if (Object.keys(erreursInfos(s)).length) return;
    setBusy(true);
    // Le texte accepté est gardé tel qu'il est affiché, dans sa langue.
    const r = await enregistrerInfos(s, s.accord ? t(TEXTE_ACCORD) : null);
    setBusy(false);
    if ("erreur" in r) return toast(t("Ça n'a pas marché. Réessaie dans un instant."), { variant: "warning" });
    onFait(r);
  };
  const champ = (k: "nom" | "mentions" | "numeroTva" | "titulaire" | "iban" | "bic", label: string, o: { aide?: string; clavier?: KeyboardKind } = {}) => {
    const e = faute[k as keyof typeof faute];
    return (
      <div>
        <label className="block rounded-xl bg-field px-3.5 py-2.5">
          <span className="block text-[12px] text-muted-foreground">{label}</span>
          <input {...keyboardProps(o.clavier)} value={s[k]} onChange={(ev) => set({ [k]: ev.target.value })} placeholder={o.aide} aria-invalid={e ? true : undefined}
            className="mt-0.5 !min-h-0 w-full bg-transparent text-[16px] text-foreground outline-none placeholder:text-faint" />
        </label>
        {e && <p role="alert" className="px-1 pt-1.5 text-[13px] font-medium text-foreground">{t(e)}</p>}
      </div>
    );
  };
  const choix = (titre: string, options: { on: boolean; label: string; go: () => void }[], e?: string) => (
    <fieldset>
      <legend className="px-1 pb-1.5 text-[13px] text-muted-foreground">{titre}</legend>
      <div className="flex rounded-full bg-field p-0.5">
        {options.map((o) => (
          <button key={o.label} type="button" aria-pressed={o.on} onClick={o.go} className={cn("min-h-11 flex-1 rounded-full px-3 text-[14px] font-medium transition-colors", o.on ? "bg-foreground text-background" : "text-muted-foreground")}>{o.label}</button>
        ))}
      </div>
      {e && <p role="alert" className="px-1 pt-1.5 text-[13px] font-medium text-foreground">{t(e)}</p>}
    </fieldset>
  );

  return (
    <Fenetre titre={t("Facturation")} detail={t("Visible par toi et les deux fondateurs de l'agence. Toi seul peux le changer.")} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void enregistrer(); }}>
        <div className="-mx-1 flex max-h-[58dvh] flex-col gap-4 overflow-y-auto px-1 pb-1">
          {choix(t("Tu factures en tant que"), [
            { on: !s.societe, label: t("Indépendant"), go: () => set({ societe: false }) },
            { on: s.societe, label: t("Société"), go: () => set({ societe: true }) },
          ])}
          {champ("nom", s.societe ? t("Nom de la société") : t("Prénom et nom"))}
          {s.societe && champ("mentions", t("Forme, capital, RCS"), { aide: "SASU, 1 000 €, RCS Paris" })}
          {choix(t("Tu ajoutes la TVA sur tes factures ?"), [
            { on: s.regime === "franchise", label: t("Non"), go: () => set({ regime: "franchise" }) },
            { on: s.regime === "assujetti", label: t("Oui, 20 %"), go: () => set({ regime: "assujetti" }) },
          ], faute.regime)}
          <p className="-mt-2 px-1 text-[13px] leading-snug text-muted-foreground">{t("Micro-entreprise sous le seuil de TVA : c'est non. En cas de doute, demande à ton comptable.")}</p>
          {s.regime === "assujetti" && champ("numeroTva", t("Numéro de TVA"), { clavier: "handle" })}
          {champ("titulaire", t("Titulaire du compte"))}
          {champ("iban", "IBAN", { clavier: "handle" })}
          {champ("bic", t("BIC (facultatif)"), { clavier: "handle" })}
          <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-field p-3.5">
            <Checkbox checked={s.accord} onCheckedChange={(v) => set({ accord: v === true })} className="mt-0.5" aria-label={t("Je donne mon accord")} />
            <span className="text-[14px] leading-snug text-foreground">{t(TEXTE_ACCORD)}</span>
          </label>
        </div>
        {!s.accord && <p className="px-1 pt-3 text-[13px] text-muted-foreground">{t("Sans ton accord, l'agence ne peut pas faire de facture pour toi.")}</p>}
        <button type="submit" disabled={busy} className={cn("mt-4", GROS)}>{t("Enregistrer")}</button>
      </form>
    </Fenetre>
  );
}

const TON: Record<Etat, StatusTone> = { "a-envoyer": "info", attendue: "progress", retard: "late", payee: "ok", annulee: "closed" };
/** Ce que voit le créateur : « À envoyer » est l'affaire de l'agence. */
const LABEL: Record<Etat, string> = { "a-envoyer": "Émise", attendue: "Envoyée", retard: "En retard", payee: "Payée", annulee: "Annulée" };

/** Factures émises en son nom, dans « Mes gains ». Rien s'il n'y en a pas. */
export function MesFactures({ creatorId, locale }: { creatorId: string; locale: string }) {
  const t = useT();
  const live = useLiveKey();
  const [l, setL] = useState<FactureCreateur[]>([]);
  useEffect(() => {
    let alive = true;
    void lireFacturesCreateur(creatorId).then((r) => alive && "data" in r && setL(r.data));
    return () => { alive = false; };
  }, [creatorId, live]);
  if (!l.length) return null;
  const ko = annulees(l);
  const jour = todayISO();
  return (
    <section>
      <h2 className="mb-2 px-1 text-[20px] font-semibold tracking-[-0.02em]">{t("Factures à ton nom")}</h2>
      <div className="divide-y divide-border overflow-hidden rounded-[20px] bg-surface">
        {l.map((f) => {
          const e = etatFacture(f, ko, jour);
          return (
            <button key={f.id} type="button" onClick={() => printHtml(factureCreateurHTML(f))} aria-label={`${t("Ouvrir")} : ${f.ref}`} className="flex min-h-[60px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-rowhover">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[16px] font-semibold text-foreground">{f.contenu.marque}</span>
                <span className="block truncate text-[13px] text-muted-foreground">{f.ref} · {fmtDay(f.date_emission, locale)}</span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <span className="text-[16px] font-semibold tabular-nums">{euro2(f.ttc)}</span>
                <StatusPill tone={f.type === "avoir" ? "closed" : TON[e]} size="xs">{t(f.type === "avoir" ? "Avoir" : LABEL[e])}</StatusPill>
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-2 px-1 text-[13px] text-muted-foreground">{t("Une erreur ? Dis-le à ton agence sous 7 jours. La marque te paie directement, puis l'agence t'envoie sa commission.")}</p>
    </section>
  );
}

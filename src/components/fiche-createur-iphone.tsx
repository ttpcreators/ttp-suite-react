/**
 * App iPhone : la fiche d'un créateur côté agence, pensée comme une fiche Contacts (Marc,
 * 29 déc. 2026). La photo, le nom et quatre touches ; puis des listes titrées, une ligne par sujet.
 * Un long formulaire ne s'étale jamais dans la page : sa ligne l'ouvre dans une feuille.
 * L'ordinateur garde ses cartes (views/CreatorDetail.tsx, views/CreatorTracking.tsx).
 */
import { useState, type ComponentType, type FormEvent, type ReactNode } from "react";
import { BlocAccueil } from "@/components/accueil-iphone";
import { ChevronRight, Copy, Plus, Trash2 } from "@/components/icons";
import { IosSheet } from "@/components/mobile/ios-sheet";
import { SwipeRow } from "@/components/mobile/swipe-row";
import { askConfirm } from "@/components/ui/action-menu";
import { FeuilleFormulaire, SelectField, TextAreaField, TextField } from "@/components/ui/form";
import { toast } from "@/components/ui/toast";
import { IconeTitre, TitreChamp } from "@/components/ui/titre-champ";
import { useAppState, type AppState } from "@/lib/appState";
import { enregistrerJournal } from "@/lib/creatorJournalDb";
import { EXCHANGE_META, JOURNAL_KEY, type ExchangeType, type JournalEntry } from "@/lib/creatorTracking";
import { fmtDay, todayISO } from "@/lib/dates";
import { haptic } from "@/lib/haptics";
import type { LigneSuivi } from "@/lib/suiviCreateur";
import { cn } from "@/lib/utils";

type Icone = ComponentType<{ className?: string }>;
const aller = (vue: string) => window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: vue }));
const Chevron = () => <ChevronRight className="h-[18px] w-[18px] shrink-0 text-foreground/25" strokeWidth={2} aria-hidden />;

// ───────────────────────────── les briques ─────────────────────────────

/** Une liste titrée. Sans titre : elle suit la précédente. */
export function Liste({ titre, compte, droite, children }: { titre?: string; compte?: number; droite?: ReactNode; children: ReactNode }) {
  const lignes = <div className="lignes overflow-hidden rounded-[20px] bg-surface">{children}</div>;
  return titre ? <BlocAccueil titre={titre} compte={compte} droite={droite}>{lignes}</BlocAccueil> : lignes;
}

/** Le bouton texte à droite d'un titre (« Modifier »). */
export function LienTitre({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="-my-1.5 flex h-11 items-end pb-1.5 text-[16px] text-primary">{children}</button>;
}

/**
 * Une ligne : le sujet, sa valeur à droite, une précision dessous. Elle mène quelque part quand
 * `onClick` ou `href` est donné ; `action` en fait un bouton bleu (« Ajouter une note »). `sujet` : le
 * titre nomme une info (« Commission »), il prend donc son icône.
 */
export function LigneFiche({ titre, sujet, valeur, detail, late, icon: Icon, logo, action, onClick, href, droite }: {
  titre: string; sujet?: boolean; valeur?: ReactNode; detail?: ReactNode; late?: boolean; icon?: Icone; /** Le logo d'un réseau, à la place d'une icône. */ logo?: ReactNode; action?: boolean; onClick?: () => void; href?: string; droite?: ReactNode;
}) {
  const contenu = (
    <>
      {Icon && <Icon className={cn("h-[22px] w-[22px] shrink-0", action ? "text-primary" : "text-muted-foreground")} />}
      {sujet && !Icon && !logo && <IconeTitre titre={titre} className="h-[22px] w-[22px] shrink-0 text-muted-foreground" />}
      {logo && <span className="grid h-[22px] w-[22px] shrink-0 place-items-center text-foreground [&_svg]:h-5 [&_svg]:w-5">{logo}</span>}
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3">
          <span className={cn("min-w-0 text-[17px] leading-snug [overflow-wrap:anywhere]", action ? "text-primary" : "text-foreground")}>{titre}</span>
          {valeur && <span className="shrink-0 text-[17px] leading-snug tabular-nums text-muted-foreground">{valeur}</span>}
        </span>
        {detail && <span className={cn("mt-0.5 line-clamp-2 block text-[15px] leading-snug [overflow-wrap:anywhere]", late ? "text-late" : "text-muted-foreground")}>{detail}</span>}
      </span>
      {droite}
      {(onClick || href) && !action && !droite && <Chevron />}
    </>
  );
  const classe = "flex min-h-[52px] w-full items-center gap-3 px-4 py-3 text-left";
  if (href) return <a href={href} target={/^(tel|mailto):/.test(href) ? undefined : "_blank"} rel="noreferrer" className={cn(classe, "active:bg-muted")}>{contenu}</a>;
  if (onClick) return <button type="button" data-haptic={action ? undefined : "nav"} onClick={onClick} className={cn(classe, "transition-colors active:bg-muted")}>{contenu}</button>;
  return <div className={classe}>{contenu}</div>;
}

/** Une coordonnée, comme dans Contacts : son nom en petit, la valeur dessous (bleue si elle s'ouvre), copier à droite. */
export function LigneContact({ label, valeur, href }: { label: string; valeur: string | null | undefined; href?: string | null }) {
  const v = valeur?.trim();
  if (!v || v === "—") return null;
  const texte = (
    <>
      <span className="block text-[14px] leading-snug text-muted-foreground"><TitreChamp lecture>{label}</TitreChamp></span>
      <span className={cn("block text-[17px] leading-snug [overflow-wrap:anywhere]", href ? "text-primary" : "text-foreground")}>{v}</span>
    </>
  );
  return (
    <div className="flex items-center gap-2 pl-4 pr-1.5">
      {href ? <a href={href} target={/^(tel|mailto):/.test(href) ? undefined : "_blank"} rel="noreferrer" className="min-w-0 flex-1 py-2.5 active:opacity-60">{texte}</a> : <span className="min-w-0 flex-1 py-2.5">{texte}</span>}
      <button
        type="button"
        aria-label={`Copier : ${label}`}
        onClick={() => {
          void navigator.clipboard?.writeText(v);
          haptic("succes");
          toast(`${label} : copié ✓`);
        }}
        className="grid h-11 w-11 shrink-0 place-items-center text-foreground/35 active:text-foreground"
      >
        <Copy className="h-[18px] w-[18px]" />
      </button>
    </div>
  );
}

/** Une feuille de lecture : son titre, « OK » pour fermer. Le contenu garde ses propres boutons. */
export function FeuilleFiche({ titre, onClose, children }: { titre: string; onClose: () => void; children: ReactNode }) {
  return (
    <IosSheet onClose={onClose} label={titre}>
      <div className="fiche-feuille bg-panel">
        <div className="ios-bar sticky top-0 z-10 grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-border/70 px-4 pb-3 pt-6">
          <span />
          <div className="max-w-[230px] truncate text-center text-[17px] font-medium text-foreground">{titre}</div>
          <button type="button" onClick={onClose} className="justify-self-end text-[17px] font-medium text-primary">OK</button>
        </div>
        <div className="flex flex-col gap-3 px-4 pt-4">{children}</div>
      </div>
    </IosSheet>
  );
}

// ───────────────────────────── l'en-tête ─────────────────────────────

export type ToucheFiche = { key: string; label: string; icon: ReactNode; onClick?: () => void; href?: string };

export function EnTeteFiche({ photo, nom, identite, etat, touches }: { photo: ReactNode; nom: string; identite: string; etat?: ReactNode; touches: ToucheFiche[] }) {
  const classe = "flex h-[62px] min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-[16px] bg-surface px-1 text-primary transition-colors active:bg-muted";
  return (
    <section aria-label="Identité" className="flex flex-col items-center pb-4 text-center">
      {photo}
      <h1 className="mt-3 text-balance text-[28px] font-medium leading-[1.12] tracking-title text-foreground">{nom}</h1>
      {identite && <p className="mt-1 text-[16px] leading-snug text-muted-foreground">{identite}</p>}
      {etat && <div className="mt-1.5 text-[15px] leading-snug text-muted-foreground">{etat}</div>}
      <div className="mt-4 flex w-full gap-2">
        {touches.map((t) => {
          const dedans = (
            <>
              {t.icon}
              <span className="max-w-full truncate text-[12px] leading-tight">{t.label}</span>
            </>
          );
          return t.href ? (
            <a key={t.key} href={t.href} target={/^(tel|mailto):/.test(t.href) ? undefined : "_blank"} rel="noreferrer" className={classe}>{dedans}</a>
          ) : (
            <button key={t.key} type="button" onClick={t.onClick} className={classe}>{dedans}</button>
          );
        })}
      </div>
    </section>
  );
}

/** Ses chiffres, deux par rangée, séparés d'un filet. Un chiffre inconnu ne prend pas de place. */
export function ChiffresIphone({ items }: { items: { label: string; valeur: string }[] }) {
  const connus = items.filter((x) => x.valeur && x.valeur !== "—");
  if (!connus.length) return null;
  return (
    <dl className="grid grid-cols-2 overflow-hidden rounded-[20px] bg-surface">
      {connus.map((x, i) => (
        <div
          key={x.label}
          className={cn(
            "min-w-0 px-4 py-3",
            i % 2 === 1 && "border-l-[0.5px] border-[var(--filet)]",
            i >= 2 && "border-t-[0.5px] border-[var(--filet)]",
            i === connus.length - 1 && i % 2 === 0 && "col-span-2",
          )}
        >
          <dt className="truncate text-[14px] leading-snug text-muted-foreground">{x.label}</dt>
          <dd className="mt-0.5 truncate text-[22px] font-medium leading-tight tracking-tight tabular-nums text-foreground">{x.valeur}</dd>
        </div>
      ))}
    </dl>
  );
}

// ───────────────────────────── l'accompagnement ─────────────────────────────

const majuscule = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const OU: Partial<Record<LigneSuivi["cle"], string>> = { collabs: "collabs", argent: "reversements", taches: "todo", contrat: "echeances" };

/** « Où on en est » : ses collabs en cours d'abord, puis ce qui se suit (argent, échange, point, tâches). */
export function SuiviIphone({ lignes, founder }: { lignes: readonly LigneSuivi[]; founder: boolean }) {
  const collabs = lignes.find((l) => l.cle === "collabs");
  const enCours = collabs?.points ?? [];
  // Le dernier échange se lit déjà dans le journal, juste dessous : ici, seulement s'il date trop.
  const suite = lignes.filter((l) => !(l.cle === "collabs" && enCours.length > 0) && !(l.cle === "echange" && !l.retard));
  // Reversements et fins de contrat : pages réservées aux fondateurs.
  const ouvrir = (cle: LigneSuivi["cle"]) => {
    const vue = OU[cle];
    return vue && (founder || (cle !== "argent" && cle !== "contrat")) ? () => aller(vue) : undefined;
  };
  return (
    <>
      {enCours.length > 0 && (
        <Liste titre="Collabs en cours" compte={enCours.length + (collabs?.reste ?? 0)}>
          {enCours.map((p, i) => (
            <LigneFiche key={i} titre={p.texte} valeur={p.delai} detail={p.note} late={p.retard} onClick={() => aller("collabs")} />
          ))}
          {!!collabs?.reste && <LigneFiche titre={`Voir ${collabs.reste === 1 ? "l'autre" : `les ${collabs.reste} autres`}`} action onClick={() => aller("collabs")} />}
        </Liste>
      )}
      {suite.length > 0 && (
        <Liste titre="Suivi">
          {suite.map((l) => (
            <LigneFiche
              key={l.cle}
              sujet
              titre={l.libelle}
              // Un texte court se lit à droite, comme dans Réglages ; une phrase passe dessous.
              valeur={l.texte.length <= 16 ? l.texte : undefined}
              detail={majuscule([l.texte.length > 16 ? l.texte : "", l.note, l.points?.[0]?.texte, l.delai].filter(Boolean).join(" · ")) || undefined}
              late={l.retard}
              onClick={ouvrir(l.cle)}
            />
          ))}
        </Liste>
      )}
    </>
  );
}

const jid = () => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));
const vierge = (): JournalEntry => ({ id: jid(), date: todayISO(), type: "appel", resume: "", decisions: "", actions: "", prochainPoint: "" });
/** Échanges montrés d'emblée. */
const ECHANGES = 3;

/** Le journal d'accompagnement : les derniers échanges, et une feuille pour en noter un en quelques secondes. */
export function JournalIphone({ name }: { name: string }) {
  const cle = name.trim().toLowerCase();
  const { data: map } = useAppState<Record<string, JournalEntry[]>>((s: AppState) => (s[JOURNAL_KEY] as Record<string, JournalEntry[]>) ?? {});
  // Copie enregistrée ici, affichée tant que la relecture n'est pas revenue.
  const [ecrit, setEcrit] = useState<{ apres: unknown; liste: JournalEntry[] } | null>(null);
  const [ouvert, setOuvert] = useState<JournalEntry | null>(null);
  const [tout, setTout] = useState(false);
  const [busy, setBusy] = useState(false);
  if (map === null) return null;
  const liste = [...(ecrit && ecrit.apres === map ? ecrit.liste : (map[cle] ?? []))].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const visibles = tout ? liste : liste.slice(0, ECHANGES);

  const ranger = async (neuve: JournalEntry[], dit: string) => {
    if (busy) return false;
    setBusy(true);
    const ok = await enregistrerJournal(cle, neuve).catch(() => false);
    setBusy(false);
    if (ok) setEcrit({ apres: map, liste: neuve });
    toast(ok ? dit : "Rien n'a été enregistré, réessaie");
    return ok;
  };
  const enregistrer = async (e: FormEvent) => {
    e.preventDefault();
    if (!ouvert) return;
    const neuve = liste.some((x) => x.id === ouvert.id) ? liste.map((x) => (x.id === ouvert.id ? ouvert : x)) : [ouvert, ...liste];
    if (await ranger(neuve, "Échange noté ✓")) {
      haptic("succes");
      setOuvert(null);
    }
  };
  const supprimer = async (x: JournalEntry) => {
    if (await askConfirm({ title: "Supprimer cet échange ?", message: "Il sera retiré du journal pour de bon.", confirmLabel: "Supprimer", danger: true })) await ranger(liste.filter((y) => y.id !== x.id), "Échange supprimé ✓");
  };
  const modifier = (patch: Partial<JournalEntry>) => setOuvert((o) => (o ? { ...o, ...patch } : o));

  return (
    <>
      <Liste titre="Journal" compte={liste.length}>
        {visibles.map((x) => (
          <SwipeRow key={x.id} actions={[{ key: "suppr", label: "Supprimer", icon: Trash2, tone: "red", onClick: () => void supprimer(x) }]}>
            <LigneFiche titre={EXCHANGE_META[x.type]?.label ?? "Échange"} valeur={fmtDay(x.date)} detail={x.resume || x.decisions || x.actions || undefined} onClick={() => setOuvert(x)} />
          </SwipeRow>
        ))}
        {liste.length > ECHANGES && <LigneFiche titre={tout ? "Voir moins" : `Voir les ${liste.length} échanges`} action onClick={() => setTout((v) => !v)} />}
        <LigneFiche titre="Noter un échange" icon={Plus} action onClick={() => setOuvert(vierge())} />
      </Liste>
      {ouvert && (
        <FeuilleFormulaire title={liste.some((x) => x.id === ouvert.id) ? "Échange" : "Noter un échange"} submitLabel="Enregistrer" disabled={busy || !(ouvert.resume || ouvert.decisions || ouvert.actions || ouvert.prochainPoint).trim()} onClose={() => setOuvert(null)} onSubmit={(e) => void enregistrer(e)}>
          <div className="grid grid-cols-2 gap-3">
            <SelectField label="Type" value={ouvert.type} onChange={(v) => modifier({ type: v as ExchangeType })} options={(Object.keys(EXCHANGE_META) as ExchangeType[]).map((t) => ({ value: t, label: EXCHANGE_META[t].label }))} />
            <TextField label="Date" type="date" value={ouvert.date} onChange={(v) => modifier({ date: v || todayISO() })} />
          </div>
          <TextAreaField label="Ce qui s'est dit" value={ouvert.resume} onChange={(v) => modifier({ resume: v })} placeholder="Écris, ou dicte avec le micro du clavier" />
          <TextAreaField label="Décisions" value={ouvert.decisions} onChange={(v) => modifier({ decisions: v })} rows={2} placeholder="Ce qui a été décidé" />
          <TextAreaField label="À faire ensuite" value={ouvert.actions} onChange={(v) => modifier({ actions: v })} rows={2} placeholder="Qui fait quoi" />
          <TextField label="Prochain point" type="date" value={ouvert.prochainPoint} onChange={(v) => modifier({ prochainPoint: v })} />
        </FeuilleFormulaire>
      )}
    </>
  );
}

import { useEffect, useState, type ReactNode } from "react";
import { Check, ChevronDown, ExternalLink } from "@/components/icons";
import { Fenetre } from "@/components/creator-demarrage";
import { toast } from "@/components/ui/toast";
import { STEPS, STEP_COUNT, isDone, stepDef } from "@/lib/collabs";
import { RESUME_BLOCKS } from "@/lib/briefResume";
import { fmtDayAny } from "@/lib/dates";
import { firstNameOf } from "@/lib/collabLinks";
import { waLink } from "@/lib/touches";
import { messageRelance, type ActionCollab, type CollabPourAction, type RelanceMotif } from "@/lib/collabAction";
import { joindreCreateur, type BriefCollab } from "@/lib/collabActionDb";
import { TONE_TEXT } from "@/lib/statusTone";
import { cn } from "@/lib/utils";

/*
 * Page Collabs (docs/PARCOURS.md, lot 4) : la carte « À faire maintenant », l'avancement, et les
 * fenêtres où l'on relit avant d'envoyer. Présentation seulement ; règles : lib/collabAction.ts.
 */

const GROS = "h-12 w-full rounded-full bg-primary px-6 text-[15px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50";
const DISCRET = "min-h-11 text-[14px] font-medium text-muted-foreground transition-colors hover:text-foreground";

export function CarteAction({ action, pret, busy, onAction, onFait }: {
  action: ActionCollab;
  /** Faux tant que les briefs et factures ne sont pas lus : le bouton attend. */
  pret: boolean;
  busy?: boolean;
  onAction: () => void;
  onFait: () => void;
}) {
  const aToi = action.chez === "toi";
  return (
    <section aria-label="À faire maintenant" className="rounded-[20px] bg-surface p-5">
      <p className="text-[13px] font-semibold text-muted-foreground">{aToi ? "À faire maintenant" : "En attente"}</p>
      <h3 className="mt-1.5 text-[24px] font-semibold leading-tight tracking-[-0.02em] text-foreground">{action.titre}</h3>
      <p className="mt-1.5 text-[14px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">{action.detail}</p>
      {action.bouton && (
        <button type="button" onClick={onAction} disabled={!pret || busy} className={cn("mt-4 md:w-auto md:min-w-[200px]", GROS, !aToi && "bg-field text-foreground")}>
          {action.bouton}
        </button>
      )}
      {action.geste !== "passer" && (
        <button type="button" onClick={onFait} disabled={busy} className={cn("mt-1.5 block w-full md:w-auto", DISCRET)}>C'est déjà fait</button>
      )}
    </section>
  );
}

/** Onze traits et le nom de l'étape ; un clic montre les onze étapes (dates, corriger une étape). */
export function EtapesCollab({ step, ouvert, onToggle, children }: { step: number; ouvert: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <section aria-label="Avancement" className="rounded-[20px] bg-surface p-4">
      <button type="button" onClick={onToggle} aria-expanded={ouvert} className="block w-full text-left">
        <span className="flex items-center justify-between gap-3">
          <span className="text-[15px] font-semibold text-foreground">{stepDef(step).label}</span>
          <span className="flex shrink-0 items-center gap-1 text-[13px] tabular-nums text-muted-foreground">
            {step} sur {STEP_COUNT} <ChevronDown className={cn("h-4 w-4 transition-transform", ouvert && "rotate-180")} />
          </span>
        </span>
        <span aria-hidden className="mt-3 flex gap-1">
          {STEPS.map((s) => <span key={s.n} className={cn("h-1 flex-1 rounded-full", s.n <= step ? "bg-foreground iphone:bg-[var(--progres)]" : "bg-border iphone:bg-[var(--progres-vide)]")} />)}
        </span>
        {!isDone(step) && <span className="mt-2.5 block text-[13px] text-muted-foreground">Ensuite : {stepDef(step + 1).short}</span>}
      </button>
      {ouvert && children}
    </section>
  );
}

/** Une ligne de la liste : la marque et le créateur ouvrent la fiche, le verbe fait l'action. */
export function LigneCollabAction({ marque, titre, texte, late, on, verbe, fort, pret, onOpen, onAction }: {
  marque: ReactNode;
  titre: string;
  texte: string;
  late: boolean;
  on: boolean;
  verbe?: string;
  /** Le seul bouton bleu de la liste. */
  fort: boolean;
  pret: boolean;
  onOpen: () => void;
  onAction: () => void;
}) {
  return (
    <div className={cn("flex min-h-16 items-center gap-2 pr-3 transition-colors", on ? "bg-field" : "hover:bg-rowhover")}>
      <button type="button" onClick={onOpen} aria-current={on ? "true" : undefined} className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left">
        {marque}
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-semibold text-foreground">{titre}</span>
          <span className={cn("mt-0.5 block truncate text-[13px]", late ? TONE_TEXT.wait : "text-muted-foreground")}>{texte}</span>
        </span>
      </button>
      {verbe && (
        <button
          type="button"
          onClick={onAction}
          disabled={!pret}
          aria-label={`${verbe} : ${titre}`}
          className={cn("h-10 shrink-0 rounded-full px-4 text-[13.5px] font-semibold transition-opacity hover:opacity-90 disabled:opacity-40", fort ? "bg-primary text-primary-foreground" : on ? "bg-surface text-foreground" : "bg-field text-foreground")}
        >
          {verbe}
        </button>
      )}
    </div>
  );
}

const montre = (s: string | null | undefined) => {
  const t = String(s ?? "").trim();
  return t && !/^[—–-]+$/.test(t) ? t : null;
};

/** « Envoyer le brief » : ce que le créateur va lire, puis un seul bouton. */
export function FenetreBrief({ collab, brief, onEnvoyer, onModifier, onClose }: {
  collab: CollabPourAction;
  brief: BriefCollab;
  onEnvoyer: () => Promise<boolean>;
  onModifier: () => void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const prenom = firstNameOf(collab.creator);
  const due = montre(brief.due);
  const resume = brief.resume as Record<string, unknown> | null | undefined;
  return (
    <Fenetre titre="Envoyer le brief" detail={`${prenom} le lit dans son espace.`} onClose={onClose}>
      <div className="max-h-[46dvh] overflow-y-auto rounded-2xl bg-field p-4 text-[14px] leading-relaxed text-foreground [overflow-wrap:anywhere]">
        <p className="font-semibold">{[collab.brand, montre(brief.deliverables)].filter(Boolean).join(" · ")}</p>
        {due && <p className="text-muted-foreground">À rendre le {fmtDayAny(due)}</p>}
        {montre(brief.objectif) && <p className="mt-2 whitespace-pre-line">{brief.objectif}</p>}
        {montre(brief.consignes) && <p className="mt-2 whitespace-pre-line">{brief.consignes}</p>}
        {RESUME_BLOCKS.map((b) => {
          const l = resume?.[b.key];
          return Array.isArray(l) && l.length > 0 ? (
            <div key={b.key} className="mt-2">
              <p className="text-muted-foreground">{b.label}</p>
              <ul>{l.map((x, i) => <li key={i}>{String(x)}</li>)}</ul>
            </div>
          ) : null;
        })}
        {!!brief.pdf && <p className="mt-2 text-muted-foreground">Un PDF est joint.</p>}
      </div>
      <button type="button" disabled={busy} onClick={() => { setBusy(true); void onEnvoyer().then((ok) => (ok ? onClose() : setBusy(false))); }} className={cn("mt-4", GROS)}>
        Envoyer à {prenom}
      </button>
      <button type="button" onClick={onModifier} className={cn("mt-1 w-full", DISCRET)}>Modifier le brief</button>
    </Fenetre>
  );
}

/** « Voir le concept » : l'idée du créateur, puis « Valider » ou lui répondre. */
export function FenetreConcept({ collab, brief, onValider, onRepondre, onClose }: {
  collab: CollabPourAction;
  brief: BriefCollab;
  onValider: () => Promise<boolean>;
  onRepondre: () => void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const prenom = firstNameOf(collab.creator);
  return (
    <Fenetre titre={`L'idée de ${prenom}`} detail={`Pour ${collab.brand}. ${prenom} est prévenu quand tu valides.`} onClose={onClose}>
      <div className="max-h-[46dvh] overflow-y-auto rounded-2xl bg-field p-4 text-[14px] leading-relaxed text-foreground [overflow-wrap:anywhere]">
        <p className="whitespace-pre-line">{brief.concept}</p>
        {brief.concept_link && (
          <a href={brief.concept_link} target="_blank" rel="noreferrer" className="mt-2 flex items-center gap-1.5 font-semibold text-primary">
            <ExternalLink className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{brief.concept_link}</span>
          </a>
        )}
      </div>
      <button type="button" disabled={busy} onClick={() => { setBusy(true); void onValider().then((ok) => (ok ? onClose() : setBusy(false))); }} className={cn("mt-4", GROS)}>Valider le concept</button>
      <button type="button" onClick={onRepondre} className={cn("mt-1 w-full", DISCRET)}>Répondre à {prenom}</button>
    </Fenetre>
  );
}

/** « Relancer » : un message à relire, ouvert dans WhatsApp, ou copié sans numéro. */
export function FenetreRelance({ collab, motif, onClose }: { collab: CollabPourAction; motif: RelanceMotif | "reponse"; onClose: () => void }) {
  const prenom = firstNameOf(collab.creator);
  const pret = (lang: "fr" | "en") => motif === "reponse"
    ? (lang === "en" ? `Hi ${prenom}, about your idea for ${collab.brand}: ` : `Hello ${prenom}, pour ton idée ${collab.brand} : `)
    : messageRelance(motif, collab, lang);
  const [texte, setTexte] = useState(() => pret("fr"));
  const [touche, setTouche] = useState(false);
  const [joindre, setJoindre] = useState<{ phone: string | null } | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void joindreCreateur(collab.creator ?? "").then((j) => {
      if (!alive) return;
      setJoindre(j);
      if (j?.lang === "en") setTexte((t) => (t === pret("fr") ? pret("en") : t));
    }, () => alive && setJoindre(null));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collab.creator]);
  const wa = waLink(joindre?.phone);
  const copier = () => navigator.clipboard.writeText(texte).then(() => { setTouche(true); toast("Message copié ✓"); }, () => toast("Copie impossible, sélectionne le texte"));
  return (
    <Fenetre
      titre={motif === "reponse" ? `Répondre à ${prenom}` : `Relancer ${prenom}`}
      detail={joindre === undefined ? "Relis le message avant de l'envoyer." : wa ? "Relis le message. WhatsApp s'ouvre avec, et c'est toi qui l'envoies." : `Aucun numéro sur la fiche de ${prenom} : copie le message et envoie-le comme tu veux.`}
      onClose={onClose}
    >
      <textarea
        value={texte}
        onChange={(e) => setTexte(e.target.value)}
        rows={5}
        aria-label="Message"
        className="w-full resize-none rounded-2xl bg-field p-4 text-[16px] leading-relaxed text-foreground outline-none md:text-[14px]"
      />
      {wa ? (
        <>
          <a href={`${wa}?text=${encodeURIComponent(texte)}`} target="_blank" rel="noreferrer" onClick={onClose} className={cn("mt-3 flex items-center justify-center", GROS)}>Ouvrir WhatsApp</a>
          <button type="button" onClick={() => void copier()} className={cn("mt-1 w-full", DISCRET)}>Copier le message</button>
        </>
      ) : (
        <button type="button" disabled={joindre === undefined} onClick={() => void copier()} className={cn("mt-3 flex items-center justify-center gap-1.5", GROS)}>
          {touche && <Check className="h-4 w-4" />} {touche ? "Copié" : "Copier le message"}
        </button>
      )}
    </Fenetre>
  );
}

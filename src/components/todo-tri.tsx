import { useEffect, useRef, useState } from "react";
import { Archive, Check, ChevronLeft, ChevronRight, X } from "@/components/icons";
import { TtpPlanning } from "@/components/icons/ttp-icons";
import { ConfirmDialog } from "@/components/ui/action-menu";
import { CreatorStack } from "@/components/ui/creator-multi-picker";
import { HelpTip } from "@/components/ui/help-tip";
import { Kbd } from "@/components/ui/kbd";
import { StatusPill } from "@/components/ui/status-pill";
import { cn } from "@/lib/utils";
import { fmtDay, toISODate } from "@/lib/dates";
import { latestPoint } from "@/lib/todoProgress";
import { visiblePourCreateur } from "@/lib/todoVisibility";
import { JOURS_REPORT, JOURS_SANS_REPONSE, estTacheRelance, gesteTri, joursDeRetard, type TriTodo } from "@/lib/todoTri";
import { TexteRepliable } from "@/components/ui/texte-repliable";

/*
 * Mode « À trier » de la To-do de l'agence (src/views/Todo.tsx) : les tâches ouvertes en
 * retard, une par une, la plus ancienne d'abord, avec trois actions en un clic (Fait,
 * Reporter, Classer) et leurs raccourcis (F, R, C, flèches, Échap). En tête, la proposition
 * de classer d'un coup les relances sans réponse (règles : src/lib/todoTri.ts).
 * La page garde l'écriture : ce composant ne touche pas à la base.
 */

type Qui = { names: string[]; short: string; full: string };

const champ = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
};

/** Titre de ligne : 45 caractères au plus. */
const clip45 = (t: string) => (t.length > 45 ? `${t.slice(0, 44).trimEnd()}…` : t);
const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

export function TodoTri<T extends TriTodo>(p: {
  /** Tâche affichée (première non passée), null si tout est trié ou passé. */
  courante: T | null;
  /** Tâches encore à trier (passées comprises). */
  restantes: number;
  /** Tâches passées pendant ce tri. */
  passees: number;
  /** Relances sans réponse à proposer au classement (jamais une tâche visible par un créateur). */
  relances: T[];
  aujourdhui: string;
  whoOf: (row: T) => Qui;
  photoOf: (name: string) => string | null;
  /** Points d'avancement de la tâche (colonne, ou ancien blob). */
  noteOf: (id: string) => string;
  /** Faux quand une fenêtre de la page est ouverte : les raccourcis se taisent. */
  clavier: boolean;
  /** Bouton « Fiche » (téléphone, tablette : la fiche n'est pas à droite). */
  fiche: boolean;
  onFait: (row: T) => Promise<unknown>;
  onReporter: (row: T) => Promise<unknown>;
  onClasser: (row: T) => Promise<unknown>;
  onClasserRelances: (rows: T[]) => Promise<unknown>;
  onFiche: (row: T) => void;
  onPasser: (row: T) => void;
  onRevenir: () => void;
  onReprendre: () => void;
  onQuitter: () => void;
}) {
  const { courante, restantes, passees, relances } = p;
  const [busy, setBusy] = useState(false);
  const [voir, setVoir] = useState(false);
  const [confirmer, setConfirmer] = useState(false);
  const rootRef = useRef<HTMLElement>(null);

  // Une action à la fois : la tâche quitte la liste une fois écrite, la suivante prend sa place.
  const busyRef = useRef(false);
  const agir = async (fn: (row: T) => Promise<unknown>) => {
    const row = courante;
    if (!row || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await fn(row);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  // Raccourcis : seulement quand le tri est à l'écran (les pages restent montées en cache).
  const ref = useRef({ p, agir, confirmer });
  useEffect(() => {
    ref.current = { p, agir, confirmer };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = ref.current;
      if (!s.p.clavier || s.confirmer || e.defaultPrevented) return;
      if (!rootRef.current?.getClientRects().length || document.visibilityState !== "visible") return;
      if (document.querySelector("[role='dialog'], [role='alertdialog'], [data-radix-popper-content-wrapper]")) return;
      const g = gesteTri({ key: e.key, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, repeat: e.repeat, dansUnChamp: champ(e.target) });
      if (!g) return;
      e.preventDefault();
      if (g === "quitter") return s.p.onQuitter();
      if (g === "revenir") return s.p.onRevenir();
      const row = s.p.courante;
      if (!row || busyRef.current) return;
      if (g === "passer") s.p.onPasser(row);
      else if (g === "fait") void s.agir(s.p.onFait);
      else if (g === "reporter") void s.agir(s.p.onReporter);
      else if (g === "classer") void s.agir(s.p.onClasser);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const n = relances.length;
  const late = courante ? joursDeRetard(courante, p.aujourdhui) : 0;
  const who = courante ? p.whoOf(courante) : null;
  const dernier = courante ? latestPoint(p.noteOf(courante.id)) : null;
  const vuParCreateur = !!courante && !!who?.names.length && visiblePourCreateur(courante);
  const actionBtn =
    "flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-full px-3 text-[14px] font-semibold transition-opacity disabled:opacity-50";

  return (
    <section ref={rootRef} aria-label="À trier" className="flex flex-col gap-3 rounded-[24px] bg-surface p-3 sm:p-4">
      <div className="flex items-center gap-2 px-1">
        <h3 className="text-[15px] font-semibold text-foreground">À trier</h3>
        <HelpTip title="À trier">
          <span>Les tâches ouvertes en retard, la plus ancienne d'abord.</span>
          <span>Fait : comme la coche. Reporter : échéance dans {JOURS_REPORT} jours. Classer : close sans suite, marquée « classée sans suite » ; le créateur la voit faite, comme avec Fait.</span>
          <span>Clavier : F, R, C, flèche droite pour passer, flèche gauche pour revenir, Échap pour sortir.</span>
        </HelpTip>
        <span className="text-[12px] font-semibold tabular-nums text-muted-foreground">
          {restantes}
          {passees > 0 && <span className="font-normal"> · {pluriel(passees, "passée")}</span>}
        </span>
        <button
          type="button"
          onClick={p.onQuitter}
          aria-label="Quitter le tri"
          title="Quitter (Échap)"
          className="ml-auto grid h-9 w-9 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Relances sans réponse : proposées au classement d'un coup, la liste se lit avant. */}
      {n > 0 && (
        <div className="flex flex-col gap-2 rounded-[20px] bg-panel px-3.5 py-3">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
            <span className="text-[13px] font-semibold text-foreground">{pluriel(n, "relance")} sans réponse</span>
            <HelpTip title="Relances sans réponse">
              <span>Relances (étiquette RELANCE, texte « Relancer… » ou « classer si pas de réponse ») en retard de plus de {JOURS_SANS_REPONSE} jours, sans point d'avancement depuis l'échéance.</span>
              <span>Classées, elles passent dans Terminées avec le repère « classée sans suite ». Une tâche visible par un créateur n'est jamais proposée : elle se trie une par une.</span>
            </HelpTip>
            <div className="ml-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setVoir((v) => !v)}
                aria-expanded={voir}
                className="h-8 rounded-full bg-surface px-3 text-[12px] font-semibold text-foreground transition-colors hover:bg-rowhover"
              >
                {voir ? "Masquer" : "Voir"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmer(true)}
                disabled={busy}
                className="h-8 rounded-full bg-primary px-3 text-[12px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {n > 1 ? `Classer les ${n}` : "Classer"}
              </button>
            </div>
          </div>
          {voir && (
            <ul className="flex flex-col gap-0.5">
              {relances.map((r) => (
                <li key={r.id} className="flex min-w-0 items-baseline gap-2 text-[12.5px]">
                  <span className="min-w-0 flex-1 truncate text-foreground" title={r.text}>{clip45(r.text)}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">{joursDeRetard(r, p.aujourdhui)} j</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {courante && who ? (
        <>
          <article className="flex flex-col gap-2.5 rounded-[20px] bg-panel p-4">
            <div className="flex items-start gap-3">
              <h4 className="min-w-0 flex-1 text-[17px] font-semibold leading-snug text-foreground [overflow-wrap:anywhere]">{courante.text}</h4>
              <StatusPill tone="wait" className="shrink-0">{late} j de retard</StatusPill>
            </div>
            {/* Trois infos au plus : qui · échéance · relance ou visible par le créateur. */}
            <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px] text-muted-foreground">
              <CreatorStack names={who.names} photoOf={p.photoOf} size="xs" />
              <span className="font-medium text-foreground/80" title={who.full}>{who.short}</span>
              <span>· échéance {fmtDay(toISODate(courante.due))}</span>
              {vuParCreateur ? <span>· visible par le créateur</span> : estTacheRelance(courante) ? <span>· relance</span> : null}
            </div>
            {courante.descr && <TexteRepliable lignes={3} className="text-[13px] leading-relaxed text-muted-foreground">{courante.descr}</TexteRepliable>}
            {dernier && (
              <p className="line-clamp-2 text-[12.5px] leading-snug text-foreground [overflow-wrap:anywhere]">
                <span className="font-semibold text-muted-foreground">Dernier point{dernier.date ? ` · ${dernier.date}` : ""} : </span>
                {dernier.text}
              </p>
            )}
          </article>

          <div className="grid grid-cols-3 gap-2">
            <button type="button" onClick={() => void agir(p.onFait)} disabled={busy} title="Fait (F)" className={cn(actionBtn, "bg-primary text-primary-foreground hover:opacity-90")}>
              <Check className="h-4 w-4 shrink-0" strokeWidth={2.5} /> Fait
              <Kbd className="ml-0.5 bg-primary-foreground/20 text-primary-foreground max-md:hidden">F</Kbd>
            </button>
            <button type="button" onClick={() => void agir(p.onReporter)} disabled={busy} title={`Échéance dans ${JOURS_REPORT} jours (R)`} className={cn(actionBtn, "bg-field text-foreground hover:bg-rowhover")}>
              <TtpPlanning className="h-4 w-4 shrink-0" /> Reporter
              <Kbd className="ml-0.5 bg-surface max-md:hidden">R</Kbd>
            </button>
            <button type="button" onClick={() => void agir(p.onClasser)} disabled={busy} title="Close sans suite (C)" className={cn(actionBtn, "bg-field text-foreground hover:bg-rowhover")}>
              <Archive className="h-4 w-4 shrink-0" /> Classer
              <Kbd className="ml-0.5 bg-surface max-md:hidden">C</Kbd>
            </button>
          </div>

          <div className="flex items-center gap-2 px-1 text-[13px]">
            {passees > 0 && (
              <button type="button" onClick={p.onRevenir} title="Revenir (flèche gauche)" className="flex h-9 items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-foreground">
                <ChevronLeft className="h-4 w-4" /> Revenir
              </button>
            )}
            {p.fiche && (
              <button type="button" onClick={() => p.onFiche(courante)} className="flex h-9 items-center font-medium text-primary hover:underline">
                Fiche
              </button>
            )}
            <button type="button" onClick={() => p.onPasser(courante)} disabled={busy} title="Passer (flèche droite)" className="ml-auto flex h-9 items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50">
              Passer <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </>
      ) : (
        <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
          <p className="text-[14px] text-muted-foreground">
            {restantes > 0 ? `Tu as passé ${restantes > 1 ? `les ${restantes} tâches restantes` : "la dernière tâche"}.` : "Plus rien à trier."}
          </p>
          <button
            type="button"
            onClick={restantes > 0 ? p.onReprendre : p.onQuitter}
            className="h-10 rounded-full bg-primary px-5 text-[13px] font-semibold text-primary-foreground transition-opacity hover:opacity-90"
          >
            {restantes > 0 ? "Reprendre" : "Retour"}
          </button>
        </div>
      )}

      {confirmer && (
        <ConfirmDialog
          title="Classer les relances"
          message={`${n > 1 ? `${n} relances sans réponse passent` : "1 relance sans réponse passe"} en faites, avec le repère « classée sans suite ». Tu les retrouves dans Terminées.`}
          confirmLabel="Classer"
          onCancel={() => setConfirmer(false)}
          onConfirm={() => {
            setConfirmer(false);
            const liste = relances;
            if (busyRef.current) return;
            busyRef.current = true;
            setBusy(true);
            void p.onClasserRelances(liste).finally(() => {
              busyRef.current = false;
              setBusy(false);
              setVoir(false);
            });
          }}
        />
      )}
    </section>
  );
}

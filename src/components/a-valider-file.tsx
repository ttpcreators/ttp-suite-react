import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Check, ChevronLeft, Copy, ExternalLink, Pencil, Send, X, Keyboard, type LucideIcon } from "@/components/icons";
import { fmtDayTime } from "@/lib/dates";
import { gesteClavier, gesteValider, lignesMail, modeModifier, noteMail, positionCourante, positionVoisine, typeAffiche, validablesEnLot, type PropositionLite } from "@/lib/aValider";

/**
 * La file « À valider » de la page Agents, faite pour aller vite : une carte compacte par
 * proposition, trois gestes (Valider, Modifier, Écarter), des raccourcis clavier (V, M, E,
 * flèches ou J / K, Espace pour cocher, Maj + V pour la sélection) et la validation d'une
 * sélection. Ce que « Valider » déclenche reste décidé par la page (aValider.ts).
 *
 * Refonte (lot 6, 22 déc. 2026, toile Design « Agents ») : sur ordinateur, la liste à gauche et
 * la proposition courante à lire à droite (en-tête À / Objet, texte, note de l'agent, gestes) ;
 * sur téléphone, une carte par envoi, « Lire » ouvre la proposition en plein écran.
 */

export type FileItem = PropositionLite & { cree_le: string };

type Props = {
  items: FileItem[];
  alfredId: string | null;
  meta: (a: FileItem) => { label: string; icon: LucideIcon; alerte: boolean };
  agentBadge: (a: FileItem) => ReactNode;
  /** Qui l'a déposée (« Claude de Gianni », « l'agent autonome de Marc ») ; null si on ne sait pas. */
  origine?: (a: FileItem) => string | null;
  copied: string | null;
  onCopier: (a: FileItem) => void;
  /** `texte` : le texte modifié par Marc ; `silencieux` : validation d'une sélection. */
  onValider: (a: FileItem, opts: { texte?: string; silencieux?: boolean }) => Promise<boolean>;
  onEcarter: (a: FileItem) => Promise<boolean>;
  /** Fin d'une validation de sélection : combien sont passées. */
  onSelectionFaite: (ok: number, total: number) => void;
  /** Proposition à viser d'office (lien « Confirmer l'envoi » d'Alfred). */
  cible?: string | null;
};

const champ = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
};

// Boutons de la refonte : 44 px sous le doigt sur téléphone, 40 px sur ordinateur, rayon 10.
const primaire = "inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-[14px] bg-primary px-4 text-[14px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50 md:h-10";
const secondaire = "inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-[14px] border border-input bg-surface px-4 text-[14px] text-foreground transition-colors hover:bg-rowhover disabled:opacity-40 md:h-10";
const discret = "inline-flex h-11 shrink-0 items-center gap-1.5 rounded-[14px] px-3 text-[14px] text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground disabled:opacity-40 md:h-10";
const iconBtn = "grid size-11 shrink-0 place-items-center rounded-[14px] border border-input bg-surface text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground md:size-10";
// Case à cocher dans un <label> de 44 px sur téléphone (la case garde son dessin de 16 px).
const caseLabel = "grid size-11 shrink-0 cursor-pointer place-items-center md:size-auto";

/** Couleur du texte de l'étiquette de type (fond gris neutre des statuts, jamais de pastel). */
const TON_TYPE: Record<string, string> = {
  brouillon_mail: "text-stage-brief",
  instagram: "text-stage-contenu",
  whatsapp: "text-stage-contrat",
  linkedin: "text-stage-brief",
  avancer_collab: "text-stage-contrat",
  alerte: "text-late",
};

/** « À : Chloé, Kora » → ["À", "Chloé, Kora"] (les lignes d'en-tête d'un mail, aValider.ts). */
const champMail = (l: string): [string, string] => {
  const k = l.indexOf(" : ");
  return k < 0 ? ["", l] : [l.slice(0, k), l.slice(k + 3)];
};
const NOTE = "Note de l'agent : ";

export function AValiderFile({ items, alfredId, meta, agentBadge, origine, copied, onCopier, onValider, onEcarter, onSelectionFaite, cible = null }: Props) {
  // Proposition courante retenue par son id : une nouvelle arrivée en tête ne change pas la cible.
  const [courantId, setCourantId] = useState<string | null>(null);
  const dernierePos = useRef(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const [coches, setCoches] = useState<Set<string>>(() => new Set());
  const [edition, setEdition] = useState<{ id: string; texte: string } | null>(null);
  const [occupe, setOccupe] = useState<Set<string>>(() => new Set());
  const [lot, setLot] = useState(false);
  const cartes = useRef(new Map<string, HTMLDivElement>());
  // Téléphone : la proposition courante ouverte en plein écran (« Lire »). Sans effet sur ordinateur,
  // où elle est toujours affichée à droite de la liste.
  const [ouvert, setOuvert] = useState(false);
  const detailRef = useRef<HTMLElement>(null);

  const n = items.length;
  const i = positionCourante(items.map((a) => a.id), courantId, dernierePos.current);
  dernierePos.current = i;
  const courante = items[i] ?? null;
  const viser = (k: number) => setCourantId(items[k]?.id ?? null);
  // Cochées encore dans la file (une proposition traitée ailleurs sort de la sélection).
  const selection = items.filter((a) => coches.has(a.id));
  // « Valider (n) » : jamais les messages à copier (ils restent dans la file, un par un).
  const enLot = validablesEnLot(selection, alfredId);

  // Le lien d'Alfred vise une proposition : elle devient la courante, au milieu de l'écran.
  const cibleTrouvee = !!cible && items.some((a) => a.id === cible);
  useEffect(() => {
    if (!cible || !cibleTrouvee) return;
    setCourantId(cible);
    requestAnimationFrame(() => cartes.current.get(cible)?.scrollIntoView?.({ block: "center", behavior: "smooth" }));
  }, [cible, cibleTrouvee]);

  // La courante a quitté la file (validée, écartée) : la cible devient celle qui a pris sa place.
  useEffect(() => {
    if (courante && courante.id !== courantId) setCourantId(courante.id);
  }, [courante, courantId]);

  useEffect(() => {
    if (!courante) return;
    cartes.current.get(courante.id)?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [courante?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const marquer = (id: string, on: boolean) => setOccupe((s) => {
    const x = new Set(s);
    if (on) x.add(id); else x.delete(id);
    return x;
  });

  const valider = async (a: FileItem, texte?: string) => {
    if (occupe.has(a.id)) return;
    marquer(a.id, true);
    const ok = await onValider(a, { texte });
    marquer(a.id, false);
    if (ok) {
      setEdition(null);
      setOuvert(false);
      setCoches((s) => { const x = new Set(s); x.delete(a.id); return x; });
    }
  };
  const ecarter = async (a: FileItem) => {
    if (occupe.has(a.id)) return;
    marquer(a.id, true);
    const ok = await onEcarter(a);
    marquer(a.id, false);
    if (ok) {
      if (edition?.id === a.id) setEdition(null);
      setOuvert(false);
      setCoches((s) => { const x = new Set(s); x.delete(a.id); return x; });
    }
  };
  const modifier = (a: FileItem) => {
    const mode = modeModifier(a);
    if (mode === "texte") setEdition({ id: a.id, texte: a.contenu ?? "" });
    else if (mode === "lien" && a.lien_spark) window.open(a.lien_spark, "_blank", "noopener,noreferrer");
  };
  const lire = (a: FileItem) => {
    setCourantId(a.id);
    setOuvert(true);
    requestAnimationFrame(() => detailRef.current?.scrollIntoView?.({ block: "start", behavior: "smooth" }));
  };
  const cocher = (a: FileItem) => setCoches((s) => {
    const x = new Set(s);
    if (x.has(a.id)) x.delete(a.id); else x.add(a.id);
    return x;
  });
  const validerSelection = async () => {
    // Pendant une modification, le texte d'origine partirait : on attend.
    if (lot || edition || !enLot.length) return;
    setLot(true);
    let ok = 0;
    const faites: string[] = [];
    // Une à une, dans l'ordre de la file : chacune garde son propre circuit.
    for (const a of enLot) {
      marquer(a.id, true);
      if (await onValider(a, { silencieux: true })) { ok++; faites.push(a.id); }
      marquer(a.id, false);
    }
    setLot(false);
    setCoches((s) => { const x = new Set(s); for (const id of faites) x.delete(id); return x; });
    onSelectionFaite(ok, enLot.length);
  };

  // Raccourcis : la file n'est montée que sur l'onglet « À valider ».
  const ref = useRef({ courante, i, n, edition, valider, ecarter, modifier, cocher, validerSelection, viser });
  ref.current = { courante, i, n, edition, valider, ecarter, modifier, cocher, validerSelection, viser };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = ref.current;
      // Les pages restent montées (cache d'App.tsx) : seulement quand la file est à l'écran.
      if (!rootRef.current?.getClientRects().length) return;
      if (e.repeat || s.edition || e.defaultPrevented) return;
      if (document.querySelector("[role='dialog'], [role='alertdialog']")) return;
      const g = gesteClavier({ key: e.key, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, dansUnChamp: champ(e.target) });
      if (!g) return;
      if (g === "suivante" || g === "precedente") {
        e.preventDefault();
        s.viser(positionVoisine(s.i, s.n, g === "suivante" ? 1 : -1));
        return;
      }
      if (g === "valider_selection") { e.preventDefault(); void s.validerSelection(); return; }
      const a = s.courante;
      if (!a) return;
      e.preventDefault();
      if (g === "valider") void s.valider(a);
      else if (g === "ecarter") void s.ecarter(a);
      else if (g === "modifier") s.modifier(a);
      else if (g === "cocher") s.cocher(a);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const toutCoche = n > 0 && selection.length === n;

  /** Ce que fait « Valider » pour cette proposition (infobulle). */
  const titreValiderDe = (a: FileItem) => {
    const geste = gesteValider(a, alfredId);
    // Proposé par Alfred, ou par une autre connexion « agent autonome » (le texte le dit).
    const parAlfred = !!alfredId && a.agent_id === alfredId;
    return geste === "alfred_envoie" ? (parAlfred ? "Alfred l'envoie dans la minute (V)" : "L'agent l'envoie à son prochain passage (V)")
      : geste === "alfred_fait" ? (parAlfred ? "Alfred fait exactement cette action (V)" : "L'agent fait exactement cette action (V)")
      : geste === "avancer_collab" ? "La collab avance à cette étape (V)"
      : geste === "copier_envoye" ? "Copie le message et le marque envoyé (V)"
      : "Marque comme fait (V)";
  };
  /** Libellé du bouton principal : « Valider et envoyer » quand l'agent envoie lui même. */
  const libelleValider = (a: FileItem) => (gesteValider(a, alfredId) === "alfred_envoie" ? "Valider et envoyer" : "Valider");
  const etiquette = (a: FileItem) => {
    const m = meta(a);
    const MIcon = m.icon;
    return (
      <span className={cn("inline-flex h-[22px] shrink-0 items-center gap-1 rounded-[6px] bg-field px-2 text-[12px]", m.alerte ? "text-late" : (TON_TYPE[typeAffiche(a)] ?? "text-foreground/70"))}>
        <MIcon className="h-3 w-3" aria-hidden /> {m.label}
      </span>
    );
  };

  const a = courante;
  const ed = a && edition?.id === a.id ? edition : null;
  const busyCourante = !!a && occupe.has(a.id);
  const modeCourante = a ? modeModifier(a) : null;
  const gesteCourante = a ? gesteValider(a, alfredId) : null;
  const lignesCourante = a ? lignesMail(a) : [];
  const noteCourante = a ? noteMail(a) : "";
  // La note de l'agent (mail préparé) ou, pour une autre proposition, son contexte.
  const aside = !a ? null
    : noteCourante ? { titre: "Note de l'agent", texte: noteCourante.replace(NOTE, "") }
    : a.contexte && !lignesCourante.length ? { titre: "Contexte", texte: a.contexte }
    : null;

  return (
    <div ref={rootRef} className="flex flex-col gap-3">
      <div className={cn("flex min-h-10 flex-wrap items-center gap-2 text-[13px] text-muted-foreground", ouvert && "max-md:hidden")}>
        <label className="-ml-3 flex min-h-11 cursor-pointer items-center md:ml-0 md:min-h-0">
          <span className={caseLabel}>
            <input type="checkbox" aria-label="Tout cocher" checked={toutCoche}
              onChange={() => setCoches(toutCoche ? new Set() : new Set(items.map((x) => x.id)))}
              className="size-4 accent-[var(--primary)]" />
          </span>
          <span className="md:ml-2">{selection.length ? `${selection.length} cochée${selection.length > 1 ? "s" : ""}` : "Tout cocher"}</span>
        </label>
        <span className="ml-auto hidden items-center gap-1.5 text-[12px] text-muted-foreground md:flex"
          title="V valide, M modifie, E écarte, flèches ou J / K pour passer de l'une à l'autre, Espace coche, Maj + V valide la sélection">
          <Keyboard className="h-3.5 w-3.5" aria-hidden /> V · M · E · ↑ ↓
        </span>
        {selection.length > 0 && (
          <button type="button" onClick={() => void validerSelection()} disabled={lot || !!edition || !enLot.length}
            title={enLot.length < selection.length ? "Les messages à copier (WhatsApp, DM, LinkedIn) se valident un par un" : "Maj + V"}
            className={cn(primaire, "max-md:ml-auto")}>
            <Check className="h-4 w-4" aria-hidden /> Valider ({enLot.length})
          </button>
        )}
      </div>

      <div className="flex flex-col gap-4 md:grid md:grid-cols-[minmax(0,360px)_minmax(0,1fr)] md:items-start xl:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
        {/* La liste : une carte par envoi sur téléphone, des lignes dans une carte sur ordinateur. */}
        <div className={cn("flex min-w-0 flex-col gap-2.5 md:gap-0 md:overflow-hidden md:rounded-[20px] md:border md:border-border md:bg-surface md:shadow-card", ouvert && "max-md:hidden")}>
          {items.map((x, k) => {
            const actif = k === i;
            const busy = occupe.has(x.id);
            const qui = origine?.(x) ?? null;
            const note = noteMail(x);
            const pourquoi = note ? note.replace(NOTE, "") : !lignesMail(x).length ? x.contexte : null;
            const titre = x.cible || meta(x).label;
            return (
              <div key={x.id} ref={(el) => { if (el) cartes.current.set(x.id, el); else cartes.current.delete(x.id); }}
                onClick={() => setCourantId(x.id)}
                className={cn(
                  "flex min-w-0 gap-1 transition-colors",
                  "max-md:rounded-[20px] max-md:border max-md:border-border max-md:bg-surface max-md:p-4 max-md:shadow-card",
                  "md:cursor-pointer md:gap-2 md:border-b md:border-l-[3px] md:border-b-border md:py-3.5 md:pl-3 md:pr-4 md:last:border-b-0",
                  actif ? "md:border-l-primary md:bg-background" : "md:border-l-transparent md:hover:bg-rowhover",
                  busy && "opacity-60",
                )}>
                <label className={cn(caseLabel, "-my-2.5 -ml-3 md:m-0 md:mt-[3px] md:self-start")} onClick={(e) => e.stopPropagation()}>
                  <input type="checkbox" aria-label="Cocher" checked={coches.has(x.id)} onChange={() => cocher(x)}
                    className="size-4 shrink-0 accent-[var(--primary)]" />
                </label>
                <div className="flex min-w-0 flex-1 flex-col gap-1.5 max-md:-ml-1 max-md:gap-2">
                  <span className="flex min-w-0 items-center gap-2 text-[12px] text-muted-foreground max-md:min-h-6">
                    {etiquette(x)}
                    <span className="hidden min-w-0 sm:inline-flex">{agentBadge(x)}</span>
                    <span className="ml-auto shrink-0 tabular-nums">{fmtDayTime(x.cree_le)}</span>
                  </span>
                  <button type="button" onClick={(e) => { e.stopPropagation(); lire(x); }} aria-current={actif || undefined}
                    className="min-w-0 truncate text-left text-[15px] font-medium leading-snug text-foreground max-md:text-[17px] max-md:whitespace-normal">
                    {titre}
                  </button>
                  {qui && <span className="truncate text-[13px] text-muted-foreground">Proposé par {qui}</span>}
                  {/* Téléphone : un extrait du texte et la raison, puis « Lire » et « Valider ». */}
                  {x.contenu && (
                    <span className="line-clamp-3 whitespace-pre-line rounded-[14px] bg-background px-3 py-2.5 text-[15px] leading-[1.45] text-foreground/80 md:hidden">{x.contenu}</span>
                  )}
                  {pourquoi && <span className={cn("text-[13px] leading-snug text-muted-foreground", actif ? "md:line-clamp-2" : "line-clamp-2 md:line-clamp-1")}>{pourquoi}</span>}
                  <span className="mt-1 flex gap-2 md:hidden">
                    <button type="button" onClick={(e) => { e.stopPropagation(); lire(x); }} className={cn(secondaire, "flex-1")}>Lire</button>
                    <button type="button" onClick={(e) => { e.stopPropagation(); void valider(x); }} disabled={busy} title={titreValiderDe(x)} className={cn(primaire, "flex-1")}>
                      {libelleValider(x)}
                    </button>
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* La proposition courante, à lire avant de valider. */}
        {a && (
          <section ref={detailRef} aria-label="Proposition à lire"
            className={cn("flex min-w-0 scroll-mt-4 flex-col overflow-hidden rounded-[20px] border border-border bg-surface shadow-card md:sticky md:top-4", !ouvert && "max-md:hidden", busyCourante && "opacity-60")}>
            <button type="button" onClick={() => { setOuvert(false); setEdition(null); }}
              className="flex h-11 items-center gap-1 self-start px-3 text-[14px] text-muted-foreground md:hidden">
              <ChevronLeft className="h-5 w-5" aria-hidden /> Retour à la file
            </button>
            <div className="flex flex-col gap-2 border-b border-border px-4 pb-4 pt-1 md:px-6 md:pb-4 md:pt-5">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
                {etiquette(a)}
                <span>préparé le {fmtDayTime(a.cree_le)}</span>
                {n > 1 && <span className="tabular-nums">· {i + 1} sur {n}</span>}
              </span>
              <h3 className="text-[22px] font-normal leading-tight tracking-mid text-foreground [overflow-wrap:anywhere] md:text-[24px]">{a.cible || meta(a).label}</h3>
              {(origine?.(a) || agentBadge(a)) && (
                <span className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
                  {agentBadge(a)}
                  {origine?.(a) && <span>Proposé par {origine(a)}</span>}
                </span>
              )}
            </div>
            {(lignesCourante.length > 0 || a.lien_spark) && (
              <dl className="flex flex-col">
                {lignesCourante.map((l) => {
                  const [k, v] = champMail(l);
                  return (
                    <div key={l} className="flex gap-4 border-b border-border px-4 py-2.5 text-[14px] md:px-6">
                      <dt className="w-[68px] shrink-0 text-muted-foreground">{k}</dt>
                      <dd className="min-w-0 flex-1 break-words text-foreground">{v}</dd>
                    </div>
                  );
                })}
                {a.lien_spark && (
                  <div className="flex gap-4 border-b border-border px-4 py-2.5 text-[14px] md:px-6">
                    <dt className="w-[68px] shrink-0 text-muted-foreground">Lien</dt>
                    <dd className="min-w-0 flex-1 truncate text-muted-foreground" title={a.lien_spark}>{a.lien_spark}</dd>
                  </div>
                )}
              </dl>
            )}
            {(ed || a.contenu || aside) && (
              <div className="flex flex-col gap-5 px-4 py-5 md:px-6 lg:flex-row lg:gap-6">
                {ed ? (
                  <textarea autoFocus value={ed.texte} rows={Math.min(16, Math.max(6, ed.texte.split("\n").length + 1))}
                    aria-label="Texte du message"
                    onChange={(e) => setEdition({ id: a.id, texte: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") { e.preventDefault(); setEdition(null); }
                      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void valider(a, ed.texte); }
                    }}
                    className="min-w-0 flex-1 resize-y rounded-[14px] border border-input bg-field px-3.5 py-3 text-[15px] leading-[1.6] text-foreground outline-none focus:border-foreground" />
                ) : a.contenu ? (
                  <div className="min-w-0 max-w-[560px] flex-1 whitespace-pre-wrap break-words text-[15px] leading-[1.6] text-foreground max-md:text-[16px]">{a.contenu}</div>
                ) : null}
                {aside && (
                  <aside className={cn("flex flex-col gap-2 self-start rounded-[16px] bg-background p-4", (ed || a.contenu) ? "w-full lg:w-[260px] lg:shrink-0" : "w-full")}>
                    <span className="text-[14px] font-medium text-foreground">{aside.titre}</span>
                    <p className="whitespace-pre-wrap break-words text-[13px] leading-[1.45] text-foreground/80">{aside.texte}</p>
                  </aside>
                )}
              </div>
            )}
            <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-border px-4 py-4 md:px-6">
              {ed ? (
                <button type="button" onClick={() => setEdition(null)} className={discret} title="Échap">
                  Annuler
                </button>
              ) : (
                <>
                  <button type="button" onClick={() => void ecarter(a)} disabled={busyCourante} className={discret} title="Écarter (E)">
                    <X className="h-4 w-4" aria-hidden /> Écarter
                  </button>
                  {a.contenu && (
                    <button type="button" title="Copier le message" aria-label="Copier le message" onClick={() => onCopier(a)} className={iconBtn}>
                      {copied === a.id ? <Check className="h-4 w-4 text-ok" /> : <Copy className="h-4 w-4" />}
                    </button>
                  )}
                  {a.lien_spark && (
                    <a href={a.lien_spark} target="_blank" rel="noreferrer" title="Ouvrir le lien" aria-label="Ouvrir le lien" className={iconBtn}>
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  )}
                </>
              )}
              <span className="flex-1" />
              <span className="flex flex-wrap items-center gap-2 max-md:w-full">
                {!ed && (
                  <button type="button" onClick={() => modifier(a)} disabled={!modeCourante || busyCourante} className={cn(secondaire, "max-md:flex-1")}
                    title={modeCourante === "texte" ? "Modifier le texte, puis valider (M)" : modeCourante === "lien" ? (gesteCourante === "avancer_collab" ? "Ouvrir la collab (M)" : "Ouvrir le brouillon pour le modifier, puis Valider ici (M)") : "Rien à modifier"}>
                    <Pencil className="h-4 w-4" aria-hidden /> Modifier
                  </button>
                )}
                <button type="button" onClick={() => void valider(a, ed?.texte)} disabled={busyCourante || (!!ed && !ed.texte.trim())}
                  title={ed ? "Valider le texte modifié (Cmd + Entrée)" : titreValiderDe(a)}
                  className={cn(primaire, "max-md:flex-[2]")}>
                  {gesteCourante === "alfred_envoie" ? <Send className="h-4 w-4" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />} {libelleValider(a)}
                </button>
              </span>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

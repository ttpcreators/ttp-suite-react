import { EmptyState } from "@/components/ui/empty-state";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft, Check, ExternalLink, LogOut, Moon, PanelLeftOpen, Plus, Sun,
  Users,
} from "@/components/icons";
import {
  TtpBrief, TtpCollabs, TtpHome, TtpIdea, TtpMore, TtpPerson, TtpPlanning, TtpSend, TtpStats, TtpTodo,
} from "@/components/icons/ttp-icons";
import { SidebarBrand, SidebarLogo, SidebarNav, SidebarUser, sbRailCls, sbRailShellCls, type SbGroup } from "@/components/ui/dashboard-sidebar";
import { IosBackButton, IosGroup, IosNavBar, IosRow, IosTabBar } from "@/components/mobile/ios-shell";
import { useIosPhone } from "@/components/mobile/ios-sheet";
import { PageFrame } from "@/components/ui/page-header";
import { PastilleMiseAJour } from "@/components/pastille-maj";
import { MesTaches, sousTitre, type TacheCarte } from "@/components/mes-taches";
import { StatusPill } from "@/components/ui/status-pill";
import { CreatorAvatar } from "@/components/ui/creator-avatar";
import { toast } from "@/components/ui/toast";
import { PasswordSettings } from "@/components/password-form";
import { Loader } from "@/components/ui/loader";
import { cn, titleCase } from "@/lib/utils";
import { EMPTY, fmtDay } from "@/lib/dates";
import { TexteRepliable } from "@/components/ui/texte-repliable";
import {
  FL_AIDES, FL_BARRE, FL_PAGES, etapeCollab, etatBrouillon, flLabel, nombreCourt, rdvAVenir, resumeCreateur,
  tacheEnRetard, tachesOuvertes, toneCollab, collabOuverte, type FlPage, type FlTache,
} from "@/lib/freelance";
import {
  ajouterIdee, ajouterTache, cocherTache, direBonjour, prendreTache, lireEspaceFreelance, monNom, proposerBrouillon, type FlDonnees, type LectureFl,
} from "@/lib/freelanceDb";

/**
 * Espace FREELANCE (20 déc. 2026) : un talent manager externe suit les créateurs que
 * l'agence lui confie (Réglages › Freelances). Vue agence réduite (ses créateurs, leurs
 * collabs, briefs, planning, idées, tâches, contenus) et une fiche par créateur. Aucun
 * montant, rien qui parte sans un fondateur : ses messages et mails sont des brouillons.
 * Toutes les données viennent des fonctions SQL fl_* (lib/freelanceDb.ts) ; la base lui
 * refuse toute lecture directe. Même menu et mêmes briques que les autres espaces.
 */

/** Barre du bas du téléphone : les mêmes rubriques, les mêmes icônes. */
const ICONES_BARRE: Partial<Record<FlPage, typeof TtpHome>> = { accueil: TtpHome, createurs: TtpPerson, collabs: TtpCollabs, todo: TtpTodo };
const ICONES: Record<FlPage, typeof TtpHome> = {
  accueil: TtpHome, createurs: TtpPerson, collabs: TtpCollabs, briefs: TtpBrief, planning: TtpPlanning,
  idees: TtpIdea, todo: TtpTodo, contenus: TtpStats, brouillons: TtpSend,
};
const GROUPES: { id: string; label: string; pages: FlPage[] }[] = [
  { id: "fl-suivi", label: "Suivi", pages: ["accueil", "createurs"] },
  { id: "fl-travail", label: "Travail", pages: ["collabs", "briefs", "planning", "idees", "todo", "contenus"] },
  { id: "fl-echanges", label: "Échanges", pages: ["brouillons"] },
];
const PAGE_KEY = "ttp:ui:freelance:page";

/** Carte de liste, la même partout dans l'espace. */
function Ligne({ children, onClick, className }: { children: ReactNode; onClick?: () => void; className?: string }) {
  const cls = cn("flex w-full items-center gap-3 rounded-[20px] bg-surface px-4 py-3 text-left", onClick && "transition-colors hover:bg-rowhover", className);
  return onClick ? <button type="button" onClick={onClick} className={cls}>{children}</button> : <div className={cls}>{children}</div>;
}
function Titre({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-[14px] font-medium text-foreground max-sm:line-clamp-2 max-sm:whitespace-normal max-sm:leading-snug">{children}</span>
      {sub ? <span className="mt-0.5 block truncate text-[12px] text-muted-foreground">{sub}</span> : null}
    </span>
  );
}
function Vide() {
  return <EmptyState title="Aucun" className="py-6" />;
}
function Section({ titre, children, droite }: { titre: string; children: ReactNode; droite?: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3 px-1">
        <h2 className="text-[13px] font-semibold text-muted-foreground">{titre}</h2>
        {droite}
      </div>
      {children}
    </section>
  );
}
const meta = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).slice(0, 3).join(" · ");
const nomCourt = (n: string | null | undefined) => (n ? titleCase(n) : "");
/** Qui s'en charge, vu par la freelance (rien avant le SQL du 20/12). */
const quiTache = (t: FlTache): string | null =>
  t.libre ? "Libre" : t.a_moi ? (t.donnee_par && !t.donnee_par_moi ? `Toi, de ${t.donnee_par}` : "Toi") : t.responsable ?? null;

/** Choix du créateur en tête des listes : « Tous » ou un des siens. */
function FiltreCreateurs({ noms, valeur, onChange }: { noms: string[]; valeur: string | null; onChange: (v: string | null) => void }) {
  if (noms.length < 2) return null;
  const pill = (on: boolean) => cn("h-8 shrink-0 rounded-full px-3 text-[13px] font-medium transition-colors", on ? "bg-primary text-primary-foreground" : "bg-surface text-foreground/80 hover:bg-rowhover");
  return (
    <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <button type="button" className={pill(valeur === null)} onClick={() => onChange(null)}>Tous</button>
      {noms.map((n) => <button key={n} type="button" className={pill(valeur === n)} onClick={() => onChange(n)}>{nomCourt(n)}</button>)}
    </div>
  );
}

/** Petit formulaire « ajouter » (idée ou tâche) : créateur, texte, date pour une tâche. */
function Ajout({ noms, defaut, avecDate, placeholder, onAjout }: {
  noms: string[]; defaut: string | null; avecDate?: boolean; placeholder: string;
  onAjout: (creator: string, texte: string, date: string | null) => Promise<string | null>;
}) {
  const [creator, setCreator] = useState(defaut ?? noms[0] ?? "");
  const [texte, setTexte] = useState("");
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (defaut) setCreator(defaut); }, [defaut]);
  const envoyer = async () => {
    if (!texte.trim() || !creator || busy) return;
    setBusy(true);
    const err = await onAjout(creator, texte.trim(), date || null);
    setBusy(false);
    if (err) return toast(err);
    setTexte("");
    setDate("");
  };
  const champ = "h-10 max-sm:h-11 rounded-[16px] bg-field px-3 text-[14px] text-foreground outline-none placeholder:text-faint focus:ring-2 focus:ring-primary/30";
  return (
    <form className="flex flex-wrap items-center gap-2 rounded-[20px] bg-surface p-2" onSubmit={(e) => { e.preventDefault(); void envoyer(); }}>
      {!defaut && noms.length > 1 && (
        <select aria-label="Créateur" value={creator} onChange={(e) => setCreator(e.target.value)} className={cn(champ, "w-full sm:w-44")}>
          {noms.map((n) => <option key={n} value={n}>{nomCourt(n)}</option>)}
        </select>
      )}
      <input aria-label={placeholder} value={texte} onChange={(e) => setTexte(e.target.value)} placeholder={placeholder} maxLength={300} className={cn(champ, "min-w-0 flex-1", avecDate && "max-sm:basis-full")} />
      {avecDate && <input aria-label="Échéance" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={cn(champ, "w-40 max-sm:min-w-0 max-sm:flex-1")} />}
      <button type="submit" disabled={!texte.trim() || busy} className="flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40 max-sm:h-11 max-sm:text-[15px]">
        <Plus className="h-4 w-4" /> Ajouter
      </button>
    </form>
  );
}

// ── Listes (réutilisées dans les pages et dans la fiche d'un créateur) ──────────

function ListeCollabs({ d, filtre, voirTout }: { d: FlDonnees; filtre: string | null; voirTout?: boolean }) {
  const l = d.collabs.filter((c) => (!filtre || c.creator === filtre) && (voirTout || collabOuverte(c)));
  if (!l.length) return <Vide />;
  return (
    <div className="flex flex-col gap-1.5">
      {l.map((c) => {
        const e = etapeCollab(c.step);
        return (
          <Ligne key={c.id}>
            <Titre sub={meta(!filtre && nomCourt(c.creator), c.title, c.updated_at && `maj ${fmtDay(c.updated_at)}`)}>{c.brand}</Titre>
            <StatusPill tone={toneCollab(c)} size="xs">{e.label}</StatusPill>
            <span className="hidden w-10 shrink-0 text-right text-[12px] tabular-nums text-faint sm:block">{e.rang}</span>
          </Ligne>
        );
      })}
    </div>
  );
}

function ListeBriefs({ d, filtre }: { d: FlDonnees; filtre: string | null }) {
  const [ouvert, setOuvert] = useState<string | null>(null);
  const l = d.briefs.filter((b) => !filtre || b.creator === filtre);
  if (!l.length) return <Vide />;
  return (
    <div className="flex flex-col gap-1.5">
      {l.map((b) => (
        <div key={b.id} className="rounded-[20px] bg-surface">
          <Ligne onClick={() => setOuvert(ouvert === b.id ? null : b.id)} className="bg-transparent">
            <Titre sub={meta(!filtre && nomCourt(b.creator), b.deliverables, b.due && `pour le ${fmtDay(b.due)}`)}>{b.brand || "Brief"}</Titre>
            <StatusPill tone={b.validated ? "ok" : "progress"} size="xs">{b.validated ? "Validé" : "En cours"}</StatusPill>
          </Ligne>
          {ouvert === b.id && (
            <div className="space-y-2 border-t border-border px-4 py-3 text-[13px] leading-relaxed text-foreground/85">
              {b.objectif && <p><span className="text-muted-foreground">Objectif · </span>{b.objectif}</p>}
              {b.consignes && <TexteRepliable lignes={6}><span className="text-muted-foreground">Consignes · </span>{b.consignes}</TexteRepliable>}
              {b.concept && <TexteRepliable lignes={6}><span className="text-muted-foreground">Concept · </span>{b.concept}</TexteRepliable>}
              {!b.objectif && !b.consignes && !b.concept && <p className="text-muted-foreground">{EMPTY}</p>}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function ListePlanning({ d, filtre }: { d: FlDonnees; filtre: string | null }) {
  const l = rdvAVenir(d.rdv.filter((r) => !filtre || (r.who ?? "").split(", ").includes(filtre)), 60);
  if (!l.length) return <Vide />;
  return (
    <div className="flex flex-col gap-1.5">
      {l.map((r) => (
        <Ligne key={r.id}>
          <span className="w-14 shrink-0 text-[12px] font-medium tabular-nums text-muted-foreground">{fmtDay(r.date)}</span>
          <Titre sub={meta(r.time, !filtre && r.who && r.who.split(", ").map(nomCourt).join(", "))}>{r.title}</Titre>
        </Ligne>
      ))}
    </div>
  );
}

function ListeIdees({ d, filtre }: { d: FlDonnees; filtre: string | null }) {
  const l = d.idees.filter((i) => !filtre || i.creator === filtre);
  if (!l.length) return <Vide />;
  return (
    <div className="flex flex-col gap-1.5">
      {l.map((i) => (
        <Ligne key={i.id}>
          <Titre sub={meta(!filtre && nomCourt(i.creator), i.status, i.echeance && `pour le ${fmtDay(i.echeance)}`)}>{i.text}</Titre>
        </Ligne>
      ))}
    </div>
  );
}

function ListeTaches({ d, filtre, onCocher, onPrendre }: { d: FlDonnees; filtre: string | null; onCocher: (t: FlTache) => void; onPrendre?: (t: FlTache) => void }) {
  const ouvertes = tachesOuvertes(d.taches.filter((t) => !filtre || t.creator === filtre));
  if (!ouvertes.length) return <Vide />;
  return (
    <div className="flex flex-col gap-1.5">
      {ouvertes.map((t) => (
        <Ligne key={t.id}>
          <button type="button" aria-label={`Cocher : ${t.text}`} onClick={() => onCocher(t)}
            className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-foreground/25 transition-colors hover:border-foreground/60 hover:bg-rowhover max-sm:relative max-sm:before:absolute max-sm:before:-inset-2.5">
            <Check className="h-3.5 w-3.5 opacity-0 hover:opacity-60" />
          </button>
          <Titre sub={meta(!filtre && nomCourt(t.creator), quiTache(t), t.due && fmtDay(t.due))}>{t.text}</Titre>
          {t.libre && onPrendre && (
            <button type="button" onClick={() => onPrendre(t)}
              className="inline-flex h-7 shrink-0 items-center rounded-full bg-field px-3 text-[12px] font-semibold text-foreground transition-colors hover:bg-rowhover max-sm:h-11">
              Je m'en charge
            </button>
          )}
          {tacheEnRetard(t) ? <StatusPill tone="wait" size="xs">En retard</StatusPill> : t.priority === "haute" ? <span className="h-2 w-2 shrink-0 rounded-full bg-priority" aria-label="Priorité haute" /> : null}
        </Ligne>
      ))}
    </div>
  );
}

function ListeContenus({ d, filtre }: { d: FlDonnees; filtre: string | null }) {
  const l = d.contenus.filter((c) => !filtre || c.creator === filtre);
  if (!l.length) return <Vide />;
  const marque = (collabId: string) => d.collabs.find((c) => c.id === collabId)?.brand ?? "Contenu";
  return (
    <div className="flex flex-col gap-1.5">
      {l.map((c) => (
        <Ligne key={c.id}>
          <Titre sub={meta(!filtre && nomCourt(c.creator), c.platform, c.stats_at && `stats du ${fmtDay(c.stats_at)}`)}>{marque(c.collab_id)}</Titre>
          <span className="shrink-0 text-right text-[12px] tabular-nums text-muted-foreground">{nombreCourt(c.views)} vues</span>
          <a href={c.url} target="_blank" rel="noreferrer" aria-label="Ouvrir le contenu" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-foreground/60 hover:bg-rowhover hover:text-foreground">
            <ExternalLink className="h-4 w-4" />
          </a>
        </Ligne>
      ))}
    </div>
  );
}

/** Écrire un message (créateur) ou un mail (marque) : il part seulement après validation. */
function Ecrire({ d, defaut, onFait }: { d: FlDonnees; defaut: string | null; onFait: () => void }) {
  const noms = d.createurs.map((c) => c.name);
  const [creator, setCreator] = useState(defaut ?? noms[0] ?? "");
  const [pour, setPour] = useState<"createur" | "marque">("createur");
  const [collab, setCollab] = useState("");
  const [dest, setDest] = useState("");
  const [objet, setObjet] = useState("");
  const [corps, setCorps] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (defaut) setCreator(defaut); }, [defaut]);
  const collabs = d.collabs.filter((c) => c.creator === creator);
  const marqueChoisie = collabs.find((c) => c.id === collab)?.brand ?? null;
  // Destinataires : les contacts des marques des collabs de CE créateur (ou de la collab choisie).
  const cle = (b: string) => b.trim().toLowerCase();
  const marquesDuCreateur = new Set(collabs.map((c) => cle(c.brand)));
  const contacts = d.marques.filter((m) => m.email && (marqueChoisie ? cle(m.brand) === cle(marqueChoisie) : marquesDuCreateur.has(cle(m.brand))));
  const champ = "h-10 w-full rounded-[16px] bg-field px-3 text-[14px] text-foreground outline-none placeholder:text-faint focus:ring-2 focus:ring-primary/30";
  const envoyer = async () => {
    if (!corps.trim() || busy) return;
    setBusy(true);
    const err = await proposerBrouillon({ creator, pour, corps, objet, destinataire: pour === "marque" ? dest : undefined, collab: collab || null });
    setBusy(false);
    if (err) return toast(err);
    toast("Brouillon envoyé pour validation ✓");
    setCorps(""); setObjet(""); setDest("");
    onFait();
  };
  const seg = (on: boolean) => cn("h-8 flex-1 rounded-full text-[13px] font-medium transition-colors", on ? "bg-segment text-foreground shadow-[0_1px_3px_rgba(0,0,0,0.08)]" : "text-muted-foreground");
  return (
    <form className="flex flex-col gap-2 rounded-[20px] bg-surface p-3" onSubmit={(e) => { e.preventDefault(); void envoyer(); }}>
      <div className="flex rounded-full bg-field p-1">
        <button type="button" className={seg(pour === "createur")} onClick={() => setPour("createur")}>Message au créateur</button>
        <button type="button" className={seg(pour === "marque")} onClick={() => setPour("marque")}>Mail à une marque</button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {!defaut && (
          <select aria-label="Créateur" value={creator} onChange={(e) => { setCreator(e.target.value); setCollab(""); setDest(""); }} className={champ}>
            {noms.map((n) => <option key={n} value={n}>{nomCourt(n)}</option>)}
          </select>
        )}
        <select aria-label="Collab" value={collab} onChange={(e) => { setCollab(e.target.value); setDest(""); }} className={champ}>
          <option value="">{pour === "marque" ? "Marque…" : "Sans collab"}</option>
          {collabs.map((c) => <option key={c.id} value={c.id}>{c.brand}</option>)}
        </select>
        {pour === "marque" && (
          <select aria-label="Destinataire" value={dest} onChange={(e) => setDest(e.target.value)} className={champ}>
            <option value="">Destinataire…</option>
            {contacts.map((m) => <option key={`${m.brand}-${m.email}`} value={m.email ?? ""}>{meta(m.person, m.brand) || m.email}</option>)}
          </select>
        )}
      </div>
      {pour === "marque" && <input aria-label="Objet" value={objet} onChange={(e) => setObjet(e.target.value)} placeholder="Objet" maxLength={200} className={champ} />}
      <textarea aria-label="Message" value={corps} onChange={(e) => setCorps(e.target.value)} rows={5} maxLength={5000}
        placeholder={pour === "marque" ? "Ton mail. Un fondateur le relit avant envoi." : "Ton message. Un fondateur le relit avant envoi."}
        className="w-full resize-y rounded-[16px] bg-field px-3 py-2.5 text-[14px] leading-relaxed text-foreground outline-none placeholder:text-faint focus:ring-2 focus:ring-primary/30" />
      <div className="flex justify-end">
        <button type="submit" disabled={!corps.trim() || busy || (pour === "marque" && !dest)}
          className="flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40">
          <TtpSend className="h-4 w-4" /> Faire valider
        </button>
      </div>
    </form>
  );
}

function ListeBrouillons({ d, filtre }: { d: FlDonnees; filtre: string | null }) {
  const l = d.brouillons.filter((b) => !filtre || b.creator === filtre);
  if (!l.length) return <Vide />;
  return (
    <div className="flex flex-col gap-1.5">
      {l.map((b) => {
        const e = etatBrouillon(b.statut);
        return (
          <Ligne key={b.id}>
            <Titre sub={meta(b.pour === "marque" ? "Mail marque" : "Message créateur", !filtre && nomCourt(b.creator), fmtDay(b.created_at))}>
              {b.objet || b.corps.split("\n")[0]}
            </Titre>
            <StatusPill tone={e.tone} size="xs" title={b.note ?? undefined}>{e.label}</StatusPill>
          </Ligne>
        );
      })}
    </div>
  );
}

// ── Pages ────────────────────────────────────────────────────────────────────

function Accueil({ d, ouvrir, onCocher, onPrendre }: { d: FlDonnees; ouvrir: (nom: string) => void; onCocher: (t: FlTache) => void; onPrendre: (t: FlTache) => void }) {
  const ouvertes = tachesOuvertes(d.taches).slice(0, 6);
  // Après le SQL du 20/12 : ses tâches, celles qu'elle a données, les libres de ses créateurs.
  const avecQui = d.taches.some((t) => "libre" in t);
  const carte = (t: FlTache, qui: string | null): TacheCarte => ({ id: t.id, text: t.text, ...sousTitre([qui, nomCourt(t.creator)], t.due) });
  const ouv = tachesOuvertes(d.taches);
  const rdv = rdvAVenir(d.rdv, 7).slice(0, 5);
  const aValider = d.brouillons.filter((b) => b.statut === "a_valider").length;
  return (
    <div className="flex flex-col gap-6">
      <Section titre="Mes créateurs">
        <CartesCreateurs d={d} ouvrir={ouvrir} />
      </Section>
      {avecQui ? (
        <MesTaches
          aFaire={ouv.filter((t) => t.a_moi).map((t) => carte(t, t.donnee_par && !t.donnee_par_moi ? `de ${t.donnee_par}` : null))}
          donnees={ouv.filter((t) => t.donnee_par_moi).map((t) => carte(t, t.responsable ? `pour ${t.responsable}` : null))}
          libres={ouv.filter((t) => t.libre).map((t) => carte(t, null))}
          onPrendre={(id) => { const t = d.taches.find((x) => x.id === id); if (t) onPrendre(t); }}
        />
      ) : (
        <Section titre="À faire">
          {ouvertes.length ? <ListeTaches d={{ ...d, taches: ouvertes }} filtre={null} onCocher={onCocher} /> : <Vide />}
        </Section>
      )}
      <Section titre="Cette semaine">
        {rdv.length ? <ListePlanning d={{ ...d, rdv }} filtre={null} /> : <Vide />}
      </Section>
      {aValider > 0 && (
        <p className="px-1 text-[13px] text-muted-foreground">{aValider} brouillon{aValider > 1 ? "s" : ""} en attente de validation.</p>
      )}
    </div>
  );
}

function CartesCreateurs({ d, ouvrir }: { d: FlDonnees; ouvrir: (nom: string) => void }) {
  if (!d.createurs.length) {
    return <EmptyState icon={Users} title="Aucun créateur" text="L'agence ne t'en a pas encore confié." />;
  }
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3 [&>*]:min-w-0">
      {d.createurs.map((c) => {
        const r = resumeCreateur(c.name, d.collabs, d.taches, d.rdv);
        return (
          <button key={c.name} type="button" onClick={() => ouvrir(c.name)}
            className="flex w-full min-w-0 items-center gap-3 rounded-[20px] bg-surface p-3 text-left transition-colors hover:bg-rowhover">
            <CreatorAvatar name={c.name} photoUrl={c.photo_url} className="h-11 w-11 shrink-0 rounded-full text-[13px]" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-semibold text-foreground">{nomCourt(c.name)}</span>
              <span className="mt-0.5 block truncate text-[12px] text-muted-foreground">
                {meta(`${r.collabs} collab${r.collabs > 1 ? "s" : ""}`, `${r.taches} tâche${r.taches > 1 ? "s" : ""}`, r.prochain && `${r.prochain.title} ${fmtDay(r.prochain.date)}`)}
              </span>
            </span>
            {r.retard > 0 && <StatusPill tone="wait" size="xs">{r.retard} en retard</StatusPill>}
          </button>
        );
      })}
    </div>
  );
}

const ONGLETS_FICHE = [
  { id: "collabs", label: "Collabs" }, { id: "todo", label: "To-do" }, { id: "briefs", label: "Briefs" },
  { id: "planning", label: "Planning" }, { id: "idees", label: "Idées" }, { id: "contenus", label: "Contenus" },
  { id: "ecrire", label: "Écrire" },
] as const;
type OngletFiche = (typeof ONGLETS_FICHE)[number]["id"];

/** Fiche d'un créateur : tout son suivi au même endroit. */
function FicheCreateur({ d, nom, onCocher, recharger }: { d: FlDonnees; nom: string; onCocher: (t: FlTache) => void; recharger: () => void }) {
  const c = d.createurs.find((x) => x.name === nom);
  const [onglet, setOnglet] = useState<OngletFiche>("collabs");
  if (!c) return <Vide />;
  const r = resumeCreateur(nom, d.collabs, d.taches, d.rdv);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4 rounded-[24px] bg-surface p-4">
        <CreatorAvatar name={c.name} photoUrl={c.photo_url} className="h-16 w-16 shrink-0 rounded-full text-[18px]" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[20px] font-semibold tracking-[-0.01em] text-foreground">{nomCourt(c.name)}</p>
          <p className="truncate text-[13px] text-muted-foreground">{meta(c.handle, c.niche, c.followers && `${c.followers} abonnés`)}</p>
        </div>
        <div className="hidden shrink-0 gap-6 pr-2 sm:flex">
          {[["Collabs", r.collabs], ["Tâches", r.taches]].map(([k, v]) => (
            <div key={k} className="text-right">
              <p className="text-[20px] font-semibold tabular-nums text-foreground">{v}</p>
              <p className="text-[12px] text-muted-foreground">{k}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="-mx-1 flex gap-1 overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {ONGLETS_FICHE.map((o) => (
          <button key={o.id} type="button" onClick={() => setOnglet(o.id)}
            className={cn("h-8 shrink-0 rounded-full px-3.5 text-[13px] font-medium transition-colors", onglet === o.id ? "bg-primary text-primary-foreground" : "text-foreground/70 hover:bg-rowhover hover:text-foreground")}>
            {o.label}
          </button>
        ))}
      </div>
      {onglet === "collabs" && <ListeCollabs d={d} filtre={nom} voirTout />}
      {onglet === "todo" && (
        <div className="flex flex-col gap-2">
          <Ajout noms={[nom]} defaut={nom} avecDate placeholder="Nouvelle tâche" onAjout={async (n, t, dt) => { const e = await ajouterTache(n, t, dt); if (!e) recharger(); return e; }} />
          <ListeTaches d={d} filtre={nom} onCocher={onCocher} />
        </div>
      )}
      {onglet === "briefs" && <ListeBriefs d={d} filtre={nom} />}
      {onglet === "planning" && <ListePlanning d={d} filtre={nom} />}
      {onglet === "idees" && (
        <div className="flex flex-col gap-2">
          <Ajout noms={[nom]} defaut={nom} placeholder="Nouvelle idée" onAjout={async (n, t) => { const e = await ajouterIdee(n, t); if (!e) recharger(); return e; }} />
          <ListeIdees d={d} filtre={nom} />
        </div>
      )}
      {onglet === "contenus" && <ListeContenus d={d} filtre={nom} />}
      {onglet === "ecrire" && (
        <div className="flex flex-col gap-3">
          <Ecrire d={d} defaut={nom} onFait={recharger} />
          <ListeBrouillons d={d} filtre={nom} />
        </div>
      )}
    </div>
  );
}

// ── Coque ─────────────────────────────────────────────────────────────────────

export function FreelanceSpace({ dark, onToggleTheme, onLogout }: { dark: boolean; onToggleTheme: () => void; onLogout: () => void }) {
  const iosPhone = useIosPhone();
  const [lecture, setLecture] = useState<LectureFl | null>(null);
  const [page, setPageRaw] = useState<FlPage | "plus">(() => {
    const v = typeof localStorage !== "undefined" ? localStorage.getItem(PAGE_KEY) : null;
    return (FL_PAGES.some((p) => p.id === v) ? v : "accueil") as FlPage;
  });
  const [fiche, setFiche] = useState<string | null>(null);
  const [filtre, setFiltre] = useState<string | null>(null);
  const [replie, setReplie] = useState(false);
  const [nom, setNom] = useState("");
  useEffect(() => { void monNom().then(setNom, () => {}); }, []);
  const mainRef = useRef<HTMLElement>(null);

  const charger = useCallback(async () => setLecture(await lireEspaceFreelance()), []);
  useEffect(() => {
    void charger();
    direBonjour();
    const t = window.setInterval(() => { if (document.visibilityState === "visible") void charger(); }, 60_000);
    return () => window.clearInterval(t);
  }, [charger]);

  const setPage = (p: FlPage | "plus") => {
    setPageRaw(p);
    setFiche(null);
    if (p !== "plus") try { localStorage.setItem(PAGE_KEY, p); } catch { /* stockage indisponible */ }
    mainRef.current?.scrollTo({ top: 0 });
  };
  const ouvrir = (n: string) => { setFiche(n); setPageRaw("createurs"); mainRef.current?.scrollTo({ top: 0 }); };
  const onCocher = async (t: FlTache) => {
    const err = await cocherTache(t.id, true);
    if (err) return toast(err);
    toast("Tâche faite ✓", { action: { label: "Annuler", onClick: () => void cocherTache(t.id, false).then(() => void charger()) } });
    void charger();
  };
  const onPrendre = async (t: FlTache) => {
    const err = await prendreTache(t.id, true);
    toast(err ?? "Tu t'en charges ✓");
    void charger();
  };

  const d = lecture?.etat === "ok" ? lecture.d : null;
  const noms = useMemo(() => d?.createurs.map((c) => c.name) ?? [], [d]);
  // Un créateur retiré entre deux lectures : on revient à « Tous ».
  useEffect(() => { if (filtre && !noms.includes(filtre)) setFiltre(null); }, [noms, filtre]);
  const aValider = d?.brouillons.filter((b) => b.statut === "a_valider").length ?? 0;

  const groupes: SbGroup[] = GROUPES.map((g) => ({
    id: g.id, label: g.label, icon: ICONES[g.pages[0]],
    // Ids préfixés : le menu partagé n'affiche pas les bulles d'aide des pages de l'agence.
    items: g.pages.map((p) => ({ id: `fl-${p}`, label: flLabel(p), icon: ICONES[p], noPin: true, badge: p === "brouillons" ? aValider : undefined })),
  }));
  const titre = fiche ? nomCourt(fiche) : page === "plus" ? "Plus" : flLabel(page);

  const contenu = (): ReactNode => {
    if (!lecture) return <div className="grid flex-1 place-items-center py-24"><Loader variant="dot-matrix" size={26} className="text-muted-foreground" /></div>;
    if (lecture.etat !== "ok" || !d) {
      return (
        <p className="rounded-[20px] bg-surface px-4 py-6 text-center text-[13px] text-muted-foreground">
          {lecture.etat === "sql" ? "Ton espace n'est pas encore ouvert. L'agence termine la configuration." : "Lecture impossible pour l'instant, réessaie dans un instant."}
        </p>
      );
    }
    if (fiche) return <FicheCreateur d={d} nom={fiche} onCocher={onCocher} recharger={() => void charger()} />;
    const filtreUI = <FiltreCreateurs noms={noms} valeur={filtre} onChange={setFiltre} />;
    switch (page) {
      case "accueil": return <Accueil d={d} ouvrir={ouvrir} onCocher={onCocher} onPrendre={(t) => void onPrendre(t)} />;
      case "createurs": return <CartesCreateurs d={d} ouvrir={ouvrir} />;
      case "collabs": return <div className="flex flex-col gap-3">{filtreUI}<ListeCollabs d={d} filtre={filtre} /></div>;
      case "briefs": return <div className="flex flex-col gap-3">{filtreUI}<ListeBriefs d={d} filtre={filtre} /></div>;
      case "planning": return <div className="flex flex-col gap-3">{filtreUI}<ListePlanning d={d} filtre={filtre} /></div>;
      case "idees":
        return (
          <div className="flex flex-col gap-3">
            {filtreUI}
            {noms.length > 0 && <Ajout noms={noms} defaut={filtre} placeholder="Nouvelle idée" onAjout={async (n, t) => { const e = await ajouterIdee(n, t); if (!e) void charger(); return e; }} />}
            <ListeIdees d={d} filtre={filtre} />
          </div>
        );
      case "todo":
        return (
          <div className="flex flex-col gap-3">
            {filtreUI}
            {noms.length > 0 && <Ajout noms={noms} defaut={filtre} avecDate placeholder="Nouvelle tâche" onAjout={async (n, t, dt) => { const e = await ajouterTache(n, t, dt); if (!e) void charger(); return e; }} />}
            <ListeTaches d={d} filtre={filtre} onCocher={onCocher} onPrendre={onPrendre} />
          </div>
        );
      case "contenus": return <div className="flex flex-col gap-3">{filtreUI}<ListeContenus d={d} filtre={filtre} /></div>;
      case "brouillons":
        return (
          <div className="flex flex-col gap-4">
            {noms.length > 0 && <Ecrire d={d} defaut={null} onFait={() => void charger()} />}
            <Section titre="Mes brouillons"><ListeBrouillons d={d} filtre={null} /></Section>
          </div>
        );
      case "plus":
        return (
          <div className="flex flex-col gap-6">
            <IosGroup>
              {FL_PAGES.filter((p) => !FL_BARRE.includes(p.id)).map((p) => (
                <IosRow key={p.id} icon={ICONES[p.id]} label={p.label} onClick={() => setPage(p.id)} detail={p.id === "brouillons" && aValider ? String(aValider) : undefined} />
              ))}
            </IosGroup>
            <IosGroup title="Compte">
              <IosRow icon={dark ? Sun : Moon} label={dark ? "Mode clair" : "Mode sombre"} onClick={onToggleTheme} chevron={false} />
              <IosRow icon={LogOut} label="Se déconnecter" onClick={onLogout} chevron={false} destructive />
            </IosGroup>
            <PasswordSettings variant="ios" />
          </div>
        );
    }
  };

  return (
    <div className={iosPhone ? "app-frame flex h-[100dvh] flex-col bg-background" : "app-frame flex h-[100dvh] flex-col bg-background p-2 md:p-[14px]"}>
      <div className={cn("flex min-h-0 flex-1 overflow-hidden", !iosPhone && "rounded-[24px]")}>
        {replie ? (
          <aside className={cn(sbRailShellCls, "hidden md:flex")}>
            <SidebarLogo className="h-9 w-9 rounded-full" />
            <button type="button" onClick={() => setReplie(false)} className={cn(sbRailCls(false), "mt-2 h-8 w-8")} title="Déplier le menu" aria-label="Déplier le menu">
              <PanelLeftOpen className="h-4 w-4" strokeWidth={1.75} />
            </button>
            <nav className="mt-3 flex flex-1 flex-col items-center gap-1">
              {FL_PAGES.map((p) => {
                const Icone = ICONES[p.id];
                return (
                  <button key={p.id} type="button" onClick={() => setPage(p.id)} title={p.label} aria-label={p.label} className={sbRailCls(page === p.id)}>
                    <Icone className="h-[18px] w-[18px]" strokeWidth={1.75} />
                  </button>
                );
              })}
            </nav>
          </aside>
        ) : (
          <div className="hidden h-full md:block">
            <SidebarNav
              groups={groupes}
              activeId={`fl-${page === "plus" ? "accueil" : page}`}
              onSelect={(id) => setPage(id.replace(/^fl-/, "") as FlPage)}
              header={<SidebarBrand title="Espace freelance" sub="TTP Creators" onCollapse={() => setReplie(true)} />}
              footer={
                <SidebarUser
                  avatar={<span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-foreground/[0.08] text-[12px] font-semibold text-foreground">{(nom || "F").charAt(0).toUpperCase()}</span>}
                  name={nom || "Freelance"}
                  sub="Talent manager"
                  actions={[
                    { icon: dark ? Sun : Moon, label: dark ? "Mode clair" : "Mode sombre", onClick: onToggleTheme },
                    { icon: LogOut, label: "Se déconnecter", onClick: onLogout },
                  ]}
                />
              }
            />
          </div>
        )}
        <div className={cn("shell-panel flex min-w-0 flex-1 flex-col overflow-hidden bg-panel", !iosPhone && "rounded-[24px]")}>
          <main ref={mainRef} className={cn("flex min-w-0 flex-1 flex-col overflow-y-auto overflow-x-clip px-4 pb-4 [&>*]:shrink-0 md:px-6 md:pb-8 md:pt-6", iosPhone ? "pt-0" : "pt-4")}>
            {iosPhone && (
              <IosNavBar
                className="-mx-4"
                scrollRef={mainRef}
                title={titre}
                left={fiche ? <IosBackButton label="Créateurs" onClick={() => setFiche(null)} /> : null}
              />
            )}
            <div className="mx-auto w-full max-w-[1040px]">
              {fiche && !iosPhone && (
                <button type="button" onClick={() => setFiche(null)} className="mb-3 flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground">
                  <ArrowLeft className="h-4 w-4" /> Mes créateurs
                </button>
              )}
              {page === "accueil" && !fiche && <PastilleMiseAJour />}
              <PageFrame title={titre} hint={fiche || page === "plus" ? undefined : FL_AIDES[page]} hideHead={!!fiche}>
                {contenu()}
              </PageFrame>
            </div>
            <div aria-hidden className="h-[calc(6.75rem+env(safe-area-inset-bottom))] md:hidden" />
          </main>
        </div>
      </div>
      {iosPhone && (
        <IosTabBar
          items={FL_BARRE.map((id) => ({ id, label: id === "createurs" ? "Créateurs" : flLabel(id), icon: ICONES_BARRE[id] ?? ICONES[id] }))}
          rond={{ label: "Plus", icon: TtpMore, badge: aValider || null, actif: page === "plus", onTouche: () => setPage("plus") }}
          active={fiche ? "createurs" : page}
          onSelect={(id) => setPage(id as FlPage | "plus")}
          onReselect={() => (fiche ? setFiche(null) : mainRef.current?.scrollTo({ top: 0, behavior: "smooth" }))}
        />
      )}
    </div>
  );
}

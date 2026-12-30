/**
 * Fiche créateur (agence), haut de l'onglet Accompagnement : lot 1 du « Suivi des créateurs ».
 *   - « Où on en est » : le résumé calculé par lib/suiviCreateur.ts. Ici, l'affichage seulement.
 *   - « À savoir » : la mémoire du créateur (table agent.memoire_createurs, celle qu'Alfred lit et
 *     écrit), avec de quoi ajouter et retirer une note. La base ne la donne qu'aux FONDATEURS :
 *     la fiche ne monte ce bloc que pour eux (views/CreatorDetail.tsx).
 * Même dessin que les cartes voisines (views/CreatorTracking.tsx) : le sujet à gauche, ce qu'il
 * faut savoir à droite, un filet entre deux lignes.
 */
import { useEffect, useId, useRef, useState } from "react";
import { Plus, Trash2, X } from "@/components/icons";
import { DateInput } from "@/components/ui/date-range-picker";
import { FeuilleFormulaire, Picker, SelectField, TextAreaField, TextField } from "@/components/ui/form";
import { Liste, LigneFiche } from "@/components/fiche-createur-iphone";
import { SwipeRow } from "@/components/mobile/swipe-row";
import { askConfirm } from "@/components/ui/action-menu";
import { estMiseEnPageIphone } from "@/lib/appNative";
import { toast } from "@/components/ui/toast";
import { TitreChamp } from "@/components/ui/titre-champ";
import { fmtDay } from "@/lib/dates";
import { MEMOIRE_CATEGORIES, MEMOIRE_INFO_MAX, categorieRefusee, noteAEcrire, noteEnTete, notesDe, rangerMemoire, repliAncien, type NoteMemoire } from "@/lib/memoireCreateur";
import { supabase } from "@/lib/supabase";
import type { LigneSuivi, PointSuivi } from "@/lib/suiviCreateur";
import { myDisplayName } from "@/lib/team";
import { useCreators } from "@/lib/useCreators";
import { useLiveKey } from "@/lib/useLive";
import { cn } from "@/lib/utils";
import { TexteRepliable } from "@/components/ui/texte-repliable";

// Les classes des cartes de l'onglet (CreatorTracking.tsx) : une seule allure pour toute la fiche.
const CARTE = "@container rounded-[20px] border border-border bg-surface p-4 shadow-card md:p-5";
const TITRE = "text-[17px] font-medium leading-tight text-foreground";
const BTN_CLAIR = "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-[12px] border border-input bg-surface px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-rowhover disabled:pointer-events-none disabled:opacity-40";
const BTN_BLEU = "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-[12px] bg-primary px-3.5 text-[13px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50";
const CHAMP = "w-full rounded-[12px] border border-input bg-surface px-3 py-2 text-sm text-foreground outline-none transition-shadow focus:border-primary focus:ring-2 focus:ring-primary/15";
const LBL = "text-[12px] font-medium text-muted-foreground";
const PUCE = "inline-flex shrink-0 items-center rounded-full bg-field px-2.5 py-1 text-[12px] font-medium text-foreground";
const VIDE = "py-2 text-[14px] leading-relaxed text-muted-foreground";
const LIEN = "font-medium text-primary underline-offset-2 hover:underline";
/** Le sujet à gauche (180 px, comme la fiche éditoriale juste dessous), le contenu à droite ; l'un sous l'autre quand la carte est étroite. */
const LIGNE = "grid gap-x-5 gap-y-1.5 py-3.5 first:pt-0 last:pb-0 @[30rem]:grid-cols-[180px_minmax(0,1fr)]";
const SUJET = "text-[13px] leading-snug text-muted-foreground @[30rem]:pt-0.5";
const BARRE = "block h-3.5 rounded-full bg-field motion-safe:animate-pulse";
/** Un texte saisi à la main (tâche, résumé, note) : un long lien se coupe au lieu de sortir de la carte. */
const COUPE = "[overflow-wrap:anywhere]";

/** Trois lignes grises pendant la lecture (la carte garde sa place). */
function Squelette({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="divide-y divide-border">
      {[58, 42, 50].map((w, i) => (
        <div key={i} aria-hidden className={LIGNE}>
          <span className={cn(BARRE, "w-24")} />
          <span className={BARRE} style={{ width: `${w}%` }} />
        </div>
      ))}
    </div>
  );
}

// ───────────────────────────── « Où on en est » ─────────────────────────────

/** Une collab ou une tâche du résumé : son nom, depuis quand, puis la précision. */
function Point({ p }: { p: PointSuivi }) {
  return (
    <li className="min-w-0">
      <div className="flex items-baseline justify-between gap-3">
        <span className={cn("min-w-0 text-pretty text-[14px] leading-snug text-foreground", COUPE)}>{p.texte}</span>
        {p.delai && <span className={cn("shrink-0 text-[13px] tabular-nums", p.retard ? "text-late" : "text-muted-foreground")}>{p.delai}</span>}
      </div>
      {p.note && <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{p.note}</p>}
    </li>
  );
}

function Ligne({ l }: { l: LigneSuivi }) {
  return (
    <div className={LIGNE}>
      {/* Le sujet, et dessous quand ça date : en rouge quand c'est en retard. */}
      <dt className={cn(SUJET, "flex items-baseline justify-between gap-3 @[30rem]:block")}>
        <TitreChamp lecture>{l.libelle}</TitreChamp>
        {l.delai && <span className={cn("shrink-0 text-[12px] tabular-nums @[30rem]:mt-0.5 @[30rem]:block", l.retard && "text-late")}>{l.delai}</span>}
      </dt>
      <dd className="min-w-0 max-w-[36rem]">
        <p className={cn("text-pretty text-[14px] leading-relaxed", l.vide ? "text-muted-foreground" : "text-foreground")}>{l.texte}</p>
        {l.note && <TexteRepliable lignes={3} className={cn("mt-0.5 text-pretty text-[13px] leading-relaxed text-muted-foreground", COUPE)}>{l.note}</TexteRepliable>}
        {l.points && l.points.length > 0 && (
          <ul className={cn("mt-2 flex flex-col", l.points.some((p) => p.note) ? "gap-2.5" : "gap-1.5")}>
            {l.points.map((p, i) => <Point key={i} p={p} />)}
            {!!l.reste && <li className="text-[13px] text-muted-foreground">et {l.reste} autre{l.reste > 1 ? "s" : ""}</li>}
          </ul>
        )}
      </dd>
    </div>
  );
}

/**
 * Le résumé « Où on en est » : une ligne par sujet qui a quelque chose à dire. Sans ligne, la
 * carte ne s'affiche pas (ou un squelette, le temps de la première lecture).
 */
export function OuOnEnEst({ lignes, chargement }: { lignes: readonly LigneSuivi[]; chargement?: boolean }) {
  const titre = useId();
  if (lignes.length === 0 && !chargement) return null;
  return (
    <section className={CARTE} data-suivi="ou-on-en-est" aria-labelledby={titre}>
      {/* Même hauteur que l'en-tête d'« À savoir » (qui porte un bouton) : les deux cartes démarrent alignées. */}
      <div className="mb-4 flex min-h-9 items-center">
        <h2 id={titre} className={TITRE}>Où on en est</h2>
      </div>
      {lignes.length === 0 ? (
        <Squelette label="Lecture du suivi" />
      ) : (
        <dl className="divide-y divide-border">
          {lignes.map((l) => <Ligne key={l.cle} l={l} />)}
        </dl>
      )}
    </section>
  );
}

// ──────────────────────────────── « À savoir » ───────────────────────────────

const COLONNES = "id,creatrice,categorie,info,date,source,cree_le";
/** Notes montrées d'emblée (les refus viennent en premier) ; les autres se déplient. */
const MEMOIRE_VISIBLES = 6;
/** Nom en clair dans un motif `ilike` : ses %, _ et \ ne servent pas de joker. */
const motif = (t: string) => t.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Supprimer une note : un premier clic arme (« Supprimer ? »), le second confirme ; sortir du bouton, ou attendre, désarme. */
function BoutonSupprimer({ arme, onArme, onDesarme, onConfirme }: { arme: boolean; onArme: () => void; onDesarme: () => void; onConfirme: () => void }) {
  return (
    <button
      type="button"
      onClick={arme ? onConfirme : onArme}
      onBlur={onDesarme}
      aria-label={arme ? undefined : "Supprimer cette note"}
      title={arme ? undefined : "Supprimer cette note"}
      className={cn(
        "-my-2 -mr-1.5 ml-auto flex h-11 shrink-0 items-center justify-center rounded-[12px] text-[12px] font-medium transition-colors hover:bg-rowhover md:-my-1 md:h-8",
        arme ? "bg-field px-3 text-late" : "w-11 text-muted-foreground hover:text-late md:w-8",
      )}
    >
      {arme ? "Supprimer ?" : <Trash2 className="h-3.5 w-3.5" />}
    </button>
  );
}

/**
 * « À savoir » : ce que l'agence a retenu du créateur (refus d'abord), lu dans la mémoire
 * qu'Alfred consulte avant de lui écrire. Réservé aux fondateurs, comme la page Agents.
 */
export function ASavoir({ name }: { name: string }) {
  const roster = useCreators();
  const live = useLiveKey();
  const [lu, setLu] = useState<{ pour: string; notes: NoteMemoire[] } | null>(null);
  const [erreur, setErreur] = useState(false);
  const [essai, setEssai] = useState(0);
  const [ouvert, setOuvert] = useState(false);
  const [categorie, setCategorie] = useState("");
  const [info, setInfo] = useState("");
  const [date, setDate] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [arme, setArme] = useState<string | null>(null);
  const [tout, setTout] = useState(false);
  const texte = useRef<HTMLTextAreaElement>(null);
  // Compte les ajouts et suppressions faits ici (au début et à la fin de chacun) : la réponse d'une
  // lecture partie avant, ou pendant, date d'avant l'écriture et ne doit pas l'effacer de l'écran.
  // Chaque écriture finit donc par une relecture (`setEssai`), qui rend l'état de la base.
  const ecrit = useRef(0);
  const titre = useId();

  useEffect(() => {
    let alive = true;
    const depart = ecrit.current;
    // Les notes écrites à son nom entier, ou à son prénom seul : `notesDe` fait le tri.
    const prenom = name.trim().split(/\s+/)[0] ?? "";
    void supabase.schema("agent").from("memoire_createurs").select(COLONNES).ilike("creatrice", `%${motif(prenom)}%`).order("cree_le", { ascending: false }).limit(300)
      .then(
        ({ data, error }) => {
          // Une note a été ajoutée ou retirée depuis le départ de cette lecture : elle est ignorée,
          // la relecture lancée à la fin de l'écriture la remplace.
          if (!alive || ecrit.current !== depart) return;
          // Une relecture ratée garde les notes déjà affichées.
          setErreur(!!error);
          if (!error) setLu({ pour: name, notes: (data as NoteMemoire[] | null) ?? [] });
        },
        () => {
          if (alive) setErreur(true);
        },
      );
    return () => {
      alive = false;
    };
  }, [name, live, essai]);

  // Une suppression armée se désarme seule : sur iPhone et dans Safari, un bouton ne prend pas le
  // focus au clic, `onBlur` ne suffit donc pas.
  useEffect(() => {
    if (!arme) return;
    const t = window.setTimeout(() => setArme(null), 5000);
    return () => window.clearTimeout(t);
  }, [arme]);

  const notes = lu?.pour === name ? lu.notes : null;
  // Roster pas encore lu : les notes au prénom seul attendent (on ne sait pas s'il est porté par un autre).
  const groupes = notes ? rangerMemoire(notesDe(notes, name, roster.length > 0 ? roster : null)) : [];
  // Une note par ligne, refus d'abord ; au-delà de MEMOIRE_VISIBLES, le reste se déplie.
  const rangees = groupes.flatMap((g) => g.notes.map((n) => ({ n, libelle: g.libelle })));
  const visibles = tout ? rangees : rangees.slice(0, MEMOIRE_VISIBLES);
  const cachees = rangees.length - visibles.length;

  const ouvrir = () => {
    setOuvert(true);
    requestAnimationFrame(() => texte.current?.focus());
  };
  const fermer = () => {
    setOuvert(false);
    setCategorie("");
    setInfo("");
    setDate("");
  };

  const enregistrer = async () => {
    if (envoi) return;
    if (!categorie) return toast("Choisis une catégorie");
    if (!info.trim()) return toast("Écris la note d'abord");
    setEnvoi(true);
    ecrit.current += 1;
    try {
      const source = (await myDisplayName().catch(() => "")) || "Agence";
      const ligne = noteAEcrire({ createur: name, categorie, info, date, source });
      if (!ligne) return toast("La note est incomplète");
      const table = () => supabase.schema("agent").from("memoire_createurs");
      let res = await table().insert(ligne).select(COLONNES).single();
      // Base pas encore à jour (SQL du 9 déc. 2026) : « refus » et « envie » se rangent à l'ancienne,
      // avec leur préfixe, comme le fait l'outil d'Alfred. La fiche les relit comme un refus ou une envie.
      const repli = categorieRefusee(res.error) ? repliAncien(ligne.categorie, ligne.info) : null;
      if (repli) res = await table().insert({ ...ligne, ...repli }).select(COLONNES).single();
      if (res.error || !res.data) return toast("La note n'a pas pu être enregistrée. Réessaie.");
      const nouvelle = res.data as NoteMemoire;
      // Rien de lu encore (première lecture en vol, ou ratée) : la liste attend la relecture lancée
      // plus bas, plutôt que de montrer la nouvelle note seule, sans les refus déjà notés.
      setLu((x) => (x?.pour === name ? { pour: name, notes: noteEnTete(x.notes, nouvelle) } : x));
      setTout(true);
      fermer();
      toast("Note ajoutée ✓");
    } finally {
      ecrit.current += 1;
      setEnvoi(false);
      // Relit tout de suite : une lecture ignorée pendant l'écriture ne laisse pas la liste incomplète.
      setEssai((x) => x + 1);
    }
  };

  const supprimer = async (n: NoteMemoire, libelle: string) => {
    setArme(null);
    ecrit.current += 1;
    setLu((x) => (x ? { ...x, notes: x.notes.filter((y) => y.id !== n.id) } : x));
    // .select("id") : aucune ligne touchée (droits, note déjà partie) est un échec, pas un faux succès.
    const { data, error } = await supabase.schema("agent").from("memoire_createurs").delete().eq("id", n.id).select("id");
    ecrit.current += 1;
    // Même relecture qu'après un ajout, que la suppression ait réussi ou non.
    setEssai((x) => x + 1);
    if (error || !data?.length) {
      setLu((x) => (x ? { ...x, notes: noteEnTete(x.notes, n) } : x));
      toast("La note n'a pas pu être supprimée. Réessaie.");
      return;
    }
    // Même trace que la page Agents : Alfred lit ce journal. `.then()` : sans lui, la requête ne part pas.
    supabase.schema("agent").from("journal").insert({ action: "marc_memoire_suppr", detail: `${n.creatrice} · ${libelle}` }).then(() => {}, () => {});
    toast("Note supprimée ✓");
  };

  // App iPhone : une ligne par note (la glisser la supprime) ; en ajouter une se fait dans une feuille.
  if (estMiseEnPageIphone())
    return (
      <>
        <Liste titre="À savoir" compte={rangees.length}>
          {visibles.map(({ n, libelle }) => (
            <SwipeRow key={n.id} actions={[{ key: "suppr", label: "Supprimer", icon: Trash2, tone: "red", onClick: () => void askConfirm({ title: "Supprimer cette note ?", message: "Alfred ne la lira plus.", confirmLabel: "Supprimer", danger: true }).then((oui) => { if (oui) void supprimer(n, libelle); }) }]}>
              <div className="px-4 py-3">
                <TexteRepliable lignes={3} className="text-[15px] leading-snug text-foreground">{n.texte}</TexteRepliable>
                <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{[libelle, n.date && fmtDay(n.date), n.source].filter(Boolean).join(" · ")}</p>
              </div>
            </SwipeRow>
          ))}
          {(cachees > 0 || (tout && rangees.length > MEMOIRE_VISIBLES)) && <LigneFiche titre={tout ? "Voir moins" : `Voir les ${rangees.length} notes`} action onClick={() => setTout((v) => !v)} />}
          {erreur && notes === null && <LigneFiche titre="Relire ses notes" detail="Elles n'ont pas pu être lues." action onClick={() => setEssai((x) => x + 1)} />}
          <LigneFiche titre="Ajouter une note" icon={Plus} action onClick={() => setOuvert(true)} />
        </Liste>
        {ouvert && (
          <FeuilleFormulaire title="À savoir" submitLabel="Ajouter" disabled={envoi || !categorie || !info.trim()} onClose={fermer} onSubmit={(e) => { e.preventDefault(); void enregistrer(); }}>
            <SelectField label="Catégorie" value={categorie} onChange={setCategorie} options={[...MEMOIRE_CATEGORIES]} />
            <TextAreaField label="Ce qu'il faut retenir" value={info} onChange={(v) => setInfo(v.slice(0, MEMOIRE_INFO_MAX))} placeholder="Une marque refusée, une envie, une absence…" />
            <TextField label="Date, s'il y en a une" type="date" value={date} onChange={setDate} />
            <p className="px-1 text-[13px] leading-snug text-muted-foreground">Les assistants lisent ces notes. Rien sur la santé ni la vie privée.</p>
          </FeuilleFormulaire>
        )}
      </>
    );

  return (
    <section className={CARTE} data-suivi="a-savoir" aria-labelledby={titre}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id={titre} className={TITRE}>À savoir</h2>
        {ouvert ? (
          <button type="button" onClick={fermer} className={BTN_CLAIR}>
            <X className="h-3.5 w-3.5" /> Annuler
          </button>
        ) : (
          <button type="button" onClick={ouvrir} className={BTN_CLAIR}>
            <Plus className="h-3.5 w-3.5" /> Ajouter
          </button>
        )}
      </div>

      {ouvert && (
        <form
          className={cn((notes === null || rangees.length > 0) && "mb-4 border-b border-border pb-4")}
          onSubmit={(e) => {
            e.preventDefault();
            void enregistrer();
          }}
        >
          <div className="grid gap-3 @[30rem]:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-1.5">
              <span className={LBL}><TitreChamp>Catégorie</TitreChamp></span>
              <Picker ariaLabel="Catégorie de la note" placeholder="Choisir" value={categorie} onChange={setCategorie} options={[...MEMOIRE_CATEGORIES]} />
            </div>
            <label className="flex min-w-0 flex-col gap-1.5">
              <span className={LBL}><TitreChamp>Date, s'il y en a une</TitreChamp></span>
              <DateInput value={date} onChange={setDate} ariaLabel="Date de la note" className={cn(CHAMP, "h-[42px]")} />
            </label>
          </div>
          <label className="mt-3 flex flex-col gap-1.5">
            <span className={LBL}><TitreChamp>Ce qu'il faut retenir</TitreChamp></span>
            <textarea
              ref={texte}
              value={info}
              onChange={(e) => setInfo(e.target.value)}
              // Sur ce champ seulement : Échap dans la liste des catégories ou le calendrier ne ferme que
              // la liste. Et jamais avec un texte déjà tapé : « Annuler » est là pour ça.
              onKeyDown={(e) => {
                if (e.key === "Escape" && !info.trim()) fermer();
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void enregistrer();
              }}
              rows={2}
              maxLength={MEMOIRE_INFO_MAX}
              placeholder="Une marque refusée, une envie, des dates d'absence…"
              className={cn(CHAMP, "resize-y")}
            />
          </label>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="text-[12px] leading-snug text-muted-foreground">Les assistants lisent ces notes. Rien sur la santé ni la vie privée.</p>
            <button type="submit" disabled={envoi} className={BTN_BLEU}>{envoi ? "…" : "Enregistrer"}</button>
          </div>
        </form>
      )}

      {notes === null ? (
        erreur ? (
          <div className={VIDE}>
            Ses notes n'ont pas pu être lues. <button type="button" onClick={() => setEssai((n) => n + 1)} className={LIEN}>Réessayer</button>
          </div>
        ) : (
          <Squelette label="Lecture des notes" />
        )
      ) : groupes.length === 0 ? (
        !ouvert && (
          <div className={VIDE}>
            Rien de noté pour le moment. <button type="button" onClick={ouvrir} className={LIEN}>Ajouter une note</button> : un refus, une envie, une disponibilité, une préférence de tournage.
          </div>
        )
      ) : (
        <>
          <ul className="divide-y divide-border">
            {visibles.map(({ n, libelle }) => (
              <li key={n.id} className="py-3.5 first:pt-0 last:pb-0">
                <div className="mb-1.5 flex items-center gap-2.5">
                  <span className={PUCE}>{libelle}</span>
                  {n.date && fmtDay(n.date) && <span className="min-w-0 truncate text-[13px] tabular-nums text-muted-foreground">{fmtDay(n.date)}</span>}
                  <BoutonSupprimer
                    arme={arme === n.id}
                    onArme={() => setArme(n.id)}
                    onDesarme={() => setArme((id) => (id === n.id ? null : id))}
                    onConfirme={() => void supprimer(n, libelle)}
                  />
                </div>
                <TexteRepliable className={cn("max-w-[40rem] text-pretty text-[14px] leading-relaxed text-foreground", COUPE)}>{n.texte}</TexteRepliable>
                <p className="mt-1 text-[12px] leading-snug text-muted-foreground">Noté le {fmtDay(n.cree_le)}{n.source ? ` par ${n.source}` : ""}</p>
              </li>
            ))}
          </ul>
          {(cachees > 0 || (tout && rangees.length > MEMOIRE_VISIBLES)) && (
            <button type="button" onClick={() => setTout((v) => !v)} aria-expanded={tout} className={cn(LIEN, "mt-3 flex min-h-11 items-center text-[13px] md:min-h-0")}>
              {tout ? "Voir moins" : `Voir ${cachees === 1 ? "l'autre note" : `les ${cachees} autres notes`}`}
            </button>
          )}
        </>
      )}
    </section>
  );
}

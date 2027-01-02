/** Un appel, comme dans la page « Appels » : sa ligne dans la liste, et sa page. Réservé aux deux comptes qui les lisent. */
import { useEffect, useState } from "react";
import { Copy, FileText, UserRound } from "@/components/icons";
import { Manque, Partie, TexteEntier, majuscule, points } from "@/components/appels-liste";
import { Accordeon } from "@/components/ui/accordeon";
import { ActionsFiche } from "@/components/ui/actions-fiche";
import { CreatorAvatar } from "@/components/ui/creator-avatar";
import { StatusPill } from "@/components/ui/status-pill";
import { TexteRepliable } from "@/components/ui/texte-repliable";
import { toast } from "@/components/ui/toast";
import type { NoteAppel } from "@/lib/appelsDb";
import { fmtDay } from "@/lib/dates";
import { logoImmediat } from "@/lib/mailAvatar";
import { requestIntent } from "@/lib/openIntent";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { compteRendu, parolesDe, type Appel } from "../../supabase/functions/_shared/appels.ts";

export type CreateurAppel = { name: string; photo_url: string | null };
/** Le visage et le nom exact des créateurs, pour la liste et pour ouvrir leur fiche. */
export function useCreateursAppels(): ReadonlyMap<string, CreateurAppel> {
  const [lus, setLus] = useState<ReadonlyMap<string, CreateurAppel>>(new Map());
  useEffect(() => {
    let vif = true;
    void supabase.from("creators").select("id,name,photo_url").then(({ data }) => {
      if (vif && data) setLus(new Map((data as (CreateurAppel & { id: string })[]).map((c) => [c.id, c])));
    });
    return () => {
      vif = false;
    };
  }, []);
  return lus;
}

/** Le logo d'une marque seulement s'il est déjà connu : un nom entendu dans un appel ne se cherche pas ailleurs. */
function Visage({ a, createur, className }: { a: Appel; createur?: CreateurAppel; className: string }) {
  return a.marque && a.type === "marque"
    ? <CreatorAvatar name={a.marque} photoUrl={logoImmediat("", { brand: a.marque }) || null} className={className} />
    : <CreatorAvatar name={createur?.name ?? a.contact} photoUrl={createur?.photo_url} className={className} />;
}
const marqueDe = (a: Appel) => (a.marque && a.marque !== a.contact ? a.marque : "");
const incomplet = (a: Appel, note?: NoteAppel) => a.partiel || !!note?.manque;

/** `trouve` : la phrase du texte où la recherche a trouvé le mot, à la place du résumé. */
export function LigneAppel({ a, createur, note, trouve, choisi, heure, onOuvrir }: {
  a: Appel; createur?: CreateurAppel; note?: NoteAppel; trouve?: string; choisi?: boolean;
  /** Aujourd'hui et hier : l'heure suffit, le jour est le titre au-dessus. */
  heure?: boolean; onOuvrir: () => void;
}) {
  const dit = trouve ? parolesDe(trouve)[0]?.dit ?? trouve : a.resume;
  return (
    <button type="button" data-appel={a.id} aria-current={choisi || undefined} onClick={onOuvrir} className={cn("flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors", choisi ? "bg-field" : "hover:bg-rowhover")}>
      <Visage a={a} createur={createur} className="h-[42px] w-[42px] shrink-0 rounded-[13px] text-[13px]" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] leading-snug text-foreground">{a.contact}</span>
        <span className="block truncate text-[13px] leading-snug text-muted-foreground">{[marqueDe(a), dit].filter(Boolean).join(" · ")}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1 text-[13px] leading-snug tabular-nums text-muted-foreground">
        <span>{(heure && a.heure) || fmtDay(a.jour)}</span>
        {incomplet(a, note) ? <StatusPill tone="wait">Incomplet</StatusPill> : !!a.duree_min && <span>{a.duree_min} min</span>}
      </span>
    </button>
  );
}

const CARTE = "rounded-[20px] border border-border bg-surface p-5 text-[14px] shadow-card";
const BOUTON = "inline-flex min-h-9 items-center rounded-full px-4 text-[14px] font-medium transition-colors";

/** La page d'un appel : l'essentiel d'abord, puis ce qu'il reste à faire, puis le reste à ouvrir. */
export function FicheAppel({ a, createur, note, passages, tel }: { a: Appel; createur?: CreateurAppel; note?: NoteAppel; passages?: string[]; tel: boolean }) {
  const [texte, setTexte] = useState(false);
  const manque = note?.manque ?? (a.partiel ? "Une partie de cet appel manque" : null);
  const copier = () => void navigator.clipboard.writeText(compteRendu(a, note?.manque ?? null)).then(() => toast("Compte rendu copié ✓"), () => toast("Copie impossible"));
  const aller = (vue: string) => window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: vue }));
  const fiche = createur ? () => aller(`creator:${createur.name}`)
    : a.contact_id || a.marque ? () => {
      if (a.contact_id) requestIntent("contact:voir", a.contact_id);
      else requestIntent("contacts:marque", a.marque ?? "");
      aller("contacts");
    } : null;
  const noms = (de: Appel["pistes"][number]["de"]) => a.pistes.filter((p) => p.de === de).map((p) => p.marque).join(", ");
  const marques = ([["Souhait du créateur", noms("createur")], ["Idée de Marc", noms("marc")], ["Dans la conversation", noms("autre")]] as const).filter(([, n]) => n).map(([sous, n]) => ({ cle: sous, texte: n, sous }));
  const aFaire = a.promesses.map((p, i) => ({ cle: `${i}`, a: p.a, texte: majuscule(p.quoi), sous: [p.qui, p.pour].filter(Boolean).join(" · ") }));
  const parties = [
    { titre: "Dans le texte", lignes: (passages ?? []).flatMap((p) => parolesDe(p)).map((p, i) => ({ cle: `${i}`, a: p.a, texte: p.dit, sous: p.qui })) },
    { titre: "Décidé", lignes: points(a.decide) },
    { titre: "À savoir", lignes: points(a.a_savoir) },
    { titre: "Pas tranché", lignes: points(a.pas_tranche) },
    { titre: "À vérifier", lignes: points(a.a_verifier) },
    { titre: "Marques", lignes: marques },
    { titre: "Le débrief de Marc", lignes: note?.debrief ? [{ cle: "d", texte: note.debrief }] : [] },
  ].filter((p) => p.lignes.length);
  const avec = [a.type === "interne" ? "Interne" : "", marqueDe(a), a.presents ?? ""].filter(Boolean).join(" · ");
  return (
    <article aria-label={`Appel avec ${a.contact}`} className="flex min-w-0 flex-col gap-3">
      <header className={cn("flex items-center gap-3", !tel && "flex-wrap")}>
        <Visage a={a} createur={createur} className="h-14 w-14 shrink-0 rounded-[17px] text-[16px]" />
        <div className={cn("min-w-0 flex-1", !tel && "basis-[220px]")}>
          {/* h2, jamais h1 : le journal des bugs reprend le h1 de l'écran comme nom de page. */}
          <h2 className="truncate text-[24px] font-semibold leading-tight tracking-[-0.02em] text-foreground">{a.contact}</h2>
          <p className="truncate text-[15px] text-muted-foreground">{[fmtDay(a.jour), a.heure, a.duree_min ? `${a.duree_min} min` : ""].filter(Boolean).join(" · ")}</p>
          {avec && <p className="text-[13px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">{avec}</p>}
        </div>
        {!tel && (
          <div className="flex shrink-0 gap-2">
            {fiche && <button type="button" onClick={fiche} className={cn(BOUTON, "border border-border bg-surface text-foreground hover:bg-rowhover")}>Voir la fiche</button>}
            <button type="button" onClick={copier} className={cn(BOUTON, "border border-border bg-surface text-foreground hover:bg-rowhover")}>Copier</button>
            {note && <button type="button" onClick={() => setTexte(true)} className={cn(BOUTON, "bg-primary text-primary-foreground hover:opacity-90")}>Lire le texte</button>}
          </div>
        )}
      </header>
      <section aria-label="L'essentiel" className={cn(CARTE, tel && "tuile-verre tuile-mate rounded-[24px]")}>
        {manque && <Manque texte={manque} />}
        <TexteRepliable lignes={10} className="text-[17px] leading-[1.45] text-foreground">{a.resume}</TexteRepliable>
        {a.ensuite && <p className="mt-3 text-[15px] leading-snug text-muted-foreground">{a.ensuite}</p>}
      </section>
      {tel && (
        <ActionsFiche
          actions={[
            ...(note ? [{ mot: "Texte", nom: "Lire le texte", icone: FileText, onClick: () => setTexte(true) }] : []),
            { mot: "Copier", nom: "Copier le compte rendu", icone: Copy, onClick: copier },
            ...(fiche ? [{ mot: "Fiche", nom: `Voir la fiche de ${createur?.name ?? a.marque ?? a.contact}`, icone: UserRound, onClick: fiche }] : []),
          ]}
        />
      )}
      {!!aFaire.length && <section className={CARTE}><Partie titre="À faire" lignes={aFaire} /></section>}
      {tel
        ? !!parties.length && <Accordeon lignes={parties.map((p) => ({ cle: p.titre, titre: p.titre, droite: p.lignes.length > 1 ? p.lignes.length : undefined, contenu: <Partie lignes={p.lignes} /> }))} />
        : <div className="columns-1 gap-3 2xl:columns-2 *:mb-3 *:break-inside-avoid">{parties.map((p) => <section key={p.titre} className={CARTE}><Partie titre={p.titre} lignes={p.lignes} /></section>)}</div>}
      {texte && <TexteEntier a={a} manque={note?.manque ?? null} onClose={() => setTexte(false)} />}
    </article>
  );
}

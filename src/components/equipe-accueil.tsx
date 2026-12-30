import { useEffect, useMemo, useState } from "react";
import { useAlfred } from "@/components/alfred-app";
import { AlfredMark } from "@/components/ui/alfred-mark";
import { CreatorAvatar } from "@/components/ui/creator-avatar";
import { Plus } from "@/components/icons";
import { alfredEnLigne } from "@/lib/alfredApp";
import { todayISO } from "@/lib/dates";
import { lignesEquipe } from "@/lib/equipe";
import { TONE_TEXT } from "@/lib/statusTone";
import { supabase } from "@/lib/supabase";
import type { AvecResponsable, Personne } from "@/lib/todoResponsable";
import { useLiveKey } from "@/lib/useLive";
import { cn, titleCase } from "@/lib/utils";
import { getCache, setCache } from "@/lib/viewCache";

/*
 * Accueil de l'app iPhone : les visages (Marc, 30/12/2026, sur son troisième modèle). Alfred, l'équipe
 * avec son retard en clair, puis les créateurs. Toucher un visage ouvre ce qui le concerne. Règles : src/lib/equipe.ts.
 */

/** Propositions des agents qui attendent un accord. null : pas encore lu, ou réservé aux fondateurs. */
export function useAccords(actif: boolean): number | null {
  const live = useLiveKey();
  const [n, setN] = useState<number | null>(() => getCache<number>("aujourdhui:accords"));
  useEffect(() => {
    if (!actif) return;
    let vivant = true;
    void supabase.schema("agent").from("actions").select("contexte").eq("statut", "a_valider").limit(500).then(({ data, error }) => {
      if (!vivant || error) return;
      // Même compte que la page Agents : une proposition déclarée périmée par l'agent n'attend plus.
      const n = ((data as { contexte: string | null }[] | null) ?? []).filter((a) => !/^\s*p[ée]rim[ée]/i.test(a.contexte ?? "")).length;
      setN(n);
      setCache("aujourdhui:accords", n);
    });
    return () => {
      vivant = false;
    };
  }, [actif, live]);
  return actif ? n : null;
}

/** Un visage rond, le nom dessous, puis son état en gris. */
function Visage({ visuel, nom, etat, alerte, onClick }: { visuel: React.ReactNode; nom: string; etat: string; alerte?: boolean; onClick: () => void }) {
  return (
    <button type="button" data-haptic="nav" onClick={onClick} className="flex w-[84px] shrink-0 snap-start flex-col items-center text-center transition-opacity active:opacity-60">
      <span className="grid h-[60px] w-[60px] place-items-center overflow-hidden rounded-full">{visuel}</span>
      <span className="mt-2 w-full truncate px-1 text-[13px] leading-tight text-foreground">{nom}</span>
      <span className={cn("mt-0.5 w-full truncate text-[12px] leading-tight", alerte ? TONE_TEXT.wait : "text-muted-foreground")}>{etat}</span>
    </button>
  );
}

export type CreateurAccueil = { id: string; nom: string; photo: string | null; enCours: number };

/** La rangée du haut de l'accueil : « + », Alfred, l'équipe, puis les créateurs. Elle défile sur le côté. */
export function RangeeEquipe({ taches, personnes, moi, agents, createurs, onTache, onAlfred, onPersonne, onCreateur }: {
  taches: readonly (AvecResponsable & { done?: boolean | null; due?: string | null })[];
  personnes: readonly Personne[];
  moi: string | null;
  /** Fondateur : lui seul voit Alfred. */
  agents: boolean;
  createurs: readonly CreateurAccueil[];
  onTache: () => void;
  onAlfred: () => void;
  onPersonne: (id: string) => void;
  onCreateur: (id: string) => void;
}) {
  const { alfred } = useAlfred();
  const lignes = useMemo(() => lignesEquipe(taches, personnes, moi, todayISO()), [taches, personnes, moi]);
  const photo = "h-full w-full rounded-full text-[17px]";
  const prenom = (nom: string) => titleCase(nom).split(" ")[0];
  return (
    <nav aria-label="Équipe et créateurs" className="-mx-4 flex snap-x scroll-px-2 overflow-x-auto px-2 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <Visage visuel={<span className="grid h-full w-full place-items-center rounded-full border border-foreground/15"><Plus className="h-6 w-6 text-foreground" /></span>} nom="Ajouter" etat="Une tâche" onClick={onTache} />
      {agents && alfred && <Visage visuel={<AlfredMark className="h-full w-full rounded-full" />} nom={alfred.nom} etat={alfredEnLigne(alfred.vu_le, new Date()).enLigne ? "En ligne" : "Hors ligne"} onClick={onAlfred} />}
      {lignes.map((l) => (
        <Visage key={l.id} visuel={<CreatorAvatar name={l.nom} className={cn(photo, "bg-surface")} />} nom={prenom(l.nom)} etat={l.retard ? `${l.retard} en retard` : l.enCours ? `${l.enCours} tâche${l.enCours > 1 ? "s" : ""}` : l.freelance ? "Freelance" : "Équipe"} alerte={l.retard > 0} onClick={() => onPersonne(l.id)} />
      ))}
      {createurs.map((c) => (
        <Visage key={c.id} visuel={<CreatorAvatar name={c.nom} photoUrl={c.photo} alt="" className={cn(photo, !c.photo && "bg-surface")} />} nom={prenom(c.nom)} etat={c.enCours ? `${c.enCours} collab${c.enCours > 1 ? "s" : ""}` : "Créateur"} onClick={() => onCreateur(c.id)} />
      ))}
    </nav>
  );
}

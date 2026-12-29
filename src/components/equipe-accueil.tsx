import { useEffect, useMemo, useState } from "react";
import { BlocAccueil } from "@/components/accueil-iphone";
import { useAlfred } from "@/components/alfred-app";
import { AlfredMark } from "@/components/ui/alfred-mark";
import { CreatorAvatar } from "@/components/ui/creator-avatar";
import { ChevronRight, Users } from "@/components/icons";
import { alfredEnLigne } from "@/lib/alfredApp";
import { fmtTime, todayISO } from "@/lib/dates";
import { lignesEquipe, texteAlfred } from "@/lib/equipe";
import { TONE_TEXT } from "@/lib/statusTone";
import { supabase } from "@/lib/supabase";
import type { AvecResponsable, Personne } from "@/lib/todoResponsable";
import { useLiveKey } from "@/lib/useLive";
import { cn } from "@/lib/utils";
import { getCache, setCache } from "@/lib/viewCache";

/*
 * Accueil de l'app iPhone : qui fait quoi (Marc, 29/12/2026). Alfred et les agents d'abord, parce
 * qu'ils attendent un accord pour avancer ; puis chaque personne de l'équipe, son retard en clair.
 * Une ligne ouvre directement la liste concernée. Règles : src/lib/equipe.ts.
 */

/** Propositions des agents qui attendent un accord. null : pas encore lu, ou réservé aux fondateurs. */
function useAccords(actif: boolean): number | null {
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

function Ligne({ visuel, titre, detail, note, alerte, onClick }: { visuel: React.ReactNode; titre: string; detail: string; note?: string; alerte?: boolean; onClick: () => void }) {
  return (
    <button type="button" data-haptic="nav" onClick={onClick} className="flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors active:bg-muted">
      {visuel}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[17px] leading-snug text-foreground">{titre}</span>
        <span className="block truncate text-[15px] leading-snug text-muted-foreground">{detail}</span>
      </span>
      {note && <span className={cn("shrink-0 text-[15px] tabular-nums", alerte ? TONE_TEXT.wait : "text-primary")}>{note}</span>}
      <ChevronRight className="h-[18px] w-[18px] shrink-0 text-foreground/25" strokeWidth={2} aria-hidden />
    </button>
  );
}

export function EquipeAccueil({ taches, personnes, moi, agents, onAgents, onPersonne }: {
  taches: readonly (AvecResponsable & { done?: boolean | null; due?: string | null })[];
  personnes: readonly Personne[];
  moi: string | null;
  /** Fondateur : lui seul voit Alfred et les agents. */
  agents: boolean;
  onAgents: (aValider: boolean) => void;
  onPersonne: (id: string) => void;
}) {
  const { alfred } = useAlfred();
  const accords = useAccords(agents);
  const lignes = useMemo(() => lignesEquipe(taches, personnes, moi, todayISO()), [taches, personnes, moi]);
  const voirAgents = agents && (!!alfred || !!accords);
  if (!voirAgents && !lignes.length) return null;
  const etat = alfred && alfredEnLigne(alfred.vu_le, new Date());
  return (
    <BlocAccueil titre="Équipe">
      <div className="lignes [--retrait:68px]">
        {voirAgents && (
          <Ligne
            visuel={<AlfredMark className="h-10 w-10 shrink-0 rounded-[12px] text-[17px]" />}
            titre={alfred?.nom ?? "Agents"}
            detail={etat ? texteAlfred({ ...etat, passage: alfred.passage, passageLe: alfred.passage_le && fmtTime(alfred.passage_le) }) : "Propositions prêtes"}
            note={accords ? `${accords} à valider` : undefined}
            onClick={() => onAgents(!!accords)}
          />
        )}
        {lignes.map((l) => (
          <Ligne
            key={l.id}
            visuel={l.nom ? <CreatorAvatar name={l.nom} className="h-10 w-10 shrink-0 rounded-[12px] text-[13px]" /> : <Users className="h-6 w-6" />}
            titre={l.nom}
            detail={l.freelance ? `Freelance · ${l.texte}` : l.texte}
            note={l.retard ? `${l.retard} en retard` : undefined}
            alerte
            onClick={() => onPersonne(l.id)}
          />
        ))}
      </div>
    </BlocAccueil>
  );
}

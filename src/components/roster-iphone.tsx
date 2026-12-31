import { useEffect, useMemo, useState } from "react";
import { FenetreFilNouvelles } from "@/components/nouvelles";
import { SwipeRow } from "@/components/mobile/swipe-row";
import { BlocAccueil } from "@/components/accueil-iphone";
import { CheckCircle2, ChevronRight, MessageCircle } from "@/components/icons";
import { CreatorAvatar } from "@/components/ui/creator-avatar";
import { LoadingRows } from "@/components/ui/loading";
import { NewDot } from "@/components/ui/new-dot";
import { nextPoint, norm } from "@/lib/creatorTracking";
import { etatRoster, rangerRoster, TITRE_GROUPE, type EtatRoster } from "@/lib/equipe";
import { rangerNouvelles } from "@/lib/nouvelles";
import { useIsFounder } from "@/lib/useFounder";
import { useNouvelles } from "@/lib/nouvellesDb";
import { requestIntent } from "@/lib/openIntent";
import { TONE_TEXT } from "@/lib/statusTone";
import { alertesCreateur, signalCollabs } from "@/lib/suiviCreateur";
import { useSuiviBlobs, useSuiviSignals } from "@/lib/useSuiviCreateur";
import { cn, titleCase } from "@/lib/utils";

/*
 * Roster de l'app iPhone (Marc, 29/12/2026 : « manager beaucoup de créateurs ») : les créateurs qui
 * ont besoin de l'agence d'abord, avec la raison sous leur nom, les autres ensuite. Mêmes alertes que
 * l'onglet Accompagnement. À droite du doigt : une tâche pour lui ; à gauche : lui écrire.
 */
export type CreateurRoster = { id: string; name: string; photo: string; status: string; nouveau: boolean };

export function RosterIphone({ liste, onOpen }: { liste: CreateurRoster[]; onOpen?: (name: string) => void }) {
  const blobs = useSuiviBlobs();
  const signaux = useSuiviSignals();
  const { liste: nouvelles, lues, relire } = useNouvelles();
  const [ecrire, setEcrire] = useState<string | null>(null);
  // Les groupes dépendent des collabs et des échanges : on les attend (2,5 s au plus), sinon un créateur
  // change de groupe sous les yeux.
  const fondateur = useIsFounder() === true;
  const [assez, setAssez] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setAssez(true), 2500);
    return () => clearTimeout(t);
  }, []);
  const pret = assez || (signaux.collabs !== null && lues && blobs.pret && (!fondateur || signaux.reversements !== null));

  const etats = useMemo(() => {
    const attendent = new Set(rangerNouvelles(nouvelles).filter((f) => f.attend).map((f) => norm(f.creator)));
    const m = new Map<string, EtatRoster>();
    for (const c of liste) {
      const k = norm(c.name);
      m.set(k, etatRoster({
        inactif: c.status === "inactif",
        attend: attendent.has(k),
        alertes: alertesCreateur(c.name, blobs, signaux),
        enCours: signalCollabs(signaux.collabs, c.name, signaux.etapes)?.enCours ?? null,
        prochainPoint: nextPoint(blobs.journal[k]),
      }));
    }
    return m;
  }, [liste, blobs, signaux, nouvelles]);

  // Même hauteur que les groupes (64 px par créateur, plus le titre) : ce qui suit ne bouge pas.
  if (!pret)
    return (
      <div style={{ minHeight: 64 * liste.length + 110 }}>
        <LoadingRows rows={Math.min(Math.max(liste.length, 3), 8)} className="mt-3" />
      </div>
    );

  return (
    <div className="blocs-accueil">
      {rangerRoster(liste, etats).map((g) => (
        <BlocAccueil key={g.groupe} titre={TITRE_GROUPE[g.groupe]} compte={g.lignes.length}>
          <div className="lignes overflow-hidden rounded-[20px] bg-surface [--retrait:72px]">
            {g.lignes.map((c) => {
              const e = etats.get(norm(c.name));
              return (
                <SwipeRow
                  key={c.id}
                  avant={{ key: "tache", label: "Tâche", icon: CheckCircle2, tone: "blue", onClick: () => {
                    requestIntent("todo:new", c.name);
                    window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: "todo" }));
                  } }}
                  actions={[{ key: "ecrire", label: "Écrire", icon: MessageCircle, tone: "gray", onClick: () => setEcrire(c.name) }]}
                >
                  <button type="button" data-haptic="nav" onClick={() => onOpen?.(c.name)} className="flex min-h-16 w-full items-center gap-3 bg-surface px-4 py-2.5 text-left transition-colors active:bg-muted">
                    <CreatorAvatar name={c.name} photoUrl={c.photo} className="h-11 w-11 shrink-0 rounded-[13px]" />
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-1.5">
                        {c.nouveau && <NewDot label="Infos modifiées par le créateur" className="shrink-0" />}
                        <span className="truncate text-[15px] leading-snug text-foreground">{titleCase(c.name)}</span>
                      </span>
                      <span className={cn("block truncate text-[13px] leading-snug", e?.alerte ? TONE_TEXT.wait : "text-muted-foreground")}>{e?.texte}</span>
                    </span>
                    {!!e?.plus && <span aria-label={`et ${e.plus} autre${e.plus > 1 ? "s" : ""}`} className="shrink-0 text-[13px] tabular-nums text-muted-foreground">+{e.plus}</span>}
                    <ChevronRight className="h-[18px] w-[18px] shrink-0 text-foreground/25" strokeWidth={2} aria-hidden />
                  </button>
                </SwipeRow>
              );
            })}
          </div>
        </BlocAccueil>
      ))}
      {ecrire && <FenetreFilNouvelles creator={ecrire} onClose={() => setEcrire(null)} onRepondu={relire} />}
    </div>
  );
}

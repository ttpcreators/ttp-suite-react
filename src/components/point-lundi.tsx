// Point du lundi commun de Marc et Gianni (idée 17 du 13/12/2026), en tête de la page Objectifs.
// « Préparé par Alfred » : sa note du journal des agents, titre « Point du lundi » (fiche
// agents/alfred/fiches/semaine.md), lisible par les comptes fondateurs (Marc et Gianni) ;
// « À se dire » : supabase/functions/_shared/pointLundi.ts, les mêmes règles que l'outil
// `tableau_lundi` d'Alfred ; « Sujets du point » : le fil de commentaires du lundi.
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAppState } from "@/lib/appState";
import { fmtDay, fmtDayTime } from "@/lib/dates";
import { HelpTip } from "@/components/ui/help-tip";
import { FilCommentaires } from "@/components/comment-thread";
import { cibleLundi } from "../../supabase/functions/_shared/commentaires.ts";
import { TITRE_NOTE_ALFRED, lundiDuPoint, plusJours, pointLundi } from "../../supabase/functions/_shared/pointLundi.ts";
import { GroupeChiffres, LigneChiffre } from "@/components/ui/lignes-chiffres";
import { LogoMarque } from "@/components/ui/logo-marque";
import { useIsPhone } from "@/lib/iosUi";
import { TexteRepliable } from "@/components/ui/texte-repliable";

const maintenantMs = () => Date.now();

type Ligne = { cle: string; titre: string; detail: string };

function Bloc({ titre, lignes, vide }: { titre: string; lignes: Ligne[]; vide: string }) {
  return (
    <div className="mt-3">
      <div className="text-[12px] font-medium text-muted-foreground">{titre}</div>
      {lignes.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">{vide}</p>
      ) : (
        <ul className="mt-1 flex flex-col gap-1">
          {lignes.map((l) => (
            <li key={l.cle} className="text-[13px] leading-snug text-foreground">
              <span className="font-semibold">{l.titre}</span>
              {l.detail && <span className="text-muted-foreground"> · {l.detail}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function PointLundi() {
  const telephone = useIsPhone();
  const { data: relais } = useAppState((s) => s.prospectRelais);
  const { data: issues } = useAppState((s) => s.prospectIssue);
  const { data: perte } = useAppState((s) => s.prospectPerte);
  const lundi = useMemo(() => lundiDuPoint(maintenantMs()), []);
  const point = useMemo(
    () => pointLundi({ prospectRelais: relais, prospectIssue: issues, prospectPerte: perte }, maintenantMs()),
    [relais, issues, perte],
  );
  // undefined : en cours de lecture ; null : Alfred n'a pas encore noté son point.
  const [note, setNote] = useState<{ at: string; detail: string } | null | undefined>(undefined);

  useEffect(() => {
    let vivant = true;
    void supabase
      .schema("agent")
      .from("journal")
      .select("cree_le, detail")
      .ilike("action", `${TITRE_NOTE_ALFRED}%`)
      .gte("cree_le", `${plusJours(lundi, -2)}T00:00:00Z`)
      .order("cree_le", { ascending: false })
      .limit(1)
      .then(({ data, error }) => {
        if (!vivant) return;
        const r = !error && Array.isArray(data) ? (data[0] as { cree_le?: string; detail?: string | null } | undefined) : undefined;
        setNote(r?.detail && r.cree_le ? { at: r.cree_le, detail: r.detail } : null);
      });
    return () => {
      vivant = false;
    };
  }, [lundi]);

  const jourDuPoint = fmtDay(`${lundi}T12:00:00`);
  const depuis = fmtDay(`${point.depuis}T12:00:00`);
  if (telephone) {
    const groupes = [
      { titre: "À closer", lignes: point.aCloser.map((r) => ({ cle: r.id, titre: r.brand, detail: [r.par && `Passée par ${r.par}`, r.note].filter(Boolean).join(" · ") })) },
      { titre: "Signés cette semaine", lignes: point.signes.map((d) => ({ cle: d.id, titre: d.brand, detail: [fmtDay(d.at), d.par].filter(Boolean).join(" · ") })) },
      { titre: "Perdus cette semaine", lignes: point.perdus.map((d) => ({ cle: d.id, titre: d.brand, detail: [d.raison || "Raison pas notée", d.detail].filter(Boolean).join(" · ") })) },
    ].filter((g) => g.lignes.length > 0);
    return (
      <>
        <section data-cote="long" className="tuile-verre rounded-[24px] p-4">
          <p className="text-[13px] leading-snug text-muted-foreground">Préparé par Alfred</p>
          {note ? (
            <TexteRepliable className="mt-1 text-[16px] leading-snug text-foreground">{note.detail}</TexteRepliable>
          ) : (
            <p className="mt-1 text-[16px] leading-snug text-foreground">{note === undefined ? "Chargement…" : "Sa note arrive lundi matin."}</p>
          )}
        </section>
        {groupes.map((g) => (
          <GroupeChiffres key={g.titre} titre={g.titre} retrait="68px">
            {g.lignes.map((l) => <LigneChiffre key={l.cle} avant={<LogoMarque marque={l.titre} className="h-10 w-10 shrink-0 rounded-[12px]" />} titre={l.titre} detail={l.detail} />)}
          </GroupeChiffres>
        ))}
        <FilCommentaires cible={cibleLundi(lundi)} titre={`Point du lundi ${jourDuPoint}`} label="Sujets du point" vide="Aucun sujet pour l'instant." />
      </>
    );
  }
  return (
    <section className="rounded-[24px] bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <h2 className="text-[17px] font-semibold text-foreground">Point du lundi</h2>
          <HelpTip title="Point du lundi">
            Le point commun de Marc et Gianni. Alfred note le sien le lundi matin. « À se dire » se remplit tout seul avec les marques à closer et les deals de la semaine. Chacun ajoute ses sujets dans le fil, avec @Marc ou @Gianni pour prévenir l'autre.
          </HelpTip>
        </div>
        <span className="text-[12px] text-muted-foreground">Lundi {jourDuPoint}</span>
      </div>
      <div className="mt-4 rounded-[22px] border border-border p-4">
        <div className="text-[13px] font-semibold text-foreground">Préparé par Alfred</div>
        {note === undefined ? (
          <p className="mt-1 text-[12px] text-muted-foreground">Chargement…</p>
        ) : note ? (
          <>
            <TexteRepliable className="mt-1 text-[13px] leading-relaxed text-foreground">{note.detail}</TexteRepliable>
            <p className="mt-1 text-[11px] text-muted-foreground">Noté le {fmtDayTime(note.at)}</p>
          </>
        ) : (
          <p className="mt-1 text-[12px] text-muted-foreground">Alfred le note le lundi matin, avant le point.</p>
        )}
      </div>
      <div className="mt-3 grid grid-cols-1 items-start gap-3 md:grid-cols-2">
        <div className="rounded-[22px] border border-border p-4">
          <div className="text-[13px] font-semibold text-foreground">À se dire</div>
          <Bloc
            titre="À closer"
            vide="Aucune marque en attente."
            lignes={point.aCloser.map((r) => ({ cle: r.id, titre: r.brand, detail: [r.par && `passée par ${r.par}`, r.note].filter(Boolean).join(" · ") }))}
          />
          <Bloc
            titre={`Signés depuis le ${depuis}`}
            vide="Aucun."
            lignes={point.signes.map((d) => ({ cle: d.id, titre: d.brand, detail: [fmtDay(d.at), d.par].filter(Boolean).join(" · ") }))}
          />
          <Bloc
            titre={`Perdus depuis le ${depuis}`}
            vide="Aucun."
            lignes={point.perdus.map((d) => ({ cle: d.id, titre: d.brand, detail: [d.raison || "raison pas notée", d.detail].filter(Boolean).join(" · ") }))}
          />
        </div>
        <FilCommentaires cible={cibleLundi(lundi)} titre={`Point du lundi ${jourDuPoint}`} label="Sujets du point" vide="Aucun sujet pour l'instant." />
      </div>
    </section>
  );
}

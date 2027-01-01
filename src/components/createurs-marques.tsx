// Quel créateur intéresse les marques (demande de Marc, 1er janvier 2027), page Objectifs : marques
// contactées, vraies réponses, négociations et collabs, créateur par créateur, sur 90 jours.
// Une seule lecture, la fonction SQL `mails_par_createur` ; le calcul est celui d'Alfred
// (supabase/functions/_shared/mailsParCreateur.ts, outil `taux_reponse`).
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { GroupeChiffres, LigneChiffre } from "@/components/ui/lignes-chiffres";
import { HelpTip } from "@/components/ui/help-tip";
import { LoadingRows } from "@/components/ui/loading";
import { cn } from "@/lib/utils";
import { JOURS_POUR_REPONDRE, MINI_POUR_JUGER, aRetenir, bilanParCreateur, nomCourt, type Bilan, type Brut } from "../../supabase/functions/_shared/mailsParCreateur.ts";

const JOURS = 90;
const TITRE = "Quel créateur intéresse les marques";
const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

function Aide() {
  return (
    <>
      Les marques à qui on a proposé chaque créateur depuis {JOURS} jours, d'après l'objet de nos mails. Les réponses automatiques ne comptent pas.
      Le taux porte sur les mails partis il y a {JOURS_POUR_REPONDRE} jours ou plus, à partir de {MINI_POUR_JUGER} marques. Les collabs sont toutes celles de la période, même sans mail de notre part.
    </>
  );
}

export function CreateursMarques({ telephone }: { telephone?: boolean }) {
  // undefined : en cours de lecture ; null : illisible.
  const [bilan, setBilan] = useState<Bilan | null | undefined>(undefined);
  useEffect(() => {
    let vivant = true;
    void supabase.rpc("mails_par_createur", { p_jours: JOURS }).then(({ data, error }) => {
      if (vivant) setBilan(error || !data ? null : bilanParCreateur(data as Brut));
    });
    return () => {
      vivant = false;
    };
  }, []);

  const noms = bilan?.lignes.map((l) => l.nom) ?? [];
  const vide = !bilan?.lignes.some((l) => l.contactees);
  const retenir = bilan && !vide ? aRetenir(bilan) : [];
  const phrases = retenir.length > 0 && (
    <ul className="flex flex-col gap-1 text-[13px] leading-snug text-muted-foreground">
      {retenir.map((t) => <li key={t}>{t}</li>)}
    </ul>
  );

  if (telephone) {
    if (bilan === undefined) return <LoadingRows label="Chargement" />;
    if (!bilan || vide) return <p className="px-1 text-[15px] text-muted-foreground">{bilan ? `Aucun créateur proposé à une marque depuis ${JOURS} jours.` : "Tableau illisible pour l'instant, réessaie plus tard."}</p>;
    return (
      <>
        {phrases}
        <GroupeChiffres titre={`${JOURS} derniers jours`} aide={<Aide />}>
          {bilan.lignes.map((l) => (
            <LigneChiffre
              key={l.nom}
              titre={nomCourt(l.nom, noms)}
              valeur={l.taux === null ? undefined : `${l.taux} %`}
              detail={l.contactees ? `${pluriel(l.contactees, "marque")}, ${pluriel(l.reponses, "réponse")}` : "Aucun mail à son nom"}
              sous={pluriel(l.collabs, "collab")}
            />
          ))}
        </GroupeChiffres>
      </>
    );
  }

  // Ordinateur : rien à dire (pas de mail, ou pas lisible), pas de carte vide.
  if (bilan === null || (bilan && vide)) return null;
  return (
    <section className="rounded-[24px] bg-surface p-5">
      <h2 className="flex items-center gap-1.5 text-[16px] font-semibold text-foreground">
        {TITRE}
        <HelpTip title={TITRE}><Aide /></HelpTip>
      </h2>
      {bilan === undefined ? <div className="mt-3"><LoadingRows label="Chargement" /></div> : (
        <>
          {phrases && <div className="mt-2">{phrases}</div>}
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-[13px] tabular-nums">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  {["Créateur", "Marques contactées", "Mails envoyés", "Réponses", "Taux de réponse", "En négociation", "Collabs"].map((t, i) => (
                    <th key={t} scope="col" className={cn("whitespace-nowrap py-2.5 font-normal", i ? "pl-4 text-right" : "text-left")}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {bilan.lignes.map((l) => (
                  <tr key={l.nom} className="border-b border-border last:border-0">
                    <th scope="row" className="whitespace-nowrap py-2.5 text-left font-medium text-foreground">{nomCourt(l.nom, noms)}</th>
                    {[l.contactees, l.mails, l.reponses, l.taux === null ? (l.contactees ? "trop tôt" : "") : `${l.taux} %`, l.discussions, l.collabs].map((v, i) => (
                      <td key={i} className={cn("whitespace-nowrap py-2.5 pl-4 text-right", v === 0 || v === "trop tôt" ? "text-faint" : i === 3 || i === 5 ? "font-medium text-foreground" : "text-muted-foreground")}>{v}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

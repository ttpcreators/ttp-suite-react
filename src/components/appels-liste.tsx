/**
 * Les résumés des appels de Marc, pour Marc et Gianni seulement : la liste de la page « Appels », et le bloc
 * des fiches créateur et contact. La base ne les donne qu'à ces deux comptes (src/lib/appelsDb.ts).
 */
import { useState } from "react";
import { Accordeon } from "@/components/ui/accordeon";
import { HelpTip } from "@/components/ui/help-tip";
import { StatusPill } from "@/components/ui/status-pill";
import { fmtDay } from "@/lib/dates";
import { useAppels } from "@/lib/appelsDb";
import { useRestrictedViews } from "@/lib/restrictedViews";
import { appelsDeLaMarque, type Appel } from "../../supabase/functions/_shared/appels.ts";

/** Lignes montrées d'abord : les autres s'ouvrent par « Voir plus ». */
const PAR_PAGE = 30;
const PLUS = "inline-flex min-h-11 items-center self-center rounded-full bg-field px-4 text-[14px] font-semibold text-foreground transition-colors hover:bg-rowhover sm:min-h-9";

function Partie({ titre, lignes }: { titre: string; lignes: { cle: string; avant?: string; texte: string }[] }) {
  if (!lignes.length) return null;
  return (
    <div>
      <h4 className="mb-1 text-[13px] font-semibold text-foreground">{titre}</h4>
      <ul className="flex flex-col gap-1.5">
        {lignes.map((l) => (
          <li key={l.cle} className="flex gap-2 [overflow-wrap:anywhere]">
            {l.avant && <span className="shrink-0 tabular-nums text-foreground">{l.avant}</span>}
            <span className="min-w-0">{l.texte}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Contenu({ a }: { a: Appel }) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[13px]">{[a.heure, a.duree_min ? `${a.duree_min} min` : "", a.marque && a.marque !== a.contact ? a.marque : ""].filter(Boolean).join(" · ")}</p>
      {a.partiel && <p className="text-foreground">Une partie de cet appel manque.</p>}
      <p className="whitespace-pre-line text-foreground [overflow-wrap:anywhere]">{a.resume}</p>
      <Partie titre="Promis" lignes={a.promesses.map((p, i) => ({ cle: `${i}`, avant: p.qui, texte: `${p.quoi}${p.pour ? ` (${p.pour})` : ""}` }))} />
      <Partie titre="Moments clés" lignes={a.moments.map((m, i) => ({ cle: `${i}`, avant: m.a, texte: m.texte }))} />
      <Partie titre="À vérifier" lignes={a.a_verifier.map((x, i) => ({ cle: `${i}`, texte: x }))} />
    </div>
  );
}

export function ListeAppels({ appels, max = PAR_PAGE }: { appels: Appel[]; max?: number }) {
  const [montres, setMontres] = useState(max);
  return (
    <div className="flex flex-col gap-3">
      <Accordeon lignes={appels.slice(0, montres).map((a) => ({
        cle: a.id,
        titre: <span className="block truncate">{a.contact}</span>,
        droite: <span className="flex items-center gap-2">{a.partiel && <StatusPill tone="wait">Incomplet</StatusPill>}{fmtDay(a.jour)}</span>,
        contenu: <Contenu a={a} />,
      }))} />
      {appels.length > montres && <button type="button" className={PLUS} onClick={() => setMontres((n) => n + PAR_PAGE)}>Voir plus</button>}
    </div>
  );
}

/** Le bloc d'une fiche. Aucun appel, ou pas le droit : rien ne s'affiche. */
export function AppelsFiche({ creatorId, marque }: { creatorId?: string; marque?: { nom: string | null; contacts: string[] } }) {
  const lit = !useRestrictedViews().includes("appels");
  const { appels } = useAppels(lit, creatorId);
  const siens = marque ? appelsDeLaMarque(appels, marque.nom, marque.contacts) : appels;
  if (!lit || !siens.length) return null;
  return (
    <section aria-label="Appels" className="flex flex-col gap-3">
      <div className="flex min-h-9 items-center gap-1.5">
        <h2 className="text-[17px] font-medium leading-tight text-foreground">Appels</h2>
        <HelpTip title="Appels"><p>Seuls Marc et Gianni les voient. N'en parle jamais par écrit à la personne.</p></HelpTip>
      </div>
      <ListeAppels appels={siens} max={5} />
    </section>
  );
}

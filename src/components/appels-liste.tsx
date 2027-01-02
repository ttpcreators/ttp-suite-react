/**
 * Les appels de Marc, compte rendu et texte, pour Marc et Gianni seulement : la liste de la page « Appels », et le bloc
 * des fiches créateur et contact. La base ne les donne qu'à ces deux comptes (src/lib/appelsDb.ts).
 */
import { useEffect, useRef, useState } from "react";
import { Overlay } from "@/components/mobile/ios-sheet";
import { Accordeon } from "@/components/ui/accordeon";
import { HelpTip } from "@/components/ui/help-tip";
import { ListeLongue } from "@/components/ui/liste-longue";
import { LoadingRows } from "@/components/ui/loading";
import { PillSearch } from "@/components/ui/pill-search";
import { StatusPill } from "@/components/ui/status-pill";
import { TexteRepliable } from "@/components/ui/texte-repliable";
import { toast } from "@/components/ui/toast";
import { TitreFeuille } from "@/components/ui/titre-feuille";
import { fmtDay } from "@/lib/dates";
import { useAppels, useNotesAppels, useTexteAppel, type NoteAppel } from "@/lib/appelsDb";
import { matchWords } from "@/lib/search";
import { useRestrictedViews } from "@/lib/restrictedViews";
import { appelsDeLaMarque, compteRendu, LIEUX, parolesDe, type Appel, type Point } from "../../supabase/functions/_shared/appels.ts";

/** Lignes montrées d'abord : les autres s'ouvrent par « Voir plus ». */
const PAR_PAGE = 30;
const PLUS = "inline-flex min-h-11 items-center self-center rounded-full bg-field px-4 text-[14px] font-semibold text-foreground transition-colors hover:bg-rowhover sm:min-h-9";

type Ligne = { cle: string; texte: string; a?: string; sous?: string };
/** Une partie du compte rendu : chaque point, son moment dans l'appel, et dessous qui et pour quand, ou l'endroit où c'est rangé. */
function Partie({ titre, lignes }: { titre: string; lignes: Ligne[] }) {
  if (!lignes.length) return null;
  return (
    <div>
      <h4 className="mb-1.5 text-[13px] font-semibold text-foreground">{titre}</h4>
      <ul className="flex flex-col gap-2">
        {lignes.map((l) => (
          <li key={l.cle} className="flex items-baseline gap-3 [overflow-wrap:anywhere]">
            <span className="min-w-0 flex-1 text-foreground">
              {l.texte}
              {l.sous && <span className="block text-[13px] text-muted-foreground">{l.sous}</span>}
            </span>
            {l.a && <span className="shrink-0 text-[13px] tabular-nums text-muted-foreground">{l.a}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
const points = (l: readonly Point[]): Ligne[] => l.map((p, i) => ({ cle: `${i}`, a: p.a, texte: p.texte, sous: p.ou && LIEUX[p.ou] }));

const BOUTON = "inline-flex min-h-11 items-center rounded-full bg-primary px-4 text-[14px] font-medium text-primary-foreground transition-opacity hover:opacity-90 sm:min-h-9";
const SECOND = "inline-flex min-h-11 items-center rounded-full bg-field px-4 text-[14px] font-medium text-foreground transition-colors hover:bg-rowhover sm:min-h-9";
const DETAIL = (a: Appel) => [fmtDay(a.jour), a.heure, a.duree_min ? `${a.duree_min} min` : ""].filter(Boolean).join(" · ");
const majuscule = (s: string) => s.replace(/^./, (c) => c.toUpperCase());

/** Le texte entier : chaque phrase avec son moment et qui parle. Chargé à l'ouverture, jamais gardé sur l'appareil. */
function TexteEntier({ a, manque, onClose }: { a: Appel; manque: string | null; onClose: () => void }) {
  const { etat, paroles, brut } = useTexteAppel(a.id);
  const [mots, setMots] = useState("");
  const visibles = mots.trim() ? paroles.filter((p) => matchWords(mots, p.qui, p.dit, p.a)) : paroles;
  return (
    <Overlay onClose={onClose} label={`Texte de l'appel, ${a.contact}`} className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div onClick={(e) => e.stopPropagation()} className="bg-panel md:max-h-[85vh] md:w-full md:max-w-2xl md:overflow-y-auto md:rounded-[20px] md:border md:border-border md:shadow-card">
        <div className="sticky top-0 z-10 flex items-start justify-between gap-5 bg-panel px-4 pb-2 pt-7 md:px-5 md:pt-5">
          <div className="min-w-0 flex-1">
            <TitreFeuille>{a.contact}</TitreFeuille>
            <p className="mt-1 text-[13px] text-muted-foreground">{DETAIL(a)}</p>
          </div>
          <button type="button" onClick={onClose} className="min-h-9 text-[17px] font-medium text-primary md:text-[14px]">OK</button>
        </div>
        <div className="flex flex-col gap-4 px-4 pb-6 pt-2 md:px-5">
          {manque && <Manque texte={manque} />}
          {etat === "lecture" && <LoadingRows label="Chargement" />}
          {etat === "erreur" && <p className="text-[14px] text-muted-foreground">Lecture impossible. Vérifie ta connexion, puis rouvre le texte.</p>}
          {etat === "ok" && !brut && <p className="text-[14px] text-muted-foreground">Le texte n'est pas encore arrivé.</p>}
          {paroles.length > 20 && <PillSearch value={mots} onChange={setMots} placeholder="Chercher dans cet appel" />}
          {etat === "ok" && !!brut && !paroles.length && <p className="whitespace-pre-line text-[15px] leading-relaxed text-foreground [overflow-wrap:anywhere]">{brut}</p>}
          {!!paroles.length && !visibles.length && <p className="text-[14px] text-muted-foreground">Aucun résultat</p>}
          {!!visibles.length && (
            <ul>
              <ListeLongue
                id={`appel:${a.id}:${mots.trim()}`}
                lignes={visibles}
                ligne={58}
                rendre={(p, i) => (
                  <li key={`${p.a}:${i}`} className="pb-3.5 text-[15px] leading-relaxed text-foreground [overflow-wrap:anywhere]">
                    <span className="block text-[13px] text-muted-foreground"><span className="tabular-nums">{p.a}</span> · {p.qui}</span>
                    {p.dit}
                  </li>
                )}
              />
            </ul>
          )}
        </div>
      </div>
    </Overlay>
  );
}

/** Une voix manque : dit avant tout le reste, pour ne pas prendre ce que Marc propose pour l'avis de l'autre. */
function Manque({ texte }: { texte: string }) {
  return <p className="text-[14px] font-medium text-foreground">{majuscule(texte)}.</p>;
}

type Ajouts = { note?: NoteAppel; passages?: string[] };
function Contenu({ a, note, passages, onTexte }: { a: Appel; onTexte: () => void } & Ajouts) {
  const manque = note?.manque ?? (a.partiel ? "Une partie de cet appel manque" : null);
  const pistes = (["createur", "marc", "autre"] as const).map((de) => ({ de, noms: a.pistes.filter((p) => p.de === de).map((p) => p.marque) })).filter((x) => x.noms.length);
  const copier = () => navigator.clipboard.writeText(compteRendu(a, note?.manque ?? null)).then(() => toast("Compte rendu copié ✓"), () => toast("Copie impossible"));
  return (
    <div className="flex flex-col gap-4">
      {manque && <Manque texte={manque} />}
      <p className="text-[13px]">{[a.type === "interne" ? "Interne" : "", a.heure, a.duree_min ? `${a.duree_min} min` : "", a.marque && a.marque !== a.contact ? a.marque : "", a.presents ?? ""].filter(Boolean).join(" · ")}</p>
      {!!passages?.length && <Partie titre="Dans le texte" lignes={parolesDe(passages.join("\n")).map((p, i) => ({ cle: `${i}`, a: p.a, texte: p.dit, sous: p.qui }))} />}
      <TexteRepliable lignes={12} className="whitespace-pre-line text-foreground [overflow-wrap:anywhere]">{a.resume}</TexteRepliable>
      <Partie titre="Décidé" lignes={points(a.decide)} />
      <Partie titre="À faire" lignes={a.promesses.map((p, i) => ({ cle: `${i}`, a: p.a, texte: majuscule(p.quoi), sous: [p.qui, p.pour].filter(Boolean).join(" · ") }))} />
      <Partie titre="À savoir" lignes={points(a.a_savoir)} />
      <Partie titre="Pas tranché" lignes={points(a.pas_tranche)} />
      <Partie titre="À vérifier" lignes={points(a.a_verifier)} />
      {pistes.map((x) => <Partie key={x.de} titre={MARQUES[x.de]} lignes={[{ cle: x.de, texte: x.noms.join(", ") }]} />)}
      {a.ensuite && <Partie titre="La suite" lignes={[{ cle: "s", texte: a.ensuite }]} />}
      <div className="flex flex-wrap gap-2">
        {note && <button type="button" className={BOUTON} onClick={onTexte}>Lire le texte</button>}
        <button type="button" className={SECOND} onClick={copier}>Copier</button>
      </div>
      {note?.debrief && (
        <div>
          <h4 className="mb-1 text-[13px] font-semibold text-foreground">Le débrief de Marc</h4>
          <TexteRepliable className="whitespace-pre-line [overflow-wrap:anywhere]">{note.debrief}</TexteRepliable>
        </div>
      )}
    </div>
  );
}
const MARQUES = { createur: "Marques voulues par le créateur", marc: "Marques suggérées par Marc", autre: "Autres marques citées" } as const;

/** `ouvrir` : l'appel visé par un lien ; il s'ouvre, même loin dans la liste. `passages` : les phrases trouvées par la recherche. */
export function ListeAppels({ appels, max = PAR_PAGE, ouvrir = null, passages }: { appels: Appel[]; max?: number; ouvrir?: string | null; passages?: ReadonlyMap<string, string[]> }) {
  const [montres, setMontres] = useState(max);
  const [lu, setLu] = useState<string | null>(null);
  const notes = useNotesAppels(true);
  const place = ouvrir ? appels.findIndex((a) => a.id === ouvrir) : -1;
  const nb = Math.max(montres, place + 1);
  const liste = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (place >= 0) liste.current?.querySelector(`[aria-controls$="-${ouvrir}"]`)?.scrollIntoView({ block: "center" });
  }, [ouvrir, place]);
  const appel = lu ? appels.find((a) => a.id === lu) : undefined;
  return (
    <div ref={liste} className="flex flex-col gap-3">
      <Accordeon ouvrir={place >= 0 ? ouvrir : null} lignes={appels.slice(0, nb).map((a) => {
        const note = notes.get(a.id), trouve = passages?.get(a.id);
        return {
          cle: a.id,
          titre: <><span className="block truncate">{a.contact}</span>{!!trouve?.length && <span className="block truncate text-[13px] text-muted-foreground">{parolesDe(trouve[0])[0]?.dit ?? trouve[0]}</span>}</>,
          droite: <span className="flex items-center gap-2">{(a.partiel || note?.manque) && <StatusPill tone="wait">Incomplet</StatusPill>}{fmtDay(a.jour)}</span>,
          contenu: <Contenu a={a} note={note} passages={trouve} onTexte={() => setLu(a.id)} />,
        };
      })} />
      {appels.length > nb && <button type="button" className={PLUS} onClick={() => setMontres(nb + PAR_PAGE)}>Voir plus</button>}
      {appel && <TexteEntier a={appel} manque={notes.get(appel.id)?.manque ?? null} onClose={() => setLu(null)} />}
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

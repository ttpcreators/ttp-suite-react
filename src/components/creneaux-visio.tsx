/**
 * « Créneaux » (Planning) : les heures où une marque peut réserver une visio avec Marc sur /rdv/ (demandes de Marc,
 * 2 janv. 2027). Une heure se touche pour l'ouvrir ou la fermer ; celles d'un rendez-vous déjà pris ou de
 * l'entraînement sont fermées d'office. Mêmes règles que la page publique : supabase/functions/_shared/rdv.ts.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { IosSwitch } from "@/components/mobile/ios-shell";
import { HelpTip } from "@/components/ui/help-tip";
import { Picker } from "@/components/ui/form";
import { toast } from "@/components/ui/toast";
import { updateAppStateKey, useAppState } from "@/lib/appState";
import { supabase, SUPABASE_URL } from "@/lib/supabase";
import { useLiveKey } from "@/lib/useLive";
import { cn } from "@/lib/utils";
import {
  RDV_KEY, RDV_LISTES, RDV_URL, basculerHeure, basculerJour, creneauxLibres, heuresDuJour, joursOuverts, lireRdv, occupeDepuisApp, reglageRdv,
  type Case, type Indispo, type Plage, type RdvApp, type RdvConfig,
} from "../../supabase/functions/_shared/rdv.ts";

const JOURS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
const CARTE = "rounded-[20px] border border-border bg-surface p-4 shadow-card sm:p-5";
const TITRE = "text-[17px] font-medium leading-tight text-foreground";
const HEURE = "h-11 min-w-0 rounded-xl bg-field px-2.5 text-[15px] tabular-nums text-foreground sm:h-9 sm:text-[13px]";
const SECOND = "inline-flex min-h-11 items-center justify-center rounded-full bg-field px-4 text-[14px] font-medium text-foreground transition-colors hover:bg-rowhover active:bg-muted sm:min-h-9 sm:text-[13px]";
const MOT: Record<Case["etat"], string> = { libre: "Libre", ferme: "Fermé", pris: "Déjà pris", indispo: "Bloqué", ferie: "Férié", tot: "Trop tôt" };

const dire = (h: string) => h.replace(":00", " h").replace(":", " h ").replace(/^0/, "");
const nomDuJour = (jour: string, o: Intl.DateTimeFormatOptions) => new Date(`${jour}T12:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC", ...o });
type Rdv = RdvApp & { title: string | null };

/** Les rendez-vous à venir du Planning : ceux qui ferment une heure, avec leur titre. */
function useRdvs(jusque: string): Rdv[] | null {
  const [rdvs, setRdvs] = useState<Rdv[] | null>(null);
  const live = useLiveKey();
  useEffect(() => {
    let vif = true;
    const hier = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    void supabase.from("events").select("date,time,type,interne,source,who,title").gte("date", hier).lte("date", jusque).or("deleted.is.null,deleted.eq.false").limit(1000)
      .then(({ data, error }) => { if (vif && !error) setRdvs((data ?? []) as Rdv[]); });
    return () => { vif = false; };
  }, [jusque, live]);
  return rdvs;
}

/**
 * Ce que la page publique propose vraiment (elle lit Google Agenda, avec la durée exacte de chaque rendez-vous).
 * Null : pas de réseau, ou la fonction en ligne ne connaît pas encore ces règles (`regles`).
 */
function useProposes(version: number, c: RdvConfig): { heures: ReadonlySet<string>; c: RdvConfig } | null {
  const [lu, setLu] = useState<{ heures: ReadonlySet<string>; c: RdvConfig } | null>(null);
  const live = useLiveKey();
  useEffect(() => {
    if (!version) return; // réglage pas encore lu
    let vif = true;
    void fetch(`${SUPABASE_URL}/functions/v1/rdv`).then((r) => r.json()).then((d: { regles?: number; jours?: { jour: string; heures: string[] }[] }) => {
      if (vif) setLu(d?.regles === 2 && Array.isArray(d.jours) ? { heures: new Set(d.jours.flatMap((j) => j.heures.map((h) => `${j.jour}T${h}`))), c } : null);
    }, () => { if (vif) setLu(null); });
    return () => { vif = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `c` : le réglage du moment de la lecture
  }, [version, live]);
  return lu;
}

export function CreneauxVisio() {
  const { data: garde, loading, error } = useAppState(reglageRdv);
  const [local, setLocal] = useState<RdvConfig | null>(null);
  const [version, setVersion] = useState(0); // une écriture de plus : la page publique est relue
  const file = useRef<Promise<unknown>>(Promise.resolve());
  const enCours = useRef(0);
  const sur = useRef<RdvConfig | null>(null); // la dernière valeur enregistrée
  const c = useMemo(() => local ?? garde ?? lireRdv(null), [local, garde]);
  // Le réglage relu en base remplace la copie gardée depuis le dernier toucher : un autre appareil a pu le changer.
  useEffect(() => { if (!enCours.current) setLocal(null); }, [garde]);

  /** Chaque toucher s'affiche tout de suite, puis s'écrit à son tour, sur la valeur à jour. */
  const changer = (f: (x: RdvConfig) => RdvConfig) => {
    setLocal(f(c));
    enCours.current++;
    file.current = file.current.then(async () => {
      const r = await updateAppStateKey<RdvConfig>(RDV_KEY, (v, s) => f(reglageRdv({ ...s, [RDV_KEY]: v }))).catch(() => ({ etat: "erreur" as const }));
      if (r.etat === "erreur") toast("Pas enregistré. Réessaie.");
      if (r.etat === "ok") {
        sur.current = r.valeur;
        const { indispos, fermes, ouverts } = r.valeur;
        await updateAppStateKey(RDV_LISTES, () => ({ indispos, fermes, ouverts })).catch(() => null);
      }
      // Un toucher raté dans une série : on montre ce que la base a vraiment gardé.
      if (--enCours.current === 0) { setLocal(sur.current); setVersion((n) => n + 1); }
    });
  };

  // Pas encore lu, ou pas lu du tout : jamais les réglages par défaut, un toucher les enregistrerait.
  if (!garde && !local) return <p className="px-1 py-8 text-center text-[14px] text-muted-foreground">{loading ? "Chargement…" : error ? "Réglages pas lus. Réessaie dans un instant." : ""}</p>;
  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Page de réservation" className={cn(CARTE, "flex flex-col gap-3")}>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className={TITRE}>Réservation en ligne</h2>
            <p className="mt-0.5 text-[14px] text-muted-foreground">{c.actif ? "Ouverte. Chaque appel prend 1 h dans ton agenda." : "Fermée : personne ne peut réserver."}</p>
          </div>
          <IosSwitch checked={c.actif} onChange={(actif) => changer((x) => ({ ...x, actif }))} label="Réservation en ligne" />
        </div>
        <div className="flex flex-wrap gap-2">
          {[["Copier le lien", RDV_URL, "Copier le lien de la page"], ["En anglais", `${RDV_URL}?l=en`, "Copier le lien de la page en anglais"]].map(([nom, lien, dit]) => (
            <button key={nom} type="button" aria-label={dit} title={dit} className={SECOND} onClick={() => void navigator.clipboard.writeText(lien).then(() => toast("Lien copié ✓"), () => toast("Copie impossible"))}>{nom}</button>
          ))}
          <a href={RDV_URL} target="_blank" rel="noreferrer" aria-label="Voir la page de réservation" className={SECOND}>Voir</a>
        </div>
      </section>
      <ProchainsJours c={c} changer={changer} version={loading ? 0 : version + 1} />
      <Semaine c={c} changer={changer} />
      <Bloques c={c} changer={changer} />
    </div>
  );
}

type Props = { c: RdvConfig; changer: (f: (x: RdvConfig) => RdvConfig) => void };
/** Change une ligne, ou la retire (`null`). Trouvée par son contenu : un autre appareil a pu en ajouter ou en retirer. Deux lignes pareilles : une seule bouge. */
const ligne = <T,>(liste: T[], cible: T, patch: Partial<T> | null): T[] => {
  const n = liste.findIndex((p) => JSON.stringify(p) === JSON.stringify(cible));
  return patch ? liste.map((p, i) => (i === n ? { ...p, ...patch } : p)) : liste.filter((_, i) => i !== n);
};

/** Les jours en rang, le nombre d'heures libres dessous, puis les heures du jour choisi. */
function ProchainsJours({ c, changer, version }: Props & { version: number }) {
  const live = useLiveKey();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => setNow(new Date()), [live]); // l'écran resté ouvert depuis hier
  const jours = useMemo(() => joursOuverts(c, now), [c, now]);
  const rdvs = useRdvs(jours[jours.length - 1]);
  const lu = useProposes(version, c);
  const proposes = lu?.heures;
  // Fermées à la main, maintenant ou quand la page a été lue : elle ne peut rien en dire.
  const aLaMain = useMemo(() => new Set([...c.fermes, ...(lu?.c.fermes ?? [])]), [c.fermes, lu]);
  // Une journée entière du Planning ne ferme rien quand la page propose des heures ce jour-là : Google la dit libre.
  const occupe = useMemo(() => occupeDepuisApp((rdvs ?? []).filter((r) => /^\d/.test((r.time ?? "").trim()) || !proposes || ![...proposes, ...aLaMain].some((x) => x.startsWith(r.date ?? "?")))), [rdvs, proposes, aLaMain]);
  // Les heures libres ici au moment où la page a été lue : une heure ouverte depuis n'y est pas encore.
  const alors = useMemo(() => new Set(lu ? creneauxLibres(lu.c, now, occupe).map((x) => `${x.jour}T${x.heure}`) : []), [lu, now, occupe]);
  const parJour = useMemo(() => new Map(jours.map((jour) => [jour, heuresDuJour(c, now, occupe, jour).map((h, i): Case => {
    const cle = `${jour}T${h.heure}`;
    if (!c.actif || !proposes) return h;
    // Libre ici, pas proposée en ligne : Google Agenda y voit un rendez-vous plus long.
    if (h.etat === "libre" && alors.has(cle) && !proposes.has(cle)) return { ...h, etat: "pris" };
    // Prise ici, proposée en ligne : une invitation refusée ou « Disponible » dans Google. L'heure se règle comme les autres.
    if (h.etat === "pris" && (proposes.has(cle) || aLaMain.has(cle))) return heuresDuJour(c, now, [], jour)[i] ?? h;
    return h;
  })] as const)), [jours, c, now, occupe, proposes, alors, aLaMain]);
  const libres = (j: string) => parJour.get(j)!.filter((h) => h.etat === "libre").length;
  // Un jour trop proche, ou déjà plein, n'a rien à régler : il n'apparaît pas.
  const montres = jours.filter((j) => parJour.get(j)!.some((h) => h.etat === "libre" || h.etat === "ferme" || h.etat === "ferie"));
  const [choisi, setChoisi] = useState("");
  const jour = montres.includes(choisi) ? choisi : montres.find((j) => libres(j)) ?? montres[0];
  if (!jour) return null;
  const heures = parJour.get(jour)!.filter((h) => h.etat !== "tot");
  const ouvrir = !libres(jour);
  // « Rouvrir » seulement si la semaine prévoit des heures ce jour-là ; sinon on ouvre heure par heure.
  const utile = !ouvrir || heuresDuJour(basculerJour(c, now, jour, true), now, occupe, jour).some((h) => h.etat === "libre");
  const titreDe = (h: Case) => (rdvs ?? []).find((r) => r.date === h.jour && occupeDepuisApp([r]).some((o) => o.debut < h.debut + c.duree * 60_000 && o.fin > h.debut))?.title?.trim();
  return (
    <section aria-label="Les prochains jours" className={cn(CARTE, "flex flex-col gap-4")}>
      <div className="flex items-center gap-1.5">
        <h2 className={TITRE}>Les prochains jours</h2>
        <HelpTip title="Les prochains jours"><p>Touche une heure pour l'ouvrir ou la fermer, ce jour-là seulement. Une heure déjà prise se libère quand tu supprimes le rendez-vous.</p></HelpTip>
      </div>
      <div role="group" aria-label="Jour" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:-mx-5 sm:px-5">
        {montres.map((j) => {
          const n = libres(j), actif = j === jour;
          return (
            <button key={j} type="button" aria-pressed={actif} aria-label={`${nomDuJour(j, { weekday: "long", day: "numeric", month: "long" })}, ${n ? `${n} heure${n > 1 ? "s" : ""} libre${n > 1 ? "s" : ""}` : "aucune heure libre"}`} onClick={() => setChoisi(j)}
              className={cn("flex min-w-[66px] shrink-0 flex-col items-center gap-0.5 rounded-2xl px-3 py-2 transition-colors", actif ? "bg-primary text-primary-foreground" : "bg-field text-foreground hover:bg-rowhover")}>
              <span className={cn("text-[13px]", !actif && "text-muted-foreground")}>{nomDuJour(j, { weekday: "short" })}</span>
              <span className="text-[20px] font-medium leading-none tabular-nums">{Number(j.slice(8))}</span>
              <span className={cn("text-[12px] tabular-nums", !actif && "text-muted-foreground")}>{n ? `${n} libre${n > 1 ? "s" : ""}` : "Fermé"}</span>
            </button>
          );
        })}
      </div>
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[15px] font-medium text-foreground first-letter:uppercase">{nomDuJour(jour, { weekday: "long", day: "numeric", month: "long" })}</h3>
        {utile && <button type="button" className={SECOND} onClick={() => { setChoisi(jour); changer((x) => basculerJour(x, now, jour, ouvrir)); }}>{ouvrir ? "Rouvrir le jour" : "Fermer le jour"}</button>}
      </div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-7">
        {heures.map((h) => {
          const fixe = h.etat === "pris" || h.etat === "indispo";
          const libre = h.etat === "libre";
          const mot = h.etat === "indispo" ? h.nom ?? MOT.indispo : h.etat === "pris" ? titreDe(h) || MOT.pris : MOT[h.etat];
          return (
            <button key={h.heure} type="button" disabled={fixe} aria-pressed={fixe ? undefined : libre} title={mot} onClick={() => { setChoisi(h.jour); changer((x) => basculerHeure(x, now, h.jour, h.heure, !libre)); }}
              className={cn("flex min-h-[56px] min-w-0 flex-col items-center justify-center rounded-2xl border px-1.5 transition-colors",
                libre ? "border-transparent bg-primary text-primary-foreground" : fixe ? "border-transparent bg-field text-muted-foreground" : "border-border bg-surface text-foreground hover:bg-rowhover")}>
              <span className={cn("text-[16px] font-medium leading-tight tabular-nums", fixe && "font-normal")}>{dire(h.heure)}</span>
              <span className={cn("max-w-full truncate text-[12px]", !libre && "text-muted-foreground")}>{mot}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** Les heures de chaque jour de la semaine, le délai avant un appel, et jusqu'où on peut réserver. */
function Semaine({ c, changer }: Props) {
  const coupes = useRef(new Map<number, Plage[]>()); // les heures d'un jour éteint, pour le rallumer comme avant
  const poser = (cible: Plage, patch: Partial<Plage>) => changer((x) => ({ ...x, plages: ligne(x.plages, cible, patch) }));
  const allumer = (jour: number, siennes: Plage[], oui: boolean) => {
    if (!oui) coupes.current.set(jour, siennes);
    const neuves = oui ? coupes.current.get(jour) ?? [{ jour, debut: "10:00", fin: "18:00" }] : [];
    changer((x) => ({ ...x, plages: [...x.plages.filter((p) => p.jour !== jour), ...neuves] }));
  };
  return (
    <section aria-label="Chaque semaine" className={cn(CARTE, "flex flex-col gap-1")}>
      <h2 className={cn(TITRE, "mb-2")}>Chaque semaine</h2>
      <ul className="divide-y divide-border">
        {JOURS.map((nom, k) => {
          const jour = k + 1, siennes = c.plages.filter((p) => p.jour === jour);
          return (
            <li key={nom} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4">
              <div className="flex items-center justify-between gap-3 sm:w-44">
                <span className="text-[16px] text-foreground first-letter:uppercase sm:text-[14px]">{nom}</span>
                <IosSwitch checked={siennes.length > 0} label={`Visios le ${nom}`} onChange={(v) => allumer(jour, siennes, v)} />
              </div>
              {siennes.map((p, i) => <DeuxHeures key={i} quoi={nom} debut={p.debut} fin={p.fin} onPoser={(debut, fin) => poser(p, { debut, fin })} />)}
            </li>
          );
        })}
      </ul>
      <div className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
        <Choix titre="Au plus tôt" valeur={c.delaiHeures} choix={[[4, "4 h avant"], [20, "La veille"], [48, "2 jours avant"], [72, "3 jours avant"], [96, "4 jours avant"]]} unite="h avant" onChange={(delaiHeures) => changer((x) => ({ ...x, delaiHeures }))} />
        <Choix titre="Jusqu'à" valeur={c.horizonJours} choix={[[7, "1 semaine"], [14, "2 semaines"], [21, "3 semaines"], [30, "1 mois"]]} unite="jours" onChange={(horizonJours) => changer((x) => ({ ...x, horizonJours }))} />
      </div>
    </section>
  );
}

function Choix({ titre, valeur, choix, unite, onChange }: { titre: string; valeur: number; choix: [number, string][]; unite: string; onChange: (v: number) => void }) {
  const options = choix.some(([v]) => v === valeur) ? choix : [[valeur, `${valeur} ${unite}`] as [number, string], ...choix];
  return (
    <div className="flex items-center justify-between gap-3 sm:justify-start">
      <span className="text-[16px] text-foreground sm:text-[14px]">{titre}</span>
      <Picker className="w-40" ariaLabel={titre} value={String(valeur)} onChange={(v) => onChange(Number(v))} options={options.map(([v, label]) => ({ value: String(v), label }))} />
    </div>
  );
}

/** Un début et une fin. Enregistré quand on quitte le champ ; une fin avant le début attend d'être corrigée. */
function DeuxHeures({ quoi, debut, fin, onPoser }: { quoi: string; debut: string; fin: string; onPoser: (debut: string, fin: string) => void }) {
  const [d, setD] = useState(debut);
  const [f, setF] = useState(fin);
  useEffect(() => setD(debut), [debut]);
  useEffect(() => setF(fin), [fin]);
  const finir = () => {
    if (d === debut && f === fin) return;
    if (d && f && d < f) return onPoser(d, f);
    if (!d || !f) { setD(d || debut); setF(f || fin); return; } // champ vidé : l'heure enregistrée revient
    toast("L'heure de fin doit venir après le début.");
  };
  return (
    <span className="flex items-center gap-2 text-[14px] text-muted-foreground">
      <input type="time" step={1800} value={d} onChange={(e) => setD(e.target.value)} onBlur={finir} className={cn(HEURE, "flex-1 sm:flex-none")} aria-label={`Début, ${quoi}`} />
      à
      <input type="time" step={1800} value={f} onChange={(e) => setF(e.target.value)} onBlur={finir} className={cn(HEURE, "flex-1 sm:flex-none")} aria-label={`Fin, ${quoi}`} />
    </span>
  );
}

/** Les moments jamais proposés, chaque semaine : l'entraînement, et ceux que Marc ajoute. */
function Bloques({ c, changer }: Props) {
  const poser = (cible: Indispo, patch: Partial<Indispo>) => changer((x) => ({ ...x, indispos: ligne(x.indispos, cible, patch) }));
  return (
    <section aria-label="Jamais disponible" className={cn(CARTE, "flex flex-col gap-4")}>
      <h2 className={TITRE}>Jamais disponible</h2>
      {c.indispos.map((b, i) => (
        <div key={i} className="flex flex-col gap-3 border-b border-border pb-4 last:border-0 last:pb-0">
          <div className="flex items-center gap-2">
            <input key={b.nom} defaultValue={b.nom} maxLength={40} onBlur={(e) => { const nom = e.target.value.trim(); if (nom && nom !== b.nom) poser(b, { nom }); else e.target.value = b.nom; }} aria-label="Nom" className={cn(HEURE, "flex-1")} />
            <button type="button" className={SECOND} onClick={() => changer((x) => ({ ...x, indispos: ligne(x.indispos, b, null) }))}>Retirer</button>
          </div>
          <div role="group" aria-label={`Jours, ${b.nom}`} className="grid grid-cols-7 gap-1.5 sm:max-w-sm">
            {JOURS.map((nom, k) => {
              const la = b.jours.includes(k + 1);
              return (
                <button key={nom} type="button" aria-pressed={la} aria-label={nom} onClick={() => {
                  const jours = la ? b.jours.filter((j) => j !== k + 1) : [...b.jours, k + 1].sort();
                  if (jours.length) poser(b, { jours }); else toast("Garde un jour, ou retire le moment.");
                }} className={cn("h-11 rounded-full text-[14px] font-medium uppercase transition-colors sm:h-9", la ? "bg-primary text-primary-foreground" : "bg-field text-muted-foreground hover:bg-rowhover")}>{nom[0]}</button>
              );
            })}
          </div>
          <DeuxHeures quoi={b.nom} debut={b.debut} fin={b.fin} onPoser={(debut, fin) => poser(b, { debut, fin })} />
        </div>
      ))}
      {c.indispos.length < 10 && (
        <button type="button" className={cn(SECOND, "self-start")} onClick={() => changer((x) => ({ ...x, indispos: [...x.indispos, { nom: "Pas disponible", jours: [1, 2, 3, 4, 5], debut: "12:00", fin: "13:00" }] }))}>Ajouter un moment</button>
      )}
    </section>
  );
}

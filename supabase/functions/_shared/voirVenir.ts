// ============================================================================
// _shared/voirVenir.ts : ce qui va coincer dans les trois semaines, d'après l'app (logique PURE).
// ----------------------------------------------------------------------------
// Demande de Marc (1er janvier 2027) : « qu'on soit jamais dans une position où on doit gérer une
// problématique en last minute ». Constat du même jour : aucune des collabs pas encore publiées n'avait
// de date à venir dans l'app, donc rien ne pouvait prévenir. Une collab sans date est le premier risque.
//   • chaque étape a une date limite, comptée en arrière depuis la sortie (JALONS), jamais un jour de repos ;
//   • un créateur qui part, deux sorties trop proches, une publication du Planning sans collab ;
//   • les contrats et les droits qui finissent ; les appels collés.
// Lecture : ttp-mcp/voirVenir.ts (outil `voir_venir`). Testé par voirVenir.test.ts.
// ============================================================================

import { etatDroit, type DroitUsage } from "./alfredSuivi.ts";
import { externeLigne } from "./contenuExterne.ts";
import { titleCase } from "./controle.ts";
import { ETAPES } from "./dossierCreateur.ts";
import { foldName, memeCreateur } from "./exclusivites.ts";
import { jourOuvre } from "./joursFeries.ts";
import { datePublication, ETAPE_PUBLIEE } from "./publication.ts";
import { dateIso, ecartJours } from "./rappelsCreateurs.ts";
import { decale } from "./tempsForts.ts";

/** Ce qui reste à faire à chaque étape, et combien de jours avant la sortie au plus tard. */
export const JALONS: Record<number, { avant: number; quoi: string }> = {
  1: { avant: 10, quoi: "contrat signé et brief transmis" },
  2: { avant: 8, quoi: "idée validée" },
  3: { avant: 5, quoi: "tournage fait" },
  4: { avant: 2, quoi: "preview validée par la marque" },
  5: { avant: 0, quoi: "publication" },
};
/** Seule la date de rendu est connue : la sortie est comptée trois jours après. */
const APRES_RENDU = 3;
export const HORIZON = 21;
const CONTRAT_JOURS = 60;
const DROITS_JOURS = 30;
const AGENDA_JOURS = 14;
/** Marc veut une heure entre deux appels (règle de l'équipe). */
const ENTRE_APPELS = 60;
const MAX = 12;

export type VCollab = { id: string; brand: string | null; creator: string | null; step: number | null; status: string | null; publication_le?: string | null; rendu?: unknown; maj?: string | null };
export type VAgenda = { jour: string; heure: string; titre: string; qui: string | null; type: string; collab_id?: string | null };
export type VFin = { createur: string; type: string; fin: string };
export type VEntree = { jour: string; collabs: readonly VCollab[]; agenda: readonly VAgenda[]; contrats: readonly VFin[]; droits: readonly DroitUsage[] };

const jourFr = (j: string) => new Date(`${j}T12:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).replace(/ 1 /, " 1er ");
/** « À choisir (sélection de Marc) » est une place vide, pas un nom. */
const createurDe = (c: VCollab) => (/^\s*à(\s|$)/i.test(c.creator ?? "") ? "" : String(c.creator ?? "").trim());
const nomCollab = (c: VCollab) => `${c.brand ?? "?"} × ${titleCase(createurDe(c)) || "créateur à choisir"}`;
const etapeDe = (c: VCollab) => Math.max(1, Math.min(11, Number(c.step) || 1));
const etapeFr = (c: VCollab) => `étape ${etapeDe(c)} « ${ETAPES[etapeDe(c) - 1]} »`;
const minutes = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const quand = (n: number) => (n < 0 ? `il y a ${-n} j` : n === 0 ? "aujourd'hui" : n === 1 ? "demain" : `dans ${n} j`);

/** Une collab que l'on suit encore avant sa publication. */
export const avantPublication = (c: VCollab): boolean => (c.status === "active" || c.status === "gagnee") && etapeDe(c) < ETAPE_PUBLIEE;

const ARRETEE = ["perdue", "archivee"];
/**
 * Cette publication du Planning est celle de cette collab : liée à elle, ou même marque et même créateur. Publiée une
 * première fois ou arrêtée, elle compte encore deux mois ; au delà, c'est sans doute une autre campagne.
 */
const estCelleDe = (a: VAgenda, c: VCollab): boolean => c.id === a.collab_id
  || (cite(a.titre, c.brand) && (!a.qui || memeCreateur(a.qui, createurDe(c))) && (avantPublication(c) || String(c.maj ?? "").slice(0, 10) >= decale(a.jour, -60)));

/** La sortie prévue, et d'où elle vient ; "" : aucune date, ni publication ni rendu. */
export function sortieDe(c: VCollab): { jour: string; rendu: string } {
  const publication = datePublication(c);
  const rendu = dateIso(c.rendu);
  return { jour: publication || (rendu ? decale(rendu, APRES_RENDU) : ""), rendu: publication ? "" : rendu };
}

/** Le dernier jour pour passer l'étape en cours sans courir, ramené au jour ouvré d'avant. */
export function limiteDe(c: VCollab): string {
  const { jour } = sortieDe(c);
  const jalon = JALONS[etapeDe(c)];
  if (!jour || !jalon) return "";
  let limite = decale(jour, -jalon.avant);
  if (jalon.avant) while (!jourOuvre(limite)) limite = decale(limite, -1);
  return limite;
}

const typeContrat = (t: string) => (/^repr/i.test(t) ? "de représentation " : t ? `${t} ` : "");
const mots = (s: string | null) => foldName(s).replace(/'/g, " ").trim();
/** Le nom (une marque, un prénom) est écrit en entier dans ce titre. */
const cite = (titre: string, nom: string | null) => mots(nom).length > 1 && ` ${mots(titre)} `.includes(` ${mots(nom)} `);
const estAbsence = (a: VAgenda) => a.type === "voyage" || /(^|[^\p{L}])(absen\p{L}*|indispo\p{L}*|vacances|cong[ée]s?)(?=$|[^\p{L}])/iu.test(a.titre);

export type VoirVenir = { avenir: { jour: string; texte: string }[]; passees: VCollab[]; sansDate: VCollab[] };

/** Ce qui vient, dans l'ordre des dates ; les dates dépassées ; les collabs que personne ne peut voir venir. */
export function voirVenir({ jour, collabs, agenda, contrats, droits }: VEntree): VoirVenir {
  const jusquA = (n: number) => decale(jour, n);
  const suivies = collabs.filter(avantPublication);
  const datees = suivies.filter((c) => sortieDe(c).jour);
  const passees = datees.filter((c) => sortieDe(c).jour < jour);
  const planning = agenda.filter((a) => a.jour >= jour).sort((a, b) => `${a.jour} ${a.heure}`.localeCompare(`${b.jour} ${b.heure}`));
  const avenir: { jour: string; texte: string }[] = [];

  // 1. L'étape en cours de chaque collab, et son dernier jour.
  for (const c of datees) {
    const limite = limiteDe(c);
    if (passees.includes(c) || limite > jusquA(HORIZON)) continue;
    const { jour: sortie, rendu } = sortieDe(c);
    avenir.push({ jour: limite, texte: `${nomCollab(c)} : ${JALONS[etapeDe(c)].quoi}, au plus tard (${rendu ? `contenu à rendre le ${jourFr(rendu)}` : `sort le ${jourFr(sortie)}`}, ${etapeFr(c)}) [collab ${c.id}]` });
  }

  // 2. Un créateur s'absente avec des contenus pas encore publiés.
  for (const a of planning) {
    if (!estAbsence(a) || a.jour > jusquA(HORIZON + 9)) continue;
    const siennes = suivies.filter((c) => createurDe(c) && (a.qui ? memeCreateur(a.qui, createurDe(c)) : cite(a.titre, createurDe(c).split(/\s+/)[0])));
    if (siennes.length) avenir.push({ jour: a.jour, texte: `${titleCase(createurDe(siennes[0]))} s'absente (${externeLigne("agenda", a.titre.slice(0, 120))}), pas encore publié : ${siennes.map((c) => `${c.brand}, ${etapeFr(c)}`).join(" ; ")}. Tourné et validé avant son départ, ou la marque prévenue maintenant` });
  }

  // 3. Les sorties : la date de la collab, ou une publication notée seulement au Planning.
  const publications = planning.filter((a) => a.type === "collab").map((a) => ({ a, siennes: collabs.filter((c) => estCelleDe(a, c)) }));
  const seules = publications.filter((p) => !p.siennes.length).map((p) => p.a);
  const titre = (a: VAgenda) => `${a.qui ? `${titleCase(a.qui)} : ` : ""}${externeLigne("agenda", a.titre.slice(0, 120))}`;
  for (const a of seules) avenir.push({ jour: a.jour, texte: `${titre(a)}, au Planning mais sans collab en cours dans l'app. Crée la avec sa date, ou corrige le Planning` });
  for (const { a, siennes } of publications) if (siennes.length && siennes.every((c) => ARRETEE.includes(String(c.status)))) avenir.push({ jour: a.jour, texte: `${titre(a)}, au Planning mais la collab est arrêtée dans l'app [collab ${siennes[0].id}]. Retire la du Planning, ou rouvre la collab` });
  const sorties = [
    ...datees.filter((c) => datePublication(c) >= jour && createurDe(c)).map((c) => ({ jour: datePublication(c), qui: createurDe(c), nom: String(c.brand) })),
    ...seules.filter((a) => a.qui).map((a) => ({ jour: a.jour, qui: a.qui!, nom: externeLigne("agenda", a.titre.slice(0, 80)) })),
  ].sort((a, b) => a.jour.localeCompare(b.jour));
  sorties.forEach((s, i) => {
    const avant = sorties.slice(0, i).reverse().find((x) => memeCreateur(x.qui, s.qui));
    if (avant && ecartJours(avant.jour, s.jour) < 2) avenir.push({ jour: s.jour, texte: `${titleCase(s.qui)} sort ${avant.nom} et ${s.nom} à moins de 48 heures. Propose une autre date à la marque la plus souple` });
  });

  // 4. Ce qui finit.
  for (const d of contrats) {
    if (d.fin < jusquA(-30) || d.fin > jusquA(CONTRAT_JOURS)) continue;
    avenir.push({ jour: d.fin, texte: `le contrat ${typeContrat(d.type)}de ${titleCase(d.createur)} finit, sans suite notée. ${d.fin < jour ? "Renouvelé ou arrêté ? Rien ne se signe pour lui d'ici là" : "Le bilan et la suite, signés avant"}` });
  }
  for (const d of droits) {
    if (["expire", "bientot"].includes(etatDroit(d, jour, DROITS_JOURS).etat)) avenir.push({ jour: d.fin, texte: `les droits ${d.type ? `${d.type} ` : ""}de ${d.marque} sur ${titleCase(d.createur)} finissent : prolongation à vendre` });
  }

  // 5. Des appels sans une heure entre eux.
  const appels = planning.filter((a) => ["call", "reunion"].includes(a.type) && a.heure && a.jour <= jusquA(AGENDA_JOURS));
  for (const j of new Set(appels.map((a) => a.jour))) {
    const l = appels.filter((a) => a.jour === j);
    const pris = l.filter((a, i) => [l[i - 1], l[i + 1]].some((v) => v && Math.abs(minutes(v.heure) - minutes(a.heure)) < ENTRE_APPELS));
    if (pris.length) avenir.push({ jour: j, texte: `appels collés (${[...new Set(pris.map((a) => a.heure.replace(":", " h ")))].join(", ")}), moins d'une heure entre deux. Garde le plus utile à sa place, propose une autre heure pour le suivant` });
  }

  return {
    avenir: avenir.sort((a, b) => a.jour.localeCompare(b.jour)),
    passees,
    sansDate: suivies.filter((c) => !sortieDe(c).jour).sort((a, b) => etapeDe(b) - etapeDe(a)),
  };
}

const liste = (titre: string, lignes: string[]) => (lignes.length ? [`## ${titre} : ${lignes.length}`, ...lignes.slice(0, MAX), ...(lignes.length > MAX ? [`(et ${lignes.length - MAX} autres)`] : [])] : []);

/** Le texte de l'outil : le plus proche d'abord, et quoi en faire. */
export function texteVoirVenir(x: VEntree): string {
  const { avenir, passees, sansDate } = voirVenir(x);
  return [
    `# Voir venir · à partir du ${jourFr(x.jour)}`,
    ...(avenir.length || passees.length || sansDate.length ? [] : ["Rien ne casse dans les trois semaines, et chaque collab a sa date."]),
    ...liste("Dans l'ordre des dates", avenir.map((e) => `- ${jourFr(e.jour)} (${quand(ecartJours(x.jour, e.jour))}) · ${e.texte}`)),
    ...(avenir.length ? ["Pour chacune : la solution prête maintenant (message, carte, tâche au bon jour). À Marc, deux lignes au plus, et seulement ce qui change sa semaine ou demande son choix."] : []),
    ...liste("Date passée, rien de publié dans l'app", passees.map((c) => `- ${nomCollab(c)} · prévue le ${jourFr(sortieDe(c).jour)}, ${etapeFr(c)} [collab ${c.id}]`)),
    ...(passees.length ? ["Publiée : avance la. Décalée : change la date. Arrêtée : dis le à Marc."] : []),
    ...liste("Sans date, donc invisibles", sansDate.map((c) => `- ${nomCollab(c)} · ${etapeFr(c)} [collab ${c.id}]`)),
    ...(sansDate.length ? ["La date est dans le fil (mails_collab), le brief ou le contrat : note la tout de suite (modifier_element, collabs, publication_le). Introuvable, la question part dans ta prochaine réponse à la marque."] : []),
  ].join("\n");
}

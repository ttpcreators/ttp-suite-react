// ============================================================================
// _shared/mailsParCreateur.ts : quel créateur intéresse les marques (demande de Marc, 1er janvier 2027).
// ----------------------------------------------------------------------------
// La fonction SQL `mails_par_createur` rend, créateur par créateur, les adresses à qui nous l'avons
// proposé en premier (le créateur est lu dans l'objet du mail) et ce qu'elles ont répondu. Ici : on écarte
// les répondeurs, les enquêtes et les simples cœurs, et on calcule le taux sur les mails d'au moins
// 10 jours : un mail d'hier n'a pas encore eu sa chance.
// Pas de colonne « intéressée » ou « refus » : essayé le 1er janvier 2027 sur 219 réponses, l'extrait
// s'arrête trop tôt pour le dire sans se tromper. Les négociations et les collabs le disent.
// Mêmes chiffres pour la page Objectifs et pour Alfred (outil `taux_reponse`). Logique PURE, testée.
// ============================================================================

import { estReponseAuto } from "./sequence.ts";

export type Recu = { objet: string | null; extrait: string | null; de: string | null; le: string };
export type ContactBrut = { a: string; le: string; mails: number; recus: Recu[] | null };
export type Brut = { depuis: string; sans_nom: number; createurs: { nom: string; contacts: ContactBrut[]; collabs: number; discussions: number }[] };

export type LigneCreateur = {
  nom: string; contactees: number; mails: number; reponses: number;
  /** Taux de réponse en %, sur les marques écrites il y a 10 jours ou plus ; null s'il y en a trop peu. */
  taux: number | null;
  discussions: number; collabs: number;
};
export type Bilan = { lignes: LigneCreateur[]; sansNom: number; depuis: string | null };

export const JOURS_POUR_REPONDRE = 10;
/** En dessous, un taux ne veut rien dire. */
export const MINI_POUR_JUGER = 20;

// Un cœur, une enquête de satisfaction, un accusé de réception que les autres règles ne connaissent pas.
const PAS_UNE_REPONSE = /a r[ée]agi (depuis gmail|[àa] votre message)|reacted (via gmail|to your message)|gmail reagiert|respond to the survey|[ée]valuer votre exp[ée]rience|click here to respond|type your reply above this line|(votre )?message est bien arriv[ée]|(vous )?r[ée]pondra dans les plus brefs|essayons de vous r[ée]pondre au plus vite|cette adresse (mail|e-?mail) n.est plus suivie|not monitoring this address|outside of business hours|received your request|high volume of messages|team were able to assist|demande a bien [ée]t[ée] prise en compte|message, celui-ci a bien [ée]t[ée] transmis|r[ée]ponse a [ée]t[ée] g[ée]n[ée]r[ée]e|^message bloqu[ée]|communiqu[ée] avec notre service|avons bien re[çc]u votre message|actuellement (en cong[ée]s|absente?|ferm[ée]e?)|adresse introuvable/i;
const clair = (s: string) => s.replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

/** Une vraie personne a répondu. */
export function vraieReponse(r: Recu): boolean {
  const extrait = clair(String(r.extrait ?? ""));
  return !estReponseAuto(String(r.objet ?? ""), String(r.de ?? ""), extrait) && !PAS_UNE_REPONSE.test(extrait);
}

export function bilanParCreateur(brut: Brut, maintenant: Date = new Date()): Bilan {
  const limite = maintenant.getTime() - JOURS_POUR_REPONDRE * 86_400_000;
  const debuts: string[] = [];
  const lignes = (brut.createurs ?? []).map((c): LigneCreateur => {
    const l = { nom: c.nom, contactees: 0, mails: 0, reponses: 0, discussions: Number(c.discussions) || 0, collabs: Number(c.collabs) || 0 };
    let [murs, mursRepondus] = [0, 0];
    for (const k of c.contacts ?? []) {
      debuts.push(k.le);
      l.contactees++;
      l.mails += Number(k.mails) || 0;
      const mur = Date.parse(k.le) <= limite;
      if (mur) murs++;
      if (!(k.recus ?? []).some(vraieReponse)) continue;
      l.reponses++;
      if (mur) mursRepondus++;
    }
    return { ...l, taux: murs >= MINI_POUR_JUGER ? Math.round((mursRepondus / murs) * 100) : null };
  });
  lignes.sort((a, b) => (b.taux ?? -1) - (a.taux ?? -1) || b.contactees - a.contactees || a.nom.localeCompare(b.nom));
  return { lignes, sansNom: Number(brut.sans_nom) || 0, depuis: debuts.length ? debuts.reduce((a, b) => (a < b ? a : b)) : null };
}

/** « LÉA NORD » → « Léa ». Deux mêmes prénoms : le nom entier. */
export function nomCourt(nom: string, tous: readonly string[]): string {
  const mots = nom.trim().toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
  const prenom = (n: string) => n.trim().toLowerCase().split(/\s+/)[0];
  return tous.filter((n) => prenom(n) === prenom(nom)).length > 1 ? mots : mots.split(/\s+/)[0];
}
const liste = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} et ${l[l.length - 1]}`);

/** Ce que le tableau apprend, en une à trois phrases. */
export function aRetenir(b: Bilan): string[] {
  const noms = b.lignes.map((l) => l.nom);
  const n = (l: LigneCreateur) => nomCourt(l.nom, noms);
  const juges = b.lignes.filter((l) => l.taux !== null);
  const out: string[] = [];
  const [haut, bas] = [juges[0], juges.at(-1)];
  if (haut && bas && (haut.taux as number) > (bas.taux as number)) out.push(`Les marques répondent le plus pour ${n(haut)} (${haut.taux} %), le moins pour ${n(bas)} (${bas.taux} %).`);
  const sansCollab = b.lignes.filter((l) => l.reponses >= 5 && !l.collabs).sort((x, y) => y.reponses - x.reponses).slice(0, 4);
  if (sansCollab.length) out.push(`Des réponses mais aucune collab : ${liste(sansCollab.map((l) => `${n(l)} (${l.reponses} réponses)`))}.`);
  const jamais = b.lignes.filter((l) => !l.contactees);
  if (jamais.length) out.push(`Aucun mail à leur nom sur la période : ${liste(jamais.map(n))}.`);
  return out;
}

/** La version texte, pour Alfred. */
export function texteParCreateur(b: Bilan, jours: number): string {
  if (!b.lignes.some((l) => l.contactees)) return `Aucun mail proposant un créateur à une marque sur ${jours} jours.`;
  return [
    `# Qui intéresse les marques (depuis le ${String(b.depuis).slice(0, 10)})`,
    ...b.lignes.map((l) => `- ${nomCourt(l.nom, b.lignes.map((x) => x.nom))} : ${l.contactees} marque(s) contactée(s), ${l.mails} mail(s), ${l.reponses} réponse(s)${l.taux === null ? " (trop tôt pour un taux)" : ` (${l.taux} %)`}, ${l.discussions} en négociation, ${l.collabs} collab(s)`),
    "",
    ...aRetenir(b).map((x) => `→ ${x}`),
    `Taux sur les marques écrites il y a ${JOURS_POUR_REPONDRE} jours ou plus, à partir de ${MINI_POUR_JUGER}. Répondeurs et cœurs écartés. Collabs : toutes celles de la période, quelle que soit leur origine. ${b.sansNom} mail(s) ne nomment aucun créateur du roster.`,
  ].join("\n");
}

// ============================================================================
// _shared/controleCreateur.ts : les erreurs sur un créateur, arrêtées avant l'envoi (demande de Marc,
// 1er janvier 2027, d'après les vraies erreurs d'Alfred de décembre) :
//   • un nombre d'abonnés écrit dans le texte qui n'est pas celui que l'app a relevé ;
//   • un lien Instagram ou TikTok, ou un @, à un signe près du vrai compte (« zoemrt » pour « zoemrt_ ») ;
//   • le lien de connexion d'un créateur (page « relier ») envoyé à un autre.
// Chaque contrôle se tait quand il ne sait pas : il ne refuse que ce qui est sûrement faux.
// Logique PURE, testée par controleCreateur.test.ts.
// ============================================================================

import { foldName } from "./exclusivites.ts";
import { nombre } from "./mediakitChiffres.ts";
import { chiffresReels, compact, SEUILS, type FicheRoster, type Mesure } from "./mediakitControle.ts";

/** Au delà, un relevé est trop vieux pour contredire un texte. */
const RELEVE_JOURS = 45;
const RESEAUX = { instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube" } as const;
type Reseau = keyof typeof RESEAUX;

const pseudo = (v: unknown) => String(v ?? "").trim().toLowerCase().replace(/^.*(?:instagram|tiktok|youtube)\.com\/@?/, "").replace(/^@+/, "").replace(/[/?#\s].*$/, "");
const nu = (p: string) => p.replace(/[._]/g, "");

/** Une lettre de trop, de moins ou changée (pseudos de 7 signes ou plus : plus court, ce peut être quelqu'un d'autre). */
function aUneLettre(a: string, b: string): boolean {
  if (a === b || Math.min(a.length, b.length) < 7 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  let j = 0;
  while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return Math.max(a.length, b.length) - i - j <= 1;
}

const PAS_UN_COMPTE = new Set(["p", "reel", "reels", "stories", "story", "tv", "explore", "accounts", "share", "music", "tag", "video"]);

/** Un compte mal écrit : le message de refus, sinon null. */
export function refusCompte(texte: string, roster: readonly FicheRoster[]): string | null {
  const t = String(texte ?? "");
  for (const m of t.matchAll(/\b(instagram|tiktok)\.com\/@?([a-z0-9._]+)/gi)) {
    const reseau = m[1].toLowerCase() as "instagram" | "tiktok";
    const ecrit = m[2].toLowerCase().replace(/\.+$/, "");
    if (!ecrit || PAS_UN_COMPTE.has(ecrit) || roster.some((c) => pseudo(c[reseau]) === ecrit)) continue;
    const qui = roster.find((c) => {
      const vrai = pseudo(c[reseau]);
      if (vrai.length < 3) return false;
      return nu(vrai) === nu(ecrit) || aUneLettre(vrai, ecrit) || [c.handle, c.instagram, c.tiktok].some((x) => pseudo(x) === ecrit);
    });
    if (qui) return `le lien ${m[0]} n'est pas le compte ${RESEAUX[reseau]} de ${qui.name} : c'est ${reseau === "instagram" ? "https://www.instagram.com/" : "https://www.tiktok.com/@"}${pseudo(qui[reseau])}`;
  }
  const connus = new Set(roster.flatMap((c) => [c.handle, c.instagram, c.tiktok, c.youtube].map(pseudo)).filter(Boolean));
  for (const m of t.matchAll(/(?<![a-z0-9._/%+-])@([a-z0-9._]{3,30})/gi)) {
    const ecrit = m[1].toLowerCase().replace(/\.+$/, "");
    if (connus.has(ecrit)) continue;
    const qui = roster.find((c) => [c.instagram, c.tiktok].map(pseudo).some((v) => v.length >= 3 && nu(v) === nu(ecrit)));
    if (qui) return `@${ecrit} n'existe pas chez ${qui.name} : ${[pseudo(qui.instagram) && `@${pseudo(qui.instagram)} sur Instagram`, pseudo(qui.tiktok) && `@${pseudo(qui.tiktok)} sur TikTok`].filter(Boolean).join(", ")}`;
  }
  return null;
}

const ABONNES = /(\d{1,3}(?:[\s\u00a0\u202f.,]\d{3})+|\d+(?:[.,]\d+)?)[\s\u00a0\u202f]*(k|m|mille|millions?)?(?![a-z])[\s\u00a0\u202f]*(?:d['’]\s*)?(?:abonn[ée]|followers?\b|subscribers?\b)/gi;
// Un gain, un seuil, un objectif : pas l'audience d'aujourd'hui.
const AVANT_PAS_AUDIENCE = /(?:gagn\p{L}*|pris|perdu\p{L}*|apport\p{L}*|ramen\p{L}*|amen\p{L}*|\+|nouveaux|minimum|au moins|à partir de|moins de|entre|objectif|cap d\p{L}*|seuil d\p{L}*|pass\p{L}*|dépass\p{L}*|bientôt|presque|\d\s*(?:k|m)?\s*(?:à|et|-))\s*(?:de |des |les |plus de |environ )?$/iu;
const APRES_PAS_AUDIENCE = /^\p{L}*(?:[·.]e)?(?:[·.]?s)?\s*(?:de plus|en plus|gagn|supplémentaires|minimum|par (?:mois|jour|semaine)|en (?:un|une|deux|trois|\d))/iu;
const CITE_RESEAU: [Reseau, RegExp][] = [["instagram", /\binsta(?:gram)?\b|\bIG\b/gi], ["tiktok", /\btik\s?tok\b/gi], ["youtube", /\byou\s?tube\b/gi]];

/** Rien avant le nombre, sinon un réseau ou « elle », « son compte »… : la ligne parle du seul créateur du texte. */
const LIGNE_A_LUI = /^(?:\P{L}|\b(?:elle|il|je|tu|son|sa|ses|ton|ta|tes|compte|communauté|audience|instagram|insta|ig|tiktok|youtube|sur|de|des|plus|près|environ|a|as|ai|est|es|suivie?|par|et|ses|k|m|mille|millions?|abonn\p{L}*|followers?|her|his|your|she|he|has|with|avec|and|on|over)(?!\p{L}))*$/iu;
/** « votre compte, 80 K abonnés » : l'audience de la marque, pas la sienne. */
const A_LA_MARQUE = /(?<!\p{L})(?:vous|votre|vos)(?!\p{L})/iu;

const echappe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Dernier endroit de `avant` (replié) où ce créateur est nommé, -1 sinon. */
function dernierePlace(avant: string, c: FicheRoster): number {
  let fin = -1;
  const noms = [foldName(c.name), foldName(c.name).split(" ")[0]].filter((n) => n.length >= 3);
  for (const mot of noms) for (const m of avant.matchAll(new RegExp(`(?<![a-z0-9])${echappe(mot)}(?![a-z0-9])`, "g"))) fin = Math.max(fin, m.index ?? -1);
  for (const p of [c.handle, c.instagram, c.tiktok].map(pseudo).filter((x) => x.length >= 3)) fin = Math.max(fin, avant.lastIndexOf(`@${p}`));
  return fin;
}
const plie = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * Un nombre d'abonnés faux. `createurs` : ceux dont parle le texte. Silence si l'on ne sait pas de qui
 * (aucun nommé sur la ligne, ou la `marque` du destinataire nommée après lui) ou si un de ses réseaux n'a pas de relevé récent.
 */
export function refusAbonnes(texte: string, createurs: readonly FicheRoster[], roster: readonly FicheRoster[], mesures: Mesure[], maintenant: Date = new Date(), marque = ""): string | null {
  if (!createurs.length) return null;
  for (const ligne of String(texte ?? "").split("\n")) {
    for (const m of ligne.matchAll(ABONNES)) {
      const [debut, fin] = [m.index ?? 0, (m.index ?? 0) + m[0].length];
      const avant = ligne.slice(0, debut);
      const apres = ligne.slice(fin);
      if (AVANT_PAS_AUDIENCE.test(avant.slice(-40)) || APRES_PAS_AUDIENCE.test(apres)) continue;
      const unite = (m[2] ?? "").toLowerCase();
      const dit = nombre(`${m[1]}${unite.startsWith("m") && unite !== "mille" ? "m" : unite ? "k" : ""}`);
      if (!dit || dit < 100) continue;
      const places = createurs.map((c) => ({ c, p: dernierePlace(plie(avant), c) })).sort((x, y) => y.p - x.p);
      const autre = roster.some((c) => !createurs.some((x) => x.name === c.name) && dernierePlace(plie(avant), c) > places[0].p);
      const nomMarque = foldName(marque);
      const deLaMarque = A_LA_MARQUE.test(avant.slice(Math.max(0, places[0].p))) || (nomMarque.length >= 3 && plie(avant).lastIndexOf(nomMarque) > places[0].p);
      const qui = autre || deLaMarque ? null : places[0].p >= 0 || (createurs.length === 1 && LIGNE_A_LUI.test(avant)) ? places[0].c : null;
      if (!qui) continue;
      const reels = chiffresReels(qui, mesures);
      const frais = (r: Reseau) => {
        const a = reels[r]?.abonnes;
        return a?.date && (maintenant.getTime() - Date.parse(a.date)) / 86_400_000 <= RELEVE_JOURS ? a.valeur : null;
      };
      // Le réseau écrit tout près du nombre ; deux réseaux aussi près l'un que l'autre : on compare aux deux.
      const pres = CITE_RESEAU.flatMap(([r, re]) => [
        ...[...avant.slice(-40).matchAll(re)].map((x) => ({ r, d: Math.min(40, avant.length) - (x.index ?? 0) - x[0].length })),
        ...[...apres.slice(0, 40).matchAll(re)].map((x) => ({ r, d: x.index ?? 0 })),
      ]);
      const cites = [...new Set(pres.map((x) => x.r))];
      const siens = (Object.keys(RESEAUX) as Reseau[]).filter((r) => pseudo(qui[r]) || frais(r) !== null);
      const aComparer = cites.length ? cites : siens;
      const vrais = aComparer.map(frais);
      if (!aComparer.length || vrais.some((v) => v === null)) continue;
      const possibles = [...(vrais as number[]), ...(aComparer.length > 1 ? [(vrais as number[]).reduce((s, v) => s + v, 0)] : [])];
      if (possibles.some((v) => Math.abs(dit - v) / v <= SEUILS.abonnes)) continue;
      return `« ${m[0].trim().replace(/s?$/i, "s")} » ne colle pas avec les vrais chiffres de ${qui.name} : ${aComparer.map((r, i) => `${compact(vrais[i] as number)} sur ${RESEAUX[r]}`).join(", ")} (relevé de l'app)`;
    }
  }
  return null;
}

export const CITE_ABONNES = /abonn[ée]|followers?\b|subscribers?\b/i;
/** « instagram-zoe-martin-… » : le nom écrit dans un lien de connexion personnel. */
const LIEN_PERSO = /\/relier\/?\?(?:instagram|gmail)-([a-z0-9-]+)-[0-9a-f]{12}\b/gi;

/**
 * Le lien de connexion d'un autre (cas du 21 décembre 2026 : ouvert, il rattache le compte de l'un à la
 * fiche de l'autre). `lecteurs` : les créateurs à qui l'on écrit.
 */
export function refusLienPersonnel(texte: string, lecteurs: readonly string[]): string | null {
  if (!lecteurs.length) return null;
  const siens = new Set(lecteurs.flatMap((n) => foldName(n).split(/[^a-z0-9]+/)).filter((x) => x.length >= 3));
  for (const m of String(texte ?? "").matchAll(LIEN_PERSO)) {
    const mots = m[1].toLowerCase().split("-").filter((x) => x.length >= 3);
    if (mots.length && !mots.some((x) => siens.has(x))) return `le lien de connexion est celui de ${mots.join(" ")}, pas de ${lecteurs.join(", ")} : son compte serait rattaché à la mauvaise fiche`;
  }
  return null;
}

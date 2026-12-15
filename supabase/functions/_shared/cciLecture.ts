// ============================================================================
// _shared/cciLecture.ts : montrer la copie cachée (Cci) d'un brouillon, telle que Gmail la garde
// (demande de Marc, 15 décembre 2026 : « as-tu bien mis Léa en Cci, avec la bonne adresse ? »).
// ----------------------------------------------------------------------------
// 1. Chaque adresse en Cci est comparée aux adresses des fiches du roster (cciDetaille, cciCarte).
// 2. Sans Cci, on dit toujours « aucun », avec la raison quand on la connaît (raisonSansCci).
// 3. Un brouillon mis à jour garde son Cci (cciApresMaj), sans contourner la règle de
//    cciCreateur.ts : un créateur ajouté automatiquement sort de la copie si le mail se met à
//    parler d'argent ou d'un refus.
// Ces lignes ne s'affichent que chez nous (outils, page Agents, groupe TTP Validation) : rien n'est
// écrit dans le mail. Règles PURES, testées par cciLecture.test.ts.
// ============================================================================

import { sujetReserve, sujetRoster, type FicheCci } from "./cciCreateur.ts";

const propre = (s: unknown) => String(s ?? "").trim().toLowerCase().replace(/^.*<([^>]+)>.*$/, "$1").trim();
const ADRESSE = /[^\s<>,;:"'()[\]]+@[^\s<>,;:"'()[\]]+\.[^\s<>,;:"'()[\]]+/g;

/** Les adresses d'un en-tête (À, Cc, Cci), en minuscules, sans doublon, dans l'ordre. */
export function adressesEntete(v: unknown): string[] {
  return [...new Set((String(v ?? "").match(ADRESSE) ?? []).map((x) => x.toLowerCase()))];
}

const nomLisible = (s: string) => s.trim().toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase());

/** Le créateur du roster à qui est cette adresse, et d'où elle vient sur sa fiche. */
export function createurDeAdresse(roster: FicheCci[], adresse: string): { nom: string; source: string } | null {
  const a = propre(adresse);
  if (!a) return null;
  const perso = roster.find((c) => propre(c.email) === a);
  if (perso) return { nom: nomLisible(perso.name), source: "adresse de sa fiche" };
  const pro = roster.find((c) => propre(c.email_pro) === a);
  return pro ? { nom: nomLisible(pro.name), source: "adresse pro de sa fiche" } : null;
}

const parenthese = (raison?: string) => (raison ? ` (${raison})` : "");

/** La ligne complète d'un outil : « Cci : lea@x.fr (Léa Test, adresse de sa fiche) » ou « Cci : aucun ». `roster` null : illisible. */
export function cciDetaille(bcc: unknown, roster: FicheCci[] | null, raison?: string): string {
  const liste = adressesEntete(bcc);
  if (!liste.length) return String(bcc ?? "").trim() ? `Cci : ${String(bcc).trim()} (adresse illisible)` : `Cci : aucun${parenthese(raison)}`;
  return `Cci : ${liste.map((x) => {
    if (!roster) return `${x} (roster illisible, adresse non comparée)`;
    const c = createurDeAdresse(roster, x);
    return c ? `${x} (${c.nom}, ${c.source})` : `${x} (adresse inconnue du roster)`;
  }).join(", ")}`;
}

/** La valeur montrée sur la carte de validation, sans « Cci : » : « Léa (lea@x.fr) » ou « aucun (raison) ». */
export function cciCarte(bcc: unknown, roster: FicheCci[] | null, raison?: string): string {
  const liste = adressesEntete(bcc);
  if (!liste.length) return String(bcc ?? "").trim() ? `${String(bcc).trim()} (adresse illisible)` : `aucun${parenthese(raison)}`;
  return liste.map((x) => {
    const c = roster ? createurDeAdresse(roster, x) : null;
    return c ? `${c.nom.split(/\s+/)[0]} (${x})` : `${x} (${roster ? "inconnue du roster" : "adresse non comparée"})`;
  }).join(", ");
}

/**
 * Pourquoi aucun créateur n'est en copie cachée, en clair. `createurs` : ceux que le mail
 * concerne ; `auCreateur` : on écrit au créateur lui même ; `introuvable` : nom donné, absent du roster.
 */
export function raisonSansCci(o: {
  createurs: FicheCci[];
  objet: string;
  texte: string;
  boite: string;
  alias?: string;
  sansCreateur?: boolean;
  auCreateur?: boolean;
  introuvable?: string;
  a?: string[];
  cc?: string[];
  cites?: string[];
}): string {
  if (o.sansCreateur) return "sans_createur demandé";
  if (o.auCreateur) return "le mail est écrit au créateur";
  if (String(o.boite).includes("@")) return "le mail part de la boîte du créateur";
  if (propre(o.alias)) return "le mail part au nom du créateur";
  if (sujetRoster(o.objet, o.texte, [...o.createurs.map((c) => c.name), ...(o.cites ?? [])])) return "le mail présente plusieurs créateurs";
  const reserve = sujetReserve(o.objet, o.texte);
  if (reserve) return reserve === "argent" ? "le mail parle d'argent ou de négociation" : "le mail annonce un refus";
  if (o.introuvable && !o.createurs.length) return `créateur « ${o.introuvable} » introuvable dans le roster`;
  if (!o.createurs.length) return "créateur non indiqué";
  const sans = o.createurs.filter((c) => !adressesEntete(c.email).length && !adressesEntete(c.email_pro).length);
  if (sans.length) return `adresse introuvable sur la fiche de ${sans.map((c) => nomLisible(c.name)).join(", ")}`;
  const vus = new Set([...(o.a ?? []), ...(o.cc ?? [])].map(propre));
  if (o.createurs.every((c) => vus.has(propre(c.email)) || vus.has(propre(c.email_pro)))) return "le créateur est déjà en À ou en Cc";
  return `${o.createurs.map((c) => nomLisible(c.name)).join(", ")} devrait y être : ajoute son adresse dans cci`;
}

export type CciMaj = { cci: string[]; gardes: string[]; retires: { adresse: string; pourquoi: string }[] };

/**
 * Le Cci d'un brouillon mis à jour. `cci` : ce que l'appel donne, créateur automatique compris.
 *   • `explicite` (paramètre cci donné, ou « aucun ») : cette liste fait foi, les autres sortent ;
 *   • sinon chaque ancienne adresse reste, sauf : elle est passée en À ; `sans_createur` ; c'est un
 *     créateur qui a pu être ajouté automatiquement et que la règle n'ajouterait plus (argent,
 *     refus, roster, ou le mail concerne maintenant un autre créateur).
 * Un créateur en copie d'un ancien texte qui parlait déjà d'argent avait été mis à la main : il reste.
 */
export function cciApresMaj(o: {
  ancien: { bcc: string; subject: string; texte: string };
  cci: string[];
  explicite: boolean;
  a: string[];
  objet: string;
  texte: string;
  roster: FicheCci[];
  createurs: FicheCci[];
  sansCreateur?: boolean;
}): CciMaj {
  const cci = [...o.cci];
  const dedans = new Set(cci.map(propre));
  const dest = new Set(o.a.map(propre));
  const gardes: string[] = [];
  const retires: CciMaj["retires"] = [];
  const reserveAvant = !!sujetReserve(o.ancien.subject, o.ancien.texte) || sujetRoster(o.ancien.subject, o.ancien.texte);
  const reserve = sujetReserve(o.objet, o.texte);
  const roster = sujetRoster(o.objet, o.texte, o.createurs.map((c) => c.name));
  for (const x of adressesEntete(o.ancien.bcc)) {
    if (dedans.has(x)) continue;
    const sort = (pourquoi: string) => retires.push({ adresse: x, pourquoi });
    if (o.explicite) { sort("remplacée par la liste donnée dans cci"); continue; }
    if (dest.has(x)) { sort("déjà en destinataire"); continue; }
    const c = createurDeAdresse(o.roster, x);
    if (c && o.sansCreateur) { sort("sans_createur demandé"); continue; }
    if (c && !reserveAvant) {
      if (reserve) { sort(reserve === "argent" ? "le mail parle maintenant d'argent ou de négociation" : "le mail annonce maintenant un refus"); continue; }
      if (roster) { sort("le mail présente maintenant plusieurs créateurs"); continue; }
      if (o.createurs.length && !o.createurs.some((y) => nomLisible(y.name) === c.nom)) { sort("le mail concerne un autre créateur"); continue; }
    }
    cci.push(x);
    dedans.add(x);
    gardes.push(x);
  }
  return { cci, gardes, retires };
}

/** Les adresses attendues en Cci et absentes du brouillon relu dans Gmail. */
export function cciManquants(attendu: string[], bcc: unknown): string[] {
  const lus = new Set(adressesEntete(bcc));
  return attendu.map(propre).filter((x) => x && !lus.has(x));
}

/**
 * Ce que l'agent avait indiqué en créant ce brouillon (créateur, sans_createur), retrouvé dans le
 * journal des appels (mcp_log, résumé JSON parfois coupé) : même destinataire et même objet.
 */
export function indicesDuJournal(resumes: string[], a: unknown, objet: string): { noms: string[]; sansCreateur: boolean } {
  const cle = (s: string) => new RegExp(`"${s}":"((?:[^"\\\\]|\\\\.)*)"`);
  const lire = (r: string, s: string) => {
    const m = cle(s).exec(r);
    if (!m) return "";
    try { return String(JSON.parse(`"${m[1]}"`)); } catch { return m[1]; }
  };
  const voulu = adressesEntete(a).sort().join(",");
  const r = resumes.find((x) => voulu && adressesEntete(lire(x, "a")).sort().join(",") === voulu && lire(x, "objet").trim() === objet.trim());
  if (!r) return { noms: [], sansCreateur: false };
  return { noms: [lire(r, "createur"), lire(r, "concerne")].map((x) => x.trim()).filter(Boolean), sansCreateur: /"sans_createur":true/.test(r) };
}

/** Le repère en tête d'un message d'un fil (lire_mail) : un brouillon n'est jamais « le dernier message ». */
export function reperesDuFil(brouillons: boolean[]): string[] {
  const dernier = brouillons.lastIndexOf(false);
  return brouillons.map((b, i) => (b ? "BROUILLON, PAS ENVOYÉ" : i === dernier ? "DERNIER MESSAGE" : ""));
}

// ── Les cartes « À valider » et le vrai brouillon ───────────────────────────────────────────

export type EtatCarte = "a_jour" | "change" | "absent" | "inconnu";

/** Compare l'empreinte de la carte au brouillon relu. `erreur` : celle de Gmail (404 : envoyé ou supprimé). */
export function etatCarte(carte: string | null | undefined, relue: string | null, erreur: string | null): EtatCarte {
  if (erreur) return /gmail_404/.test(erreur) ? "absent" : "inconnu";
  if (!carte || !relue) return "inconnu";
  return carte === relue ? "a_jour" : "change";
}

const PERIMEE = { change: "Périmée : le brouillon a changé", absent: "Périmée : le brouillon n'existe plus" };

/** Le contexte d'une carte marquée périmée (l'en-tête d'origine reste derrière, lisible). */
export function contextePerime(contexte: string | null | undefined, etat: "change" | "absent"): string {
  const c = String(contexte ?? "");
  return c.startsWith("Périmée : ") ? c : `${PERIMEE[etat]} · ${c}`;
}

/** Pourquoi la carte est périmée, d'après son contexte ; null si le serveur ne l'a pas marquée. */
export function motifPerime(contexte: string | null | undefined): string | null {
  return Object.values(PERIMEE).find((x) => String(contexte ?? "").startsWith(x)) ?? null;
}

/** La demande qu'Alfred reçoit quand Marc touche une carte dont le brouillon a changé (rien n'a été validé). */
export function demandeReproposer(a: { id: string; cible?: string | null }, brouillon: string, boite: string): { texte: string; contexte: string } {
  return {
    texte: `Marc a voulu confirmer le mail ${String(a.cible ?? "").slice(0, 120)}, mais son brouillon a changé depuis la carte : rien n'est validé. Relis le avec lire_brouillon (boite ${boite}, brouillon ${brouillon}), sans le modifier, puis repropose le avec proposer_action pour que Marc ait la carte à jour.`,
    contexte: `Carte périmée de TTP Validation, proposition ${a.id} (écartée par le serveur, pas par Marc).`,
  };
}

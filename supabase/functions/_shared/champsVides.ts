// ============================================================================
// _shared/champsVides.ts : jamais de champ vide dans un mail (demande de Gianni, 29 décembre 2026).
// ----------------------------------------------------------------------------
// Un modèle contient des champs (« [prénom] », « [marque] »). Quand l'information manque :
//   • à la création du brouillon, remplirChamps met la bonne valeur, ou la formule de repli :
//     « Bonjour la team Nova, » sans prénom sûr, « Hello ! » pour un créateur ;
//   • ce qui ne se remplace pas sans inventer (un lien, un produit) reste refusé ;
//   • juste avant l'envoi, champOublie arrête un mail où un champ serait resté.
// champOublie ne regarde que des signes certains (un nom de champ connu entre crochets, une
// salutation vide) : il ne doit jamais retenir un mail correct.
// Logique PURE, testée par champsVides.test.ts.
// ============================================================================

const plie = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[_’']/g, " ").replace(/\s+/g, " ").trim();
const mots = (s: unknown) => plie(s).split(/[^a-z0-9]+/).filter(Boolean);

export type Infos = { prenom?: string; marque?: string; createur?: string };
export type Champ = "prenom" | "marque" | "createur" | "autre";

const NOMS: Record<Champ, Set<string>> = {
  prenom: new Set(["prenom", "prenom du contact", "prenom contact", "prenom du destinataire", "first name", "firstname", "contact", "nom du contact", "interlocuteur", "destinataire"]),
  marque: new Set(["marque", "la marque", "nom de la marque", "nom marque", "entreprise", "nom de l entreprise", "societe", "nom de la societe", "agence", "nom de l agence", "brand", "company", "marque ou agence", "nom de la marque ou de l agence"]),
  createur: new Set(["createur", "creatrice", "nom du createur", "nom de la creatrice", "prenom du createur", "prenom de la creatrice"]),
  autre: new Set(["lien", "lien du media kit", "lien media kit", "media kit", "mediakit", "url", "produit", "nom du produit", "date", "mois", "temps fort", "montant", "abonnes", "nombre d abonnes", "ville", "detail", "idee", "nom"]),
};

/** Le champ nommé entre les signes, ou null si ce n'est pas un nom de champ connu. */
export function champ(nom: string): Champ | null {
  const n = plie(nom);
  return (Object.keys(NOMS) as Champ[]).find((c) => NOMS[c].has(n)) ?? null;
}

// [prénom], {{prénom}}, {prénom}, <prénom>.
const TROU = String.raw`\[[^\[\]\n]{1,40}\]|\{\{[^{}\n]{1,40}\}\}|\{[^{}\n]{1,40}\}|<[\p{L}][\p{L} _'’-]{1,38}>`;
const nomDe = (trou: string) => trou.replace(/^[[{<]+|[\]}>]+$/g, "");
const VIDE = String.raw`undefined|null|NaN`;
const SALUT = String.raw`(?:bonjour|bonsoir|hello|hey|salut|coucou)`;

// ── Le prénom et la marque du destinataire ─────────────────────────────────
const GENERIQUE = /^(contact|hello|info|infos|bonjour|service|sav|support|client|clients|shop|boutique|commande|commandes|hey|coucou|salut|team|equipe|accueil|customer|care|web|store|sales|vente|ventes|mail|presse|press|pr|rp|partenariat|partenariats|partnership|partnerships|influence|influenceur|influenceurs|influencer|collab|collabs|collaboration|collaborations|marketing|com|communication|communications|social|media|creators?|admin|office|bureau|noreply)$/;
const PAS_UN_PRENOM = new Set(["service", "equipe", "team", "contact", "presse", "press", "relation", "relations", "marketing", "communication", "support", "info", "hello", "responsable", "direction", "directeur", "directrice", "bureau", "studio", "agence", "maison", "madame", "monsieur", "mme", "la", "le", "les", "aux", "influence", "partenariat", "partenariats", "client", "clients", "customer", "pole", "chef", "inconnu", "inconnue"]);

/**
 * Le prénom à écrire, seulement s'il est sûr : une personne avec prénom et nom dans la fiche, qui
 * n'est pas le nom de la marque, et une adresse à elle (jamais contact@ ou presse@).
 */
export function prenomSur(personne: string, email: string, marque = ""): string {
  const local = String(email ?? "").split("@")[0] ?? "";
  if (mots(local).some((m) => GENERIQUE.test(m))) return "";
  const noms = String(personne ?? "").trim().split(/\s+/);
  const p = noms[0] ?? "";
  if (noms.length < 2 || !/^\p{Lu}[\p{L}'’-]{1,24}$/u.test(p) || PAS_UN_PRENOM.has(plie(p))) return "";
  return mots(marque).includes(plie(p)) ? "" : p;
}

type Fiche = { email?: unknown; person?: unknown; brand?: unknown; tag?: unknown };

/** Ce qu'on sait du destinataire d'après sa fiche. Une fiche de créateur n'a jamais de « team ». */
export function infosDestinataire(emails: string[], fiches: Fiche[], createur = ""): Infos {
  const seul = emails.length === 1 ? emails[0].trim().toLowerCase() : "";
  const f = fiches.find((c) => String(c.email ?? "").trim().toLowerCase() === (seul || String(emails[0] ?? "").trim().toLowerCase()));
  if (!f) return createur ? { createur } : {};
  const pro = /marque|agence|pme|media/.test(plie(f.tag));
  const brut = String(f.brand ?? "").trim();
  // Un nom de marque lisible : pas une adresse, pas un nom de domaine, pas un @.
  const marque = pro && brut.length >= 2 && brut.length <= 60 && !/@|https?:|[[\]{}<>]|\.(com|fr|co|net|org|eu|io|paris)$/i.test(brut) ? brut : "";
  const prenom = seul && pro ? prenomSur(String(f.person ?? ""), seul, brut) : "";
  return { ...(prenom ? { prenom } : {}), ...(marque ? { marque } : {}), ...(createur ? { createur } : {}) };
}

// ── Remplir ────────────────────────────────────────────────────────────────
const SALUT_A_REFAIRE = new RegExp(String.raw`^(\s*${SALUT})\s+(?:(?:à\s+)?(?:toute\s+)?(?:la\s+team|l['’]équipe)\s*(?:de\s+|d['’])?)?(${TROU}|(?:${VIDE})(?![\p{L}\d]))(?=\s*[,!.:]|\s*$)`, "iu");
const TEAM_VIDE = new RegExp(String.raw`^(\s*${SALUT})\s+(?:à\s+)?(?:toute\s+)?la\s+team(?=\s*[,!.:]|\s*$)`, "iu");
const SALUT_VIDE = new RegExp(String.raw`^(\s*${SALUT})\s+,`, "iu");

/** La salutation : le prénom sûr, sinon « la team Nova », sinon « Bonjour, » ou « Hello ! ». */
function salutation(ligne: string, i: Infos): string {
  const nom = i.prenom || (i.marque ? `la team ${i.marque}` : "");
  const m = SALUT_A_REFAIRE.exec(ligne) ?? TEAM_VIDE.exec(ligne);
  if (m) {
    // Un trou qui n'est ni un prénom ni une marque : on ne devine pas.
    if (m[2] && !new RegExp(`^(?:${VIDE})$`, "i").test(m[2]) && !["prenom", "marque"].includes(champ(nomDe(m[2])) ?? "")) return ligne;
    const reste = ligne.slice(m[0].length);
    return nom ? `${m[1]} ${nom}${reste}` : `${m[1]}${reste.replace(/^\s+,/, ",")}`;
  }
  return ligne.replace(SALUT_VIDE, nom ? `$1 ${nom},` : "$1,");
}

/** Le texte sans champ vide, quand la valeur ou un repli correct existe. Le reste est laissé tel quel. */
export function remplirChamps(texte: string, i: Infos): string {
  const lignes = String(texte ?? "").split("\n");
  const k = lignes.findIndex((l) => l.trim());
  if (k >= 0) lignes[k] = salutation(lignes[k], i);
  return lignes.join("\n").replace(new RegExp(String.raw`([ \t]*,)?([ \t]*)(${TROU})`, "gu"), (tout, virgule = "", espace = "", trou: string) => {
    const c = champ(nomDe(trou));
    if (c === "marque" && i.marque) return `${virgule}${espace}${i.marque}`;
    if (c === "createur" && i.createur) return `${virgule}${espace}${i.createur}`;
    // « Merci [prénom] ! » ou « Tes collabs, [prénom] » : la phrase tient sans le prénom.
    if (c === "prenom") return i.prenom ? `${virgule}${espace}${i.prenom}` : "";
    return tout;
  });
}

// ── Ce qui reste ───────────────────────────────────────────────────────────
/** Le champ oublié, en clair, ou null. Seulement des signes certains. */
export function champOublie(texte: string): string | null {
  const t = String(texte ?? "");
  for (const m of t.matchAll(new RegExp(TROU, "gu"))) if (champ(nomDe(m[0]))) return m[0];
  const tete = t.split("\n").find((l) => l.trim()) ?? "";
  if (new RegExp(String.raw`^\s*${SALUT}\s+(?:la\s+team\s+)?(?:${VIDE})(?![\p{L}\d])`, "iu").test(tete)) return tete.trim().slice(0, 40);
  if (TEAM_VIDE.test(tete) || SALUT_VIDE.test(tete)) return `${tete.trim().slice(0, 40)} (salutation vide)`;
  return /\bundefined\b/.test(t) ? "undefined" : null;
}

/** Refus d'un mail où un champ est resté vide (objet compris, sauf dans une réponse : il vient de l'autre). */
export function refusChampVide(objet: string, texte: string, reponse: boolean): string | null {
  const dansObjet = reponse ? null : champOublie(objet);
  const c = dansObjet ?? champOublie(texte);
  return c ? `un champ est resté vide dans ${dansObjet ? "l'objet" : "le texte"} : « ${c} ». Complète-le ou retire la phrase` : null;
}

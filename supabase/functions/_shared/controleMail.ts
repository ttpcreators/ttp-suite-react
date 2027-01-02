// ============================================================================
// _shared/controleMail.ts : les erreurs bêtes d'un mail, arrêtées avant le brouillon (demande de
// Marc, 1er décembre 2026 : Alfred écrit à sa place, une erreur de prénom ou de date fait amateur).
//   • le prénom du « Bonjour Léa » n'est pas celui du destinataire (fiche contact, roster, adresse) ;
//   • le mail parle d'une autre marque de l'agence que celle du destinataire, sans jamais citer la sienne ;
//   • « jeudi 12 » alors que le 12 tombe un vendredi.
// Chaque contrôle se tait quand il ne sait pas (pas de fiche, pas de prénom lisible) : il ne
// refuse que ce qui est sûrement faux. Logique PURE, testée par controleMail.test.ts.
// ============================================================================

const plie = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const mots = (s: unknown) => plie(s).split(/[^a-z0-9]+/).filter(Boolean);

// ── 1. Le prénom de la salutation ──────────────────────────────────────────
const SALUT = /^\s*(?:bonjour|bonsoir|hello|hi|hey|salut|coucou|cher|chère|dear)\s+([\p{L}][\p{L}'’-]{1,30})/iu;
const PAS_UN_PRENOM = new Set(["a", "à", "tous", "toutes", "tout", "le", "la", "les", "l", "madame", "monsieur", "mme", "m", "team", "equipe", "équipe", "everyone", "all", "there", "again", "et", "the"]);

/** Le prénom salué en tête du mail, ou null. */
export function prenomSalue(texte: string): string | null {
  const m = SALUT.exec(String(texte ?? "").split("\n").find((l) => l.trim()) ?? "");
  if (!m) return null;
  const p = plie(m[1]).replace(/['’-].*$/, "");
  return p.length >= 2 && !PAS_UN_PRENOM.has(p) ? p : null;
}

/** Les noms connus de chaque destinataire : fiche contact, roster, et l'adresse elle-même (julie.martin@). */
export type Destinataire = { email: string; noms: string[] };

export function refusPrenom(texte: string, dest: Destinataire[]): string | null {
  const p = prenomSalue(texte);
  if (!p || !dest.length) return null;
  const connus = dest.flatMap((d) => [...d.noms.flatMap(mots), ...mots(String(d.email).split("@")[0])]);
  // Rien de lisible sur le destinataire (adresse « contact@ », sans fiche) : on ne sait pas.
  const avecNom = dest.some((d) => d.noms.some((n) => mots(n).length));
  if (connus.includes(p)) return null;
  if (!avecNom) return null;
  const qui = dest.map((d) => `${d.email}${d.noms.length ? ` (${d.noms[0]})` : ""}`).join(", ");
  return `Brouillon non créé : le mail salue « ${p.charAt(0).toUpperCase()}${p.slice(1)} » mais va à ${qui}. Vérifie le destinataire ou le prénom.`;
}

// ── 2. La marque ───────────────────────────────────────────────────────────
/**
 * Le mail cite une autre marque connue de l'agence que celle du destinataire, sans jamais citer
 * la sienne : refus. `marqueDestinataire` : la marque de sa fiche contact (vide : on ne sait pas).
 */
export function refusMarque(objet: string, texte: string, marqueDestinataire: string, marquesConnues: string[]): string | null {
  const m = plie(marqueDestinataire).trim();
  // Une fiche créée depuis un mail porte l'adresse à la place de la marque : on ne sait pas non plus.
  if (m.length < 3 || m.includes("@")) return null;
  const t = ` ${mots(`${objet} ${texte}`).join(" ")} `;
  const cite = (nom: string) => {
    const k = mots(nom).join(" ");
    return k.length >= 4 && t.includes(` ${k} `);
  };
  if (cite(marqueDestinataire)) return null;
  // « Nova » et « Nova Paris » sont la même marque : un mot de 4 lettres en commun suffit à l'écarter.
  const siens = new Set(mots(marqueDestinataire).filter((w) => w.length >= 4));
  const memeMarque = (x: string) => plie(x).trim() === m || mots(x).some((w) => siens.has(w));
  if (marquesConnues.some((x) => memeMarque(x) && cite(x))) return null;
  const autres = [...new Set(marquesConnues.filter((x) => !memeMarque(x) && cite(x)))];
  if (!autres.length) return null;
  return `Brouillon non créé : le mail va chez ${marqueDestinataire} mais parle de ${autres.slice(0, 3).join(", ")}, sans citer ${marqueDestinataire}. Mauvaise marque ou mauvais destinataire ?`;
}

/**
 * Le destinataire est une agence (étiquette « Agence », fonction « Agence RP », nom « … Agency ») :
 * elle écrit au nom des marques de ses clients, donc un mail qui ne parle que de la marque cliente
 * est normal (8 décembre 2026 : une vingtaine de refus à tort, agence → marque qu'elle représente).
 */
export function estAgence(fiche: { tag?: unknown; role?: unknown; brand?: unknown }): boolean {
  const t = ` ${mots(`${fiche.tag ?? ""} ${fiche.role ?? ""} ${fiche.brand ?? ""}`).join(" ")} `;
  return /\s(agence|agency|agences|agencies)\s/.test(t);
}

// ── 3. Le jour et la date ──────────────────────────────────────────────────
const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MOIS = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];
const DATE_JOUR = new RegExp(`\\b(${JOURS.join("|")})\\s+(\\d{1,2})(?:er)?(?:\\s+(${MOIS.join("|")}))?(?:\\s+(20\\d\\d))?\\b`, "g");

/** La date visée : le mois et l'année donnés, sinon la prochaine date qui porte ce numéro (aujourd'hui compris). */
function dateVisee(j: number, mois: number | null, annee: number | null, auj: Date): Date | null {
  const y0 = auj.getUTCFullYear();
  const m0 = auj.getUTCMonth();
  const d0 = auj.getUTCDate();
  if (mois !== null) {
    let d = new Date(Date.UTC(annee ?? y0, mois, j));
    // Sans année, une date passée depuis plus de deux mois est celle de l'année suivante
    // (« jeudi 8 janvier » écrit en décembre).
    if (annee === null && d.getTime() < auj.getTime() - 60 * 86400000) d = new Date(Date.UTC(y0 + 1, mois, j));
    return d.getUTCDate() === j ? d : null;
  }
  for (let k = 0; k < 3; k++) {
    const mm = m0 + k;
    const d = new Date(Date.UTC(y0, mm, j));
    if (d.getUTCDate() !== j) continue;
    if (k === 0 && j < d0) continue;
    return d;
  }
  return null;
}

/** Le premier « jour + numéro » qui ne tombe pas le bon jour de la semaine, sinon null. */
export function refusDate(objet: string, texte: string, aujourdhui: Date): string | null {
  const t = plie(`${objet}\n${texte}`);
  for (const m of t.matchAll(DATE_JOUR)) {
    const j = Number(m[2]);
    if (j < 1 || j > 31) continue;
    const mois = m[3] ? MOIS.indexOf(m[3]) : null;
    const d = dateVisee(j, mois, m[4] ? Number(m[4]) : null, aujourdhui);
    if (!d) continue;
    const vrai = JOURS[d.getUTCDay()];
    if (vrai !== m[1]) {
      const quand = `${j} ${MOIS[d.getUTCMonth()].replace("fevrier", "février").replace("aout", "août").replace("decembre", "décembre")} ${d.getUTCFullYear()}`;
      return `Brouillon non créé : « ${m[1]} ${j}${m[3] ? ` ${m[3]}` : ""} » ne tombe pas juste, le ${quand} est un ${vrai}. Corrige le jour ou la date.`;
    }
  }
  return null;
}

// ============================================================================
// _shared/cciCreateur.ts : le créateur en copie cachée de ses mails, tout seul (demande de Marc,
// 1er décembre 2026 : « chaque créateur mis en Cci automatiquement sur les mails qui le
// concernent », sauf l'argent).
// ----------------------------------------------------------------------------
// creer_brouillon_mail ajoute l'adresse du créateur concerné (paramètre `createur`, son @, son
// media kit, son alias) en Cci, jamais en copie visible : la marque ne voit pas son adresse et
// ses réponses ne lui arrivent pas. Pas d'ajout quand :
//   • le mail parle d'argent ou de négociation (prix, cachet, devis, facture, droits, contrat,
//     exclusivité) ou annonce un refus : ces échanges restent entre l'agence et la marque ;
//   • on écrit AU créateur, depuis SA boîte ou en son nom (alias) : il a déjà le mail ;
//   • `sans_createur` (Marc ne veut pas qu'il le voie) ;
//   • il est déjà en À, Cc ou Cci.
// Un Cci demandé à la main (« mets Léa en copie ») reste toujours, même sur un mail d'argent.
// Règles PURES, testées par cciCreateur.test.ts.
// ============================================================================

export type FicheCci = { name: string; email?: unknown; email_pro?: unknown };

const mail = (s: unknown) => String(s ?? "").trim().toLowerCase().replace(/^.*<([^>]+)>.*$/, "$1");
const valide = (s: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s);

// Bornes de mot qui tiennent compte des accents (\b de JavaScript s'arrête sur « é »).
const mot = (corps: string) => new RegExp(`(^|[^\\p{L}\\d])(${corps})(?=$|[^\\p{L}\\d])`, "iu");
const ARGENT = [
  mot("prix|tarifs?|tarification|cachets?|budgets?|r[ée]mun[ée]r\\p{L}*|devis|factur\\p{L}*|paiements?|payer|virements?|honoraires|commissions?|co[uû]ts?|montants?"),
  mot("n[ée]goci\\p{L}*|contre[- ]?propos\\p{L}*|contrats?|avenants?|exclusivit[ée]s?|cessions?|droits? (d'|de |à l')(usage|diffusion|exploitation|image|utilisation)"),
  mot("HT|TTC|euros?|k€"),
  /\d\s?€|€\s?\d/,
];
const REFUS = mot("malheureusement|refus\\p{L}*|d[ée]clin\\p{L}*|pas retenu\\p{L}*|pas donner suite|ne donnerons pas suite|pas de suite favorable");

// Un mail qui présente l'agence ou plusieurs créateurs (« notre roster », « nos talents ») ne
// concerne plus un créateur en particulier (demande de Marc, 1er décembre 2026 : un contact
// trouvé grâce à la demande reçue par Léa, à qui il propose tout le roster : Léa n'a pas à le voir).
const ROSTER = mot(
  "(notre|le|tout le) roster|nos (cr[ée]ateur(rice)?s|cr[ée]atrices|talents|profils|influenceu(r|se)s|athl[eè]tes|sportifs)|nos media ?kits|(plusieurs|d'autres|autres) (cr[ée]ateur(rice)?s|cr[ée]atrices|talents|profils)|(s[ée]lection|catalogue) de (cr[ée]ateur(rice)?s|talents|profils)|l'agence et (ses|nos) talents",
);

// La ligne du media kit commun, en bas d'un mail sur UN créateur (son media kit à lui, un seul, au dessus) :
// elle accompagne, elle n'en fait pas un mail de roster. Le créateur y perdait sa copie, et le mail était
// refusé depuis talent@. Le lien seul sur sa ligne : celle qui l'annonce suit.
// Sans ce media kit personnel avant lui, le lien commun présente tout le monde, en français ou en anglais :
// « suite à votre échange avec Zoé, voici mes autres créateurs : <lien> » ne part jamais chez Zoé.
const LIEN_COMMUN = /(?:^[^\n]*:[ \t]*\r?\n\s*)?^[^\n]*ttpcreators\.pro\/mediakit\/agence(?![a-z0-9-])[^\n]*$/gimu;
const MEDIA_KITS = /ttpcreators\.pro\/mediakit\/([a-z0-9-]+)/gi;

/** Le mail parle du roster ou de plusieurs créateurs : personne n'est mis en copie automatiquement. */
export function sujetRoster(objet: string, texte: string, cites: string[] = []): boolean {
  const kits = [...texte.matchAll(MEDIA_KITS)].map((m) => m[1].toLowerCase());
  const commun = kits.indexOf("agence");
  if (new Set(cites).size >= 2 || commun === 0 || new Set(kits.filter((k) => k !== "agence")).size >= 2) return true;
  return ROSTER.test(`${objet}\n${texte.replace(LIEN_COMMUN, "")}`);
}

/**
 * La boîte d'un NOUVEAU mail (règle de Marc, 1er décembre 2026) : le roster ou l'agence en
 * général part de partnerships@ ; un mail pour un créateur précis part de talent@, avec lui en
 * copie cachée. null : pas d'avis (aucun créateur, réponse dans un fil, boîte d'un créateur).
 */
export function boiteAttendue(o: { boite: string; fil: boolean; roster: boolean; createurs: number }): "partnerships" | "talent" | null {
  if (o.fil || String(o.boite).includes("@")) return null;
  if (o.roster) return "partnerships";
  return o.createurs > 0 ? "talent" : null;
}

/** Ce mail parle d'argent, de négociation ou annonce un refus : le créateur n'est pas ajouté. */
export function sujetReserve(objet: string, texte: string): "argent" | "refus" | null {
  const t = `${objet}\n${texte}`;
  if (ARGENT.some((r) => r.test(t))) return "argent";
  if (REFUS.test(t)) return "refus";
  return null;
}

export type CciAuto = { cci: string[]; ajoutes: string[]; note: string };

/**
 * Les Cci du mail, avec le créateur concerné ajouté quand il le faut.
 * `createurs` : ceux que createursDuMail a reconnus (déjà sans ceux à qui l'on écrit).
 */
export function cciAvecCreateurs(o: {
  createurs: FicheCci[];
  cci: string[];
  a: string[];
  cc?: string[];
  objet: string;
  texte: string;
  /** La boîte d'envoi : l'adresse d'un créateur (sa boîte) ou partnerships / talent. */
  boite: string;
  /** Envoi au nom d'un créateur (`envoyer_en_tant_que`). */
  alias?: string;
  sansCreateur?: boolean;
  /** Les créateurs du roster cités dans le mail (nom complet ou prénom unique). */
  cites?: string[];
}): CciAuto {
  const cci = [...o.cci];
  const sans = (note = ""): CciAuto => ({ cci, ajoutes: [], note });
  if (!o.createurs.length) return sans();
  const noms = o.createurs.map((c) => c.name).join(", ");
  if (o.sansCreateur) return sans(`\nCopie cachée : ${noms} pas mis en copie (sans_createur).`);
  if (String(o.boite).includes("@") || mail(o.alias)) return sans();
  if (sujetRoster(o.objet, o.texte, [...o.createurs.map((c) => c.name), ...(o.cites ?? [])])) {
    const manuels = o.createurs.filter((c) => [mail(c.email), mail(c.email_pro)].some((x) => x && o.cci.map(mail).includes(x)));
    return manuels.length === o.createurs.length ? sans() : sans(`\nCopie cachée : personne en copie automatique, le mail présente plusieurs créateurs ou le roster (${noms} ne le reçoit pas).`);
  }
  const reserve = sujetReserve(o.objet, o.texte);
  const deja = new Set([...o.a, ...(o.cc ?? []), ...o.cci].map(mail));
  const ajoutes: string[] = [];
  const sansAdresse: string[] = [];
  const retenus: string[] = [];
  for (const c of o.createurs) {
    const adresses = [mail(c.email), mail(c.email_pro)].filter(valide);
    if (adresses.some((x) => deja.has(x))) continue;
    if (reserve) {
      retenus.push(c.name);
      continue;
    }
    if (!adresses.length) {
      sansAdresse.push(c.name);
      continue;
    }
    cci.push(adresses[0]);
    deja.add(adresses[0]);
    ajoutes.push(`${c.name} (${adresses[0]})`);
  }
  const notes: string[] = [];
  if (ajoutes.length) notes.push(`ajouté automatiquement : ${ajoutes.join(", ")}`);
  if (retenus.length) notes.push(`${retenus.join(", ")} pas mis en copie : le mail parle ${reserve === "argent" ? "d'argent ou de négociation" : "d'un refus"}, il reste entre l'agence et la marque`);
  if (sansAdresse.length) notes.push(`${sansAdresse.join(", ")} sans adresse sur sa fiche, pas mis en copie`);
  return { cci, ajoutes, note: notes.length ? `\nCopie cachée : ${notes.join(" ; ")}.` : "" };
}

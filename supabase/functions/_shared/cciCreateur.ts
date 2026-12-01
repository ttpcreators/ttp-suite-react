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
}): CciAuto {
  const cci = [...o.cci];
  const sans = (note = ""): CciAuto => ({ cci, ajoutes: [], note });
  if (!o.createurs.length) return sans();
  const noms = o.createurs.map((c) => c.name).join(", ");
  if (o.sansCreateur) return sans(`\nCopie cachée : ${noms} pas mis en copie (sans_createur).`);
  if (String(o.boite).includes("@") || mail(o.alias)) return sans();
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

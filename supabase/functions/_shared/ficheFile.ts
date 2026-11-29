// ============================================================================
// _shared/ficheFile.ts : une fiche contact pour chaque destinataire de la file d'envoi.
// ----------------------------------------------------------------------------
// Demande de Marc du 29/11 : une bonne part des mails de la file partaient vers des adresses
// sans fiche dans le carnet (contacts). Sans fiche, le suivi après envoi (touche, séquence,
// adresse marquée bonne), les relances et l'arrêt sur réponse ou sur rebond ne s'appliquent pas.
// Ici, la règle PURE : quelles fiches créer pour ces destinataires.
//   - comparaison d'adresse exacte (casse et espaces autour ignorés), jamais un motif ;
//   - jamais pour une adresse de l'agence (son domaine), la boîte qui envoie, un créateur du
//     roster (ses adresses), ni une adresse ou un domaine de la liste « ne plus contacter » ;
//   - une seule fiche par adresse, même si elle revient dans plusieurs mails ;
//   - marque devinée du domaine (« contact@nova-paris.fr » → « Nova Paris ») ; pour une
//     messagerie grand public : le nom du scouting, sinon le nom affiché, sinon l'adresse ;
//   - étiquette « File d'envoi » (TAG_FILE_ENVOI), et aucune touche à la création : la touche
//     « contact » est notée quand le mail part (suiviApresEnvoi, ttp-mcp/prospection.ts), donc
//     jamais pour un mail annulé.
// Testée par ficheFile.test.ts. Utilisée par ttp-mcp/envois.ts (programmer_envoi, puis juste
// avant chaque envoi de la file).
// ============================================================================

import { TAG_FILE_ENVOI } from "./contactTags.ts";
import { domaineSociete } from "./contactAjout.ts";
import { couper } from "./texteSur.ts";

/** Une adresse de la liste « ne plus contacter » (même forme que fileEnvoi.ts). */
export type Liste = { email: string | null; domaine: string | null }[];
/** Ce que le scouting sait d'une adresse (creator_pool : nom et compte). */
export type Connu = { nom?: string | null; handle?: string | null };

export type FicheFile = {
  brand: string;
  person: string | null;
  email: string;
  instagram: string | null;
  tag: string;
  tone: string;
  touches: unknown[];
};

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const net = (v: unknown) => String(v ?? "").trim().toLowerCase();

/** Deuxièmes niveaux courants : « marque.co.uk » donne « marque », pas « co ». */
const SECOND_NIVEAU = new Set(["co", "com", "net", "org", "gouv", "gov", "ac", "asso", "edu"]);

/** « contact@mail.nova-paris.co.uk » → « Nova Paris » ; "" pour une messagerie grand public ou un domaine illisible. */
export function marqueDuDomaine(email: string): string {
  const d = domaineSociete(email);
  if (!d) return "";
  const parts = d.split(".").filter(Boolean);
  if (parts.length < 2) return "";
  parts.pop();
  if (parts.length >= 2 && SECOND_NIVEAU.has(parts[parts.length - 1])) parts.pop();
  const label = parts[parts.length - 1] ?? "";
  const mots = label.split(/[-_]+/).filter(Boolean);
  if (!mots.length) return "";
  return mots.map((m) => m.charAt(0).toUpperCase() + m.slice(1)).join(" ");
}

/**
 * Les noms affichés d'un champ « Nom <a@b.fr>, c@d.fr » : adresse (minuscules) → nom, s'il y
 * en a un. Les guillemets autour du nom sont retirés ; un nom qui est une adresse est ignoré.
 */
export function nomsAffiches(champ: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const morceau of String(champ ?? "").split(",")) {
    const m = /^\s*"?([^"<]*?)"?\s*<\s*([^>]+)>\s*$/.exec(morceau);
    if (!m) continue;
    const email = net(EMAIL.exec(m[2])?.[0]);
    const nom = m[1].replace(/\s+/g, " ").trim();
    if (email && nom && !EMAIL.test(nom)) out.set(email, couper(nom, 120));
  }
  return out;
}

/** Compte Instagram du scouting en « @compte », ou null. */
function arobase(handle: unknown): string | null {
  const h = net(handle).replace(/^@+/, "");
  return /^[a-z0-9._]{1,30}$/.test(h) ? `@${h}` : null;
}

/**
 * Les fiches à créer pour ces destinataires. `champs` = les champs « À » et « Cc » des mails
 * (avec les noms affichés), `existants` = les adresses déjà au carnet (lues par comparaison
 * exacte), `exclues` = la boîte qui envoie et les adresses des créateurs du roster, `connus` =
 * ce que le scouting sait de certaines adresses.
 */
export function fichesAManquer(p: {
  champs: readonly string[];
  existants: readonly (string | null | undefined)[];
  liste: Liste;
  agence: string;
  exclues?: readonly (string | null | undefined)[];
  connus?: ReadonlyMap<string, Connu>;
}): FicheFile[] {
  const agence = net(p.agence).replace(/^@/, "");
  const deja = new Set([...p.existants, ...(p.exclues ?? [])].map(net).filter(Boolean));
  const listeEmails = new Set(p.liste.map((x) => net(x.email)).filter(Boolean));
  const listeDomaines = new Set(p.liste.map((x) => net(x.domaine).replace(/^@/, "")).filter(Boolean));
  const out: FicheFile[] = [];
  for (const champ of p.champs) {
    const noms = nomsAffiches(champ);
    for (const m of String(champ ?? "").matchAll(new RegExp(EMAIL.source, "g"))) {
      const email = net(m[0]);
      const domaine = email.split("@")[1] ?? "";
      if (!domaine || domaine === agence || deja.has(email)) continue;
      if (listeEmails.has(email) || listeDomaines.has(domaine)) continue;
      deja.add(email);
      const connu = p.connus?.get(email);
      const nomConnu = couper(String(connu?.nom ?? "").replace(/\s+/g, " ").trim(), 120);
      const instagram = arobase(connu?.handle);
      const affiche = noms.get(email) ?? "";
      const brand = marqueDuDomaine(email) || nomConnu || instagram || affiche || email;
      out.push({
        brand: couper(brand, 120),
        person: affiche || (nomConnu && nomConnu !== brand ? nomConnu : "") || null,
        email,
        instagram,
        tag: TAG_FILE_ENVOI,
        tone: "cyan",
        touches: [],
      });
    }
  }
  return out;
}

/** Le compte rendu d'une création, pour la réponse de programmer_envoi ("" si rien n'a été créé). */
export function texteFiches(fiches: readonly Pick<FicheFile, "brand" | "email">[]): string {
  if (!fiches.length) return "";
  const cites = fiches.slice(0, 5).map((f) => `${f.brand} (${f.email})`).join(", ");
  return `Fiche contact créée pour ${fiches.length} destinataire(s) qui n'en avai(en)t pas, étiquette « ${TAG_FILE_ENVOI} » : ${cites}${fiches.length > 5 ? ", …" : ""}.`;
}

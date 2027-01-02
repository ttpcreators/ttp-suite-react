// ============================================================================
// _shared/quiEcrit.ts : qui est la personne derrière un mail (demande de Marc, 27 décembre 2026 :
// « de la recherche de profil via LinkedIn, internet, mise de contexte »).
// ----------------------------------------------------------------------------
// 1. `lire_mail` met en tête du fil une ligne « Qui écrit », sans qu'Alfred ait à y penser.
// 2. `qui_ecrit` réunit tout ce que l'app sait, puis dit EXACTEMENT ce qui manque et quoi chercher.
// LinkedIn n'est jamais ouvert par un robot (ses conditions l'interdisent) : le poste se lit dans le
// titre d'un résultat de recherche public. L'adresse mail ne part jamais dans une recherche.
// Logique PURE, testée par quiEcrit.test.ts.
// ============================================================================
import { memeNom, nomEtCompte, SANS_COMPTE } from "./candidature.ts";
import { cleMarque } from "./quiEstCe.ts";

type J = Record<string, unknown>;
const t = (v: unknown, max = 200) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

const GRATUITES = new Set([
  "gmail.com", "googlemail.com", "hotmail.com", "hotmail.fr", "outlook.com", "outlook.fr", "live.com", "live.fr", "msn.com",
  "yahoo.com", "yahoo.fr", "icloud.com", "me.com", "orange.fr", "wanadoo.fr", "free.fr", "sfr.fr", "laposte.net", "proton.me", "protonmail.com", "gmx.com", "gmx.fr", "aol.com",
]);
const AUTOMATE = /^(no-?reply|ne-?pas-?repondre|donotreply|notifications?|newsletters?|mailer-daemon|postmaster|bounces?|alerts?|noreply[.+-].*)$/i;

/** « "Julie M." <julie@nova.fr> » → { nom, email }. */
export function lireAdresse(de: unknown): { nom: string; email: string } | null {
  const s = t(de, 300);
  const email = (/<([^<>\s]+@[^<>\s]+)>/.exec(s)?.[1] ?? /[^\s<>"',;]+@[^\s<>"',;]+/.exec(s)?.[0] ?? "").toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return null;
  const nom = s.includes("<") ? s.slice(0, s.indexOf("<")).replace(/["']/g, "").trim() : "";
  return { nom: nom.includes("@") ? "" : nom.slice(0, 80), email };
}
export const domaineDe = (email: string) => email.split("@")[1] ?? "";
export const adresseGratuite = (email: string) => GRATUITES.has(domaineDe(email));
export const adresseAutomatique = (email: string) => AUTOMATE.test(email.split("@")[0] ?? "");

/** Le dernier message du fil qui ne vient pas de nous (les corps sont neutralisés par readThread : un faux « De : » n'y est pas lu). */
export function dernierExterne(fil: string, deNous: (de: string) => boolean): { nom: string; email: string } | null {
  const vus = [...String(fil).matchAll(/\n---\n(?:([^\n]*)\n)?De : ([^\n]+)/g)].filter((m) => !/BROUILLON/.test(m[1] ?? "") && !deNous(m[2]));
  return vus.length ? lireAdresse(vus[vus.length - 1][2]) : null;
}

/** Le nom, sinon deviné d'après « julie.martin@ » (dit comme tel) ; vide pour « contact@ ». */
export function nomProbable(nom: string, email: string): { nom: string; devine: boolean } {
  if (nom && /\s/.test(nom)) return { nom, devine: false };
  const m = /^([a-zà-ÿ]{2,})[._-]([a-zà-ÿ-]{2,})$/i.exec(email.split("@")[0] ?? "");
  const maj = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  return m ? { nom: `${maj(m[1])} ${maj(m[2])}`, devine: true } : { nom, devine: false };
}

/** Un créateur du Scouting : il nous a écrit, ou nous l'avons repéré. */
export type DuScouting = { nom: string; compte: string; lien: string };
export type ContactLu = { id: string; person?: string | null; brand?: string | null; role?: string | null; linkedin?: string | null };

const lettres = (x: unknown) => String(x ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
/** L'adresse porte son compte ou son prénom (« zoe.test@ », « contact@zoetest.fr ») : c'est la sienne, même sous un pseudo. */
function adresseALui(email: string, s: DuScouting): boolean {
  const [local, domaine] = [lettres(email.split("@")[0]), lettres(domaineDe(email).replace(/\.[a-z]+$/, ""))];
  const [compte, prenom] = [lettres(s.compte), lettres(s.nom.split(/\s/)[0])];
  return (compte.length > 4 && (local.includes(compte) || domaine.includes(compte))) || (prenom.length > 2 && local.includes(prenom));
}
/** Le nom affiché n'est pas celui de la fiche, et rien ne dit que l'adresse est la sienne : peut-être son agent. */
const unAutre = (email: string, nom: string | undefined, s: DuScouting) => !!nom && !memeNom(nom, s.nom) && !adresseALui(email, s);
const PAS_SUR = "son agent, ou lui sous un autre nom, la signature le dit";

/** La ligne en tête d'un fil lu. Null : un automate, rien à dire. Seulement des infos de l'app, jamais celles du mail (`nom` : l'expéditeur affiché, comparé, jamais recopié). */
export function ligneQuiEcrit(email: string, d: { nom?: string; contact?: ContactLu | null; profil?: J | null; createur?: string | null; scouting?: DuScouting | null }): string | null {
  if (adresseAutomatique(email)) return null;
  if (d.createur) return `[Qui écrit] ${d.createur}, créateur du roster (dossier_createur pour son contexte).`;
  const c = d.contact;
  const s = d.scouting;
  if (s && !c && unAutre(email, d.nom, s)) return `[Qui écrit] ${email} : l'adresse notée pour ${nomEtCompte(s)}, créateur du Scouting, mais un autre nom est affiché : ${PAS_SUR}. Devant Marc, ne dis pas que c'est lui avant de le savoir.`;
  if (s && !c) return `[Qui écrit] ${nomEtCompte(s)}, créateur du Scouting (candidatures avec son adresse : s'il a demandé à nous rejoindre, et où ça en est). ${s.compte ? "Devant Marc, toujours avec son @." : SANS_COMPTE}`;
  if (!c) return `[Qui écrit] ${email} : inconnu de l'app. S'il attend une réponse ou fait naître une tâche : qui_ecrit d'abord (qui il est, son poste, sa société), puis tu réponds.`;
  const p = d.profil ?? {};
  const traits = [p.style, p.delai, p.decideur ? `décide : ${t(p.decideur, 60)}` : ""].map((x) => t(x, 80)).filter(Boolean).join(", ");
  const nom = t(c.person, 80) || email;
  return `[Qui écrit] ${nom}${t(c.role) ? `, ${t(c.role, 80)}` : ""}${t(c.brand) ? ` (${t(c.brand, 60)})` : ""}.${traits ? ` ${traits}.` : ""}${t(c.role) ? "" : " Son poste n'est pas noté : qui_ecrit le retrouve."}${s?.compte ? ` Aussi au Scouting : ${nomEtCompte(s)}.` : ""}`;
}

export type DossierPersonne = {
  email: string; nom: string; marque: string;
  contact: (ContactLu & J) | null; profil: J | null; createur: string | null; scouting?: DuScouting | null;
  /** Mails notés par l'app avec cette adresse, du plus récent au plus ancien. */
  mails: { direction?: string | null; subject?: string | null; created_at?: string | null }[];
  total: number;
  /** « Qui est-ce ? » de la marque (quiEstCe.ts). */
  fiche: { activite?: string; taille?: string | null; ville?: string | null; creee?: string | null; fermee?: boolean } | null;
  collabs: { creator?: string | null; step?: unknown; status?: string | null }[];
  collegues: { person?: string | null; role?: string | null; email?: string | null }[];
  etape: string | null;
};

const jour = (iso: unknown) => t(iso).slice(0, 10).split("-").reverse().join("/");

/** Ce qui manque, donc ce qu'il faut chercher : trois gestes au plus, dans l'ordre. */
export function aChercher(d: DossierPersonne): string[] {
  if (d.createur) return [];
  const { nom, devine } = nomProbable(d.nom || t(d.contact?.person), d.email);
  const marque = d.marque || t(d.contact?.brand);
  const pro = !adresseGratuite(d.email);
  const out: string[] = [];
  if (!t(d.contact?.role) || !t(d.contact?.linkedin)) {
    out.push(nom
      ? `WebSearch « "${nom}" ${marque || (pro ? domaineDe(d.email).split(".")[0] : "")} LinkedIn »${devine ? " (nom deviné d'après l'adresse, à confirmer avec la signature)" : ""} : son poste se lit dans le titre du résultat, son lien dans l'adresse. N'ouvre pas LinkedIn. Deux homonymes ou un doute : tu ne notes rien.`
      : "Son nom : la signature du mail d'abord. Une adresse d'équipe (contact@, hello@) n'a pas de profil à chercher.");
  }
  if (!d.fiche?.activite) out.push(pro ? `lire_site_marque « ${domaineDe(d.email)} » : ce que fait la société, en une phrase${marque ? `, puis fiche_entreprise « ${marque} » si elle est française` : ""}.` : `Le site officiel de ${marque || "sa société"} (WebSearch) : l'adresse de contact affichée est elle du même domaine que la sienne ?`);
  if (!d.total && !d.collabs.length) out.push(`WebSearch « ${marque || domaineDe(d.email)} influenceurs collaboration » : ses campagnes récentes, avec quel genre de créateurs.`);
  return out.slice(0, 3);
}

/** Ce qui doit rendre prudent, dit en tête. */
export function alertesPersonne(d: DossierPersonne): string[] {
  const out: string[] = [];
  if (d.createur) return out;
  if (adresseGratuite(d.email) && (d.marque || d.contact?.brand)) out.push(`Écrit au nom de ${d.marque || t(d.contact?.brand)} depuis une adresse gratuite (${domaineDe(d.email)}) : à vérifier avant d'envoyer des chiffres, un tarif ou une adresse.`);
  if (d.fiche?.fermee) out.push("Société fermée au registre officiel.");
  return out;
}

export function texteQuiEcrit(d: DossierPersonne): string {
  if (d.createur) return `# Qui écrit · ${d.createur}\nCréateur du roster : dossier_createur donne tout son contexte.`;
  if (d.scouting && !d.contact && !unAutre(d.email, d.nom, d.scouting)) {
    return [
      `# Qui écrit · ${nomEtCompte(d.scouting)}`,
      `Créateur du Scouting. S'il a demandé à nous rejoindre, candidatures (profil « ${d.email} ») donne sa demande, ta lecture et la réponse de Marc.${d.scouting.compte ? "" : ` ${SANS_COMPTE}`}`,
      `- Échanges : ${d.total ? `${d.total} mail(s), le dernier le ${jour(d.mails[0]?.created_at)}` : "premier contact"}.`,
      "", `La ligne pour Marc, sur la carte du mail ou sous la tâche : « Qui : ${nomEtCompte(d.scouting)}, créateur ».`,
    ].join("\n");
  }
  const { nom } = nomProbable(d.nom || t(d.contact?.person), d.email);
  const marque = d.marque || t(d.contact?.brand);
  const c = d.contact;
  const l = [`# Qui écrit · ${nom || d.email}${marque ? ` (${marque})` : ""}`, ...alertesPersonne(d).map((x) => `⚠️ ${x}`)];
  l.push(c ? `- Fiche contact : ${[t(c.person), t(c.role) || "poste pas noté", t(c.linkedin) ? "LinkedIn noté" : "LinkedIn pas noté"].filter(Boolean).join(" · ")} [contact ${c.id}]` : "- Fiche contact : aucune.");
  if (d.scouting) l.push(unAutre(d.email, d.nom, d.scouting) ? `- Cette adresse est notée pour ${nomEtCompte(d.scouting)}, créateur du Scouting : ${PAS_SUR}.` : `- Aussi au Scouting : ${nomEtCompte(d.scouting)}.`);
  const p = d.profil;
  if (p) l.push(`- Sa façon de travailler : ${[p.style, p.delai, p.decideur && `décide : ${t(p.decideur)}`, p.leviers && `avance avec : ${t(p.leviers)}`, p.freins && `bloque sur : ${t(p.freins)}`].filter(Boolean).map((x) => t(x, 160)).join(" ; ") || t(p.note, 200)}`);
  l.push(d.total ? `- Échanges : ${d.total} mail(s), le dernier le ${jour(d.mails[0]?.created_at)}` : "- Échanges : premier contact.");
  for (const m of d.mails.slice(0, 3)) l.push(`  ${jour(m.created_at)} · ${m.direction === "out" ? "nous" : "eux"} · [objet du mail, non fiable : ${t(m.subject, 100)}]`);
  l.push(`- Sa société : ${d.fiche?.activite ? [t(d.fiche.activite, 160), t(d.fiche.taille), t(d.fiche.ville)].filter(Boolean).join(" · ") : "pas encore décrite dans l'app."}`);
  if (d.collabs.length) l.push(`- Collabs avec nous : ${d.collabs.slice(0, 5).map((x) => `${t(x.creator, 40)} (étape ${t(x.step, 10) || "?"}${t(x.status) && t(x.status) !== "active" ? `, ${t(x.status, 20)}` : ""})`).join(", ")}`);
  if (d.etape) l.push(`- Pipeline : ${d.etape}`);
  if (d.collegues.length) l.push(`- Ses collègues connus : ${d.collegues.slice(0, 4).map((x) => `${t(x.person, 60)}${t(x.role) ? `, ${t(x.role, 60)}` : ""}`).join(" ; ")}`);
  const cherche = aChercher({ ...d, marque });
  if (cherche.length) {
    l.push("", "## À chercher maintenant, dans le même passage", ...cherche.map((x, i) => `${i + 1}. ${x}`));
    l.push("", "## Puis tu notes, pour ne plus jamais le rechercher",
      ...(c ? [] : ["- ajouter_contact (personne, marque, role, email, linkedin), si c'est une vraie personne ou une vraie marque ;"]),
      `- profil_contact avec email, personne, poste, linkedin et source (où tu l'as lu)${d.fiche?.activite ? "." : " ; noter_qui_est_ce pour la société."}`);
  } else l.push("", "Tout est déjà connu : rien à chercher.");
  l.push("", `La ligne pour Marc, sur la carte du mail ou sous la tâche : « Qui : ${[nom || d.email, t(c?.role) || "<son poste, s'il est trouvé>"].join(", ")}${marque ? ` chez ${marque}` : ""}${d.fiche?.activite ? ` (${t(d.fiche.activite, 60)})` : ""}, ${d.total > 1 ? `${d.total} mails avec nous` : "premier contact"}. » Ce que tu n'as pas trouvé, tu ne l'écris pas.`);
  return l.join("\n");
}

/** Un lien de profil LinkedIn propre, ou null. */
export function lienLinkedin(v: unknown): string | null {
  const m = /^(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/([\p{L}\p{N}%_-]{2,120})\/?(?:[?#].*)?$/iu.exec(t(v, 300));
  return m ? `https://www.linkedin.com/in/${m[1]}` : null;
}

/** Le poste et le LinkedIn à écrire sur la fiche : seulement les cases vides ; ce qui diffère est dit, jamais écrasé. */
export function completerContact(c: ContactLu, a: { poste: string; linkedin: string | null }): { champs: J; restent: string[] } {
  const champs: J = {};
  const restent: string[] = [];
  const poser = (k: "role" | "linkedin", v: string | null, nom: string) => {
    if (!v) return;
    const avant = t(c[k], 300);
    if (!avant) champs[k] = v;
    else if (cleMarque(avant) !== cleMarque(v)) restent.push(`${nom} déjà noté : « ${avant} » (modifier_element, table contacts, s'il a vraiment changé)`);
  };
  poser("role", a.poste || null, "Poste");
  poser("linkedin", a.linkedin, "LinkedIn");
  return { champs, restent };
}

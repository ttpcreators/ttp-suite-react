// ============================================================================
// _shared/mailCreateur.ts : un mail écrit À un créateur ne parle que de lui (demande de Marc,
// 1er décembre 2026, avant de laisser Alfred faire le relais entre les marques et les créateurs).
// ----------------------------------------------------------------------------
// Même esprit que les tâches visibles (tacheDiscrete.ts), pour creer_brouillon_mail : quand un
// créateur du roster est en À ou en Cc, le brouillon est refusé s'il cite
//   • un autre créateur du roster (nom complet, ou prénom qui ne désigne que lui) ;
//   • un taux de commission ;
//   • un montant, sauf `montant_ok` (son propre cachet, vérifié pour CE mail).
// Le refus dit QUOI (« Léna Test, un montant »), jamais la valeur. Logique PURE, testée par
// mailCreateur.test.ts.
// ============================================================================

import { createursCites, indiscretionsTexte } from "./controleCreateurs.ts";
import { foldName } from "./exclusivites.ts";

export type FicheMail = { name: string; email?: unknown; email_pro?: unknown };

const mail = (s: unknown) => String(s ?? "").trim().toLowerCase().replace(/^.*<([^>]+)>.*$/, "$1");
const prenom = (nom: string) => foldName(nom).split(" ")[0] ?? "";

/** Les créateurs du roster à qui le mail est adressé (leurs adresses en À ou en Cc). */
export function createursDestinataires(roster: FicheMail[], adresses: string[]): FicheMail[] {
  const a = new Set(adresses.map(mail).filter(Boolean));
  return roster.filter((c) => [c.email, c.email_pro].some((e) => mail(e) && a.has(mail(e))));
}

/** Les autres créateurs cités : nom complet, ou prénom porté par un seul créateur du roster. */
export function autresCites(texte: string, roster: string[], lecteurs: string[]): string[] {
  const out = createursCites(texte, roster, lecteurs);
  const plis = ` ${foldName(texte).replace(/[^a-z0-9]+/g, " ")} `;
  const prenomsLecteurs = new Set(lecteurs.map(prenom));
  const compte = new Map<string, number>();
  for (const n of roster) compte.set(prenom(n), (compte.get(prenom(n)) ?? 0) + 1);
  for (const n of roster) {
    const p = prenom(n);
    if (p.length < 3 || compte.get(p) !== 1 || prenomsLecteurs.has(p)) continue;
    if (lecteurs.some((l) => foldName(l) === foldName(n)) || out.includes(n)) continue;
    if (plis.includes(` ${p} `)) out.push(n);
  }
  return out;
}

/** Message de refus du brouillon, ou null : il peut être préparé. */
export function refusMailCreateur(o: { lecteurs: string[]; roster: string[]; objet: string; texte: string; montantOk?: boolean; titleCase?: (s: string) => string }): string | null {
  if (!o.lecteurs.length) return null;
  const tc = o.titleCase ?? ((s: string) => s);
  const t = `${o.objet}\n${o.texte}`;
  const raisons: string[] = [];
  const autres = autresCites(t, o.roster, o.lecteurs);
  if (autres.length) raisons.push(`un autre créateur (${autres.map(tc).join(", ")})`);
  const trouve = indiscretionsTexte(t);
  if (trouve.includes("commission")) raisons.push("un taux de commission");
  if (trouve.includes("montant") && !o.montantOk) raisons.push("un montant");
  if (!raisons.length) return null;
  const qui = o.lecteurs.map(tc).join(" et ");
  const sortie = raisons.length === 1 && raisons[0] === "un montant"
    ? " Si c'est son propre cachet, vérifié pour CE mail, rappelle avec montant_ok: true."
    : " Retire ce passage : un mail à un créateur ne parle que de lui.";
  return `Brouillon non créé : ce mail va à ${qui} et cite ${raisons.join(", ")}.${sortie}`;
}

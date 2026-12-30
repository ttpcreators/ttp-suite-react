// ============================================================================
// _shared/excluMail.ts : un mail qui propose un créateur à une marque interdite ne part pas.
// ----------------------------------------------------------------------------
// Constat du 23/12/2026 : un mail de prospection est parti pour un créateur sous exclusivité. La
// file d'envoi vérifiait le media kit, l'adresse et les doublons, jamais l'exclusivité. La règle :
//  - exclusivité CONFIRMÉE qui touche la marque du destinataire : le mail n'est ni préparé ni envoyé ;
//  - exclusivité à confirmer, ou sans concurrents saisis : le mail se prépare, avec une remarque.
//  - une RELANCE de la file est contrôlée comme un premier mail ; une réponse hors de la file ne
//    reçoit qu'une remarque : on doit pouvoir écrire à la marque que le créateur n'est pas libre.
// Le créateur : celui que kitGarde reconnaît (paramètre, @, lien de kit), ou son nom écrit dans le
// mail (createursCites) : une relance dit souvent « Zoé et Lumio », sans @ ni lien.
// La marque : celle de la fiche contact du destinataire, et le nom de son domaine (sans fiche).
// Le domaine seul ne compte que s'il est cité parmi les concurrents : lire un secteur dans une
// adresse serait deviner. Limite à dire à Marc : seules les exclusivités inscrites dans la page
// Exclusivités comptent. Logique PURE, testée par excluMail.test.ts ; lectures dans ttp-mcp/kitGarde.ts.
// ============================================================================

import { alertesExclu, sameBrand, texteAlerte, type Exclusivite } from "./exclusivites.ts";
import { cleSociete } from "./fileEnvoi.ts";

export type FicheMarque = { email?: string | null; brand?: string | null; tag?: string | null };
export type MarqueDuMail = { nom: string; secteurs: string[]; source: "fiche" | "domaine" };

/** « contact@maison-lumio.fr » → « maison lumio » ; vide pour une messagerie grand public. */
export function marqueDuDomaine(email: string): string {
  const cle = cleSociete(email);
  if (cle.includes("@")) return "";
  const parts = cle.split(".");
  // « news.lumio.co.uk » → « lumio » : l'extension double, puis le dernier nom avant l'extension.
  const fin = parts.length > 2 && /^(co|com|org|net)$/.test(parts[parts.length - 2]) ? 2 : 1;
  return (parts[parts.length - 1 - fin] ?? "").replace(/-/g, " ");
}

/** Les marques à qui ce mail écrit : fiches contact des destinataires, puis leurs domaines. */
export function marquesDuMail(destinataires: readonly string[], fiches: readonly FicheMarque[], agence: string): MarqueDuMail[] {
  const out = new Map<string, MarqueDuMail>();
  for (const brut of destinataires) {
    const e = (brut.match(/[^\s<>",;]+@[^\s<>",;]+/)?.[0] ?? "").toLowerCase();
    if (!e || e.split("@")[1] === agence.toLowerCase()) continue;
    for (const f of fiches) {
      const nom = String(f.brand ?? "").trim();
      if (!nom || String(f.email ?? "").trim().toLowerCase() !== e) continue;
      const deja = out.get(nom.toLowerCase());
      const secteurs = [...(deja?.secteurs ?? []), ...(f.tag?.trim() ? [f.tag.trim()] : [])];
      out.set(nom.toLowerCase(), { nom, secteurs, source: "fiche" });
    }
    const domaine = marqueDuDomaine(e);
    if (domaine && !out.has(domaine)) out.set(domaine, { nom: domaine, secteurs: [], source: "domaine" });
  }
  return [...out.values()];
}

const plie = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const echappe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Les créateurs du registre nommés dans l'objet ou le texte : nom complet, ou prénom seul s'il n'y
 * en a qu'un dans le roster (`roster` : tous les noms). « Bonjour Zoé » salue quelqu'un de la
 * marque : ce prénom là ne compte pas.
 */
export function createursCites(liste: readonly Pick<Exclusivite, "creator">[], roster: readonly string[], texte: string): string[] {
  const t = plie(texte);
  const cite = (mot: string) => new RegExp(`(?<![a-z0-9@._-])${echappe(mot)}(?![a-z0-9_@-]|\\.[a-z0-9])`).test(t);
  const saluts = "(?<!(?:bonjour|bonsoir|hello|salut|coucou|hi|chere?|merci)\\s+)";
  const prenom = (nom: string) => plie(nom).trim().split(/\s+/)[0] ?? "";
  const out = new Set<string>();
  for (const nom of liste.map((e) => e.creator.trim()).filter(Boolean)) {
    const p = prenom(nom);
    const seul = p.length >= 3 && new Set([...roster, nom].filter((n) => prenom(n) === p).map((n) => plie(n).trim())).size === 1;
    if (cite(plie(nom)) || (seul && new RegExp(`${saluts}(?<![a-z0-9@._-])${echappe(p)}(?![a-z0-9_@-]|\\.[a-z0-9])`).test(t))) out.add(nom);
  }
  return [...out];
}

/** Ce que le registre dit de ce mail : `refus` (il ne part pas) et `remarque` (à vérifier avant). */
export function controleExclusivites(o: { createurs: readonly string[]; marques: readonly MarqueDuMail[]; liste: readonly Exclusivite[]; jour: string; reponse?: boolean }): { refus: string | null; remarque: string } {
  const bloques: string[] = [];
  const doutes: string[] = [];
  const vus = new Set<string>();
  // La marque de l'exclusivité elle-même (fiche ou domaine) : on lui écrit normalement.
  const liste = o.liste.filter((e) => !o.marques.some((m) => sameBrand(e.brand, m.nom)));
  for (const createur of o.createurs) {
    for (const m of o.marques) {
      const alertes = alertesExclu(liste, m.nom, o.jour, { creator: createur, brandTags: m.secteurs });
      for (const a of alertes) {
        const cle = `${createur}|${a.e.id}`;
        if (a.niveau === "bloque") {
          if (m.source === "domaine" && a.pourquoi !== "concurrent") continue;
          if (vus.has(cle)) continue;
          vus.add(cle);
          bloques.push(`${createur} × ${m.nom} : ${texteAlerte(a, m.nom)}`);
        } else if (m.source === "fiche" && !vus.has(cle)) {
          vus.add(cle);
          doutes.push(`${createur} × ${m.nom} : ${texteAlerte(a, m.nom)}`);
        }
      }
    }
  }
  if (o.reponse && bloques.length) {
    return { refus: null, remarque: `\nExclusivité en cours : ${[...bloques, ...doutes].join(" · ")}. Dans cette réponse, ne propose pas ce créateur ; mise dans la file d'envoi, elle sera bloquée.` };
  }
  return {
    refus: bloques.length
      ? `Rien n'est préparé ni envoyé : exclusivité en cours. ${bloques.join(" · ")}. Propose un autre créateur à cette marque. Ne retire pas \`createur\` ni le @ pour passer. Exclusivité finie ou mal notée : Marc la corrige dans la page Exclusivités.`
      : null,
    remarque: doutes.length ? `\nExclusivité à vérifier avant l'envoi : ${doutes.join(" · ")}` : "",
  };
}

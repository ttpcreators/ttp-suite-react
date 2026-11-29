// ============================================================================
// _shared/ficheEntreprise.ts : la fiche officielle d'une entreprise française (demande de Marc,
// 29/11/2026), d'après l'API publique « Recherche d'entreprises » de l'État
// (https://recherche-entreprises.api.gouv.fr, gratuite, sans clé, données INSEE et RNE).
// Sert à vérifier une marque avant de signer, à remplir le contrat et la facture (SIREN, adresse
// du siège, TVA intracommunautaire) et à repérer une société fermée ou très jeune avant qu'elle
// doive de l'argent. Seules les données publiques du registre ; jamais la date de naissance d'un
// dirigeant. Mise en forme PURE, testée par ficheEntreprise.test.ts.
// ============================================================================

type J = Record<string, unknown>;

export const URL_RECHERCHE = "https://recherche-entreprises.api.gouv.fr/search";

/** Les formes juridiques courantes (catégories juridiques INSEE). */
const FORMES: Record<string, string> = {
  "1000": "entrepreneur individuel", "5410": "SARL", "5498": "EURL", "5499": "SARL", "5499 ": "SARL",
  "5505": "SA", "5510": "SA", "5599": "SA", "5710": "SAS", "5720": "SASU", "5800": "société européenne",
  "6540": "SCI", "9220": "association", "9210": "association", "5202": "SNC", "5306": "SCS",
};

const s = (v: unknown, n = 120) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const titre = (t: string) => t.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (m) => m.toUpperCase());
const dateFr = (v: unknown) => {
  const d = s(v, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return "";
  const [a, m, j] = d.split("-");
  return `${j}/${m}/${a}`;
};
const euros = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? `${Math.round(n).toLocaleString("fr-FR").replace(/[  ]/g, " ")} €` : "");

/** Ce que l'on cherche : un SIREN (9 chiffres), un SIRET (14), ou un nom. */
export function requeteEntreprise(entree: string): { q: string } | { erreur: string } {
  const brut = s(entree, 120);
  const chiffres = brut.replace(/\s/g, "");
  if (/^\d{14}$/.test(chiffres)) return { q: chiffres.slice(0, 9) };
  if (/^\d{9}$/.test(chiffres)) return { q: chiffres };
  if (brut.replace(/[^\p{L}\p{N}]/gu, "").length < 3) return { erreur: "Donne au moins 3 lettres du nom, ou le SIREN (9 chiffres) ou le SIRET (14)." };
  return { q: brut };
}

/** Les signaux à dire à Marc avant de signer ou de facturer. */
export function alertesEntreprise(r: J, aujourdhui: string): string[] {
  const a: string[] = [];
  if (r.etat_administratif === "C") a.push(`société FERMÉE${r.date_fermeture ? ` le ${dateFr(r.date_fermeture)}` : ""} : ne pas signer, ne pas facturer`);
  const cree = s(r.date_creation, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(cree)) {
    const mois = (Date.parse(aujourdhui) - Date.parse(cree)) / (30.44 * 86_400_000);
    if (mois >= 0 && mois < 12) a.push(`société créée il y a moins d'un an (${dateFr(cree)}) : acompte conseillé`);
  }
  const fin = r.finances && typeof r.finances === "object" ? (r.finances as Record<string, J>) : {};
  const derniere = Object.keys(fin).sort().pop();
  const rn = derniere ? fin[derniere]?.resultat_net : undefined;
  if (typeof rn === "number" && rn < 0) a.push(`résultat net négatif en ${derniere} (${euros(rn)}) : délai de paiement court`);
  return a;
}

/** Une entreprise, en quelques lignes prêtes pour un contrat ou une facture. */
export function texteEntreprise(r: J, aujourdhui: string): string {
  const siege = (r.siege && typeof r.siege === "object" ? r.siege : {}) as J;
  const forme = FORMES[s(r.nature_juridique, 6)] ?? (r.nature_juridique ? `forme ${s(r.nature_juridique, 6)}` : "");
  const fin = r.finances && typeof r.finances === "object" ? (r.finances as Record<string, J>) : {};
  const annee = Object.keys(fin).sort().pop();
  const tva = Array.isArray(r.tva) ? s(r.tva[0], 20) : s(r.tva, 20);
  const dirigeants = (Array.isArray(r.dirigeants) ? r.dirigeants : [])
    .filter((d) => d && typeof d === "object")
    .slice(0, 3)
    .map((d) => {
      const x = d as J;
      const nom = x.type_dirigeant === "personne morale" ? s(x.denomination, 60) : [titre(s(x.prenoms, 40).split(" ")[0] ?? ""), s(x.nom, 40).toUpperCase()].filter(Boolean).join(" ");
      return `${nom}${x.qualite ? ` (${s(x.qualite, 40).toLowerCase()})` : ""}`;
    })
    .filter((x) => x.trim());
  const lignes = [
    `**${s(r.nom_complet, 100) || "?"}**${forme ? ` · ${forme}` : ""}${r.etat_administratif === "C" ? " · FERMÉE" : " · active"}`,
    `SIREN ${s(r.siren, 9)}${siege.siret ? ` · SIRET du siège ${s(siege.siret, 14)}` : ""}${tva ? ` · TVA ${tva}` : ""}`,
    siege.adresse ? `Siège : ${s(siege.adresse, 160)}` : "",
    [r.date_creation ? `créée le ${dateFr(r.date_creation)}` : "", r.activite_principale ? `activité ${s(r.activite_principale, 8)}` : "", r.categorie_entreprise ? `catégorie ${s(r.categorie_entreprise, 6)}` : ""].filter(Boolean).join(" · "),
    annee && (fin[annee]?.ca != null || fin[annee]?.resultat_net != null) ? `Comptes ${annee} : chiffre d'affaires ${euros(fin[annee]?.ca) || "?"}, résultat ${euros(fin[annee]?.resultat_net) || "?"}` : "",
    dirigeants.length ? `Dirigeants : ${dirigeants.join(", ")}` : "",
    ...alertesEntreprise(r, aujourdhui).map((x) => `VIGILANCE : ${x}`),
  ];
  return lignes.filter(Boolean).join("\n");
}

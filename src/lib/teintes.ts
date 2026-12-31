/**
 * Les couleurs vives de l'app (Marc, 31 déc. 2026 : « faut que ce soit pétant, propre, pas un truc fade »), celles
 * d'iOS. Elles servent à deux choses : la tuile d'icône d'une page (Menu, Paramètres, comme dans Réglages) et les
 * initiales d'une marque ou d'une personne sans logo ni photo. Un statut garde les siennes (`statusTone.ts`).
 */
export type Teinte = "bleu" | "vert" | "orange" | "rouge" | "violet" | "rose" | "indigo" | "cyan" | "gris";

const NOMS: Teinte[] = ["bleu", "orange", "violet", "vert", "rose", "indigo", "cyan"];

/** Toujours la même couleur pour un même nom, quel que soit l'écran. Classe à poser avec `initiales-vives`. */
export function teinteDuNom(nom: string): Teinte {
  const n = nom.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
  let h = 7;
  for (const c of n) h = (h * 31 + c.codePointAt(0)!) >>> 0;
  return NOMS[h % NOMS.length];
}

/** La couleur de chaque page, la même côté agence et côté créateur. */
const PAGES: Record<string, Teinte> = {
  aujourdhui: "bleu", accueil: "bleu", todo: "bleu", taches: "bleu", boite: "bleu", mails: "bleu", messages: "vert",
  collabs: "indigo", missions: "indigo", briefs: "indigo", gifting: "rose", prospection: "vert", negociations: "vert",
  planning: "rouge", agenda: "rouge", instagram: "rose", ideas: "orange", idees: "orange",
  roster: "violet", scouting: "cyan", vivier: "cyan", sourcing: "cyan", base: "cyan", contacts: "gris", whatsapp: "vert",
  facturation: "vert", gains: "vert", factures: "vert", reversements: "vert", relances: "orange", devis: "cyan", compta: "vert",
  contrats: "indigo", exclusivites: "rouge", echeances: "orange", documents: "bleu", mediakit: "violet", pagesvente: "rose",
  stats: "bleu", evolution: "bleu", chiffres: "bleu", objectifs: "rouge", debrief: "cyan", roadmap: "indigo", rapport: "bleu", envoi: "vert",
  agent: "violet", agents: "violet", diagnostic: "gris", acces: "gris", checklist: "vert", corbeille: "gris",
  reseaux: "rose", infos: "gris", parametres: "gris", guide: "orange", recommander: "rose", aide: "orange",
  apparence: "bleu", signature: "indigo", claude: "orange", connexions: "gris", appareil: "rouge", resumes: "orange", activite: "violet", textes: "rouge", freelances: "cyan", compte: "gris",
};

export function teinteDePage(id: string): Teinte {
  return PAGES[id] ?? "gris";
}

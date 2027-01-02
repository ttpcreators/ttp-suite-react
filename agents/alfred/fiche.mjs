#!/usr/bin/env node
// Les fiches d'Alfred, une section à la fois (demande de Marc, 27 décembre 2026 : « un Alfred plus
// léger »). Avant, Alfred lisait une fiche entière (30 000 caractères en moyenne) pour une règle qui
// en fait 1 700. Le texte des fiches ne bouge pas : seule la façon de le lire change. Lecture seule.
//
//   node fiche.mjs "La boîte zéro" ["Autre section"…]   ces sections, et leurs renvois
//   node fiche.mjs reactivite:9                         une section numérotée
//   node fiche.mjs kit mail                             tout ce qu'il faut avant d'écrire un mail
//   node fiche.mjs sommaire [fiche]                     les titres (d'une fiche, ou de toutes)
//   node fiche.mjs cherche <mots>                       les sections qui en parlent
//   node fiche.mjs passage "<mode>" [--vocal] [--jour AAAA-MM-JJ]   les règles d'un passage (alfred.sh les colle au message de lancement)
import { readdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ICI = dirname(fileURLToPath(import.meta.url));

/** Les règles de présentation et de justesse de tous les passages. */
const COMMUN = [
  "Le ton d'un employé de confiance",
  "Zéro charge mentale pour Marc",
  "Un message à bouton",
  "Beau à voir, jamais un pavé",
  "La réponse d'abord, le détail replié",
  "Des boutons courts",
  "Le téléphone de Marc ne sonne que pour l'urgent",
  "Une urgence, un message, et pourquoi",
  "Les dates et les montants",
  "Le lien vers l'app sous chaque action",
  "Le bouton Annuler",
  "reactivite:1",
  "reactivite:3",
  "reactivite:15",
  "Pas de message en double",
];
const REPONSE = ["Ce que tu fais pendant une recherche longue", "Un sujet, un fil", "reactivite:4", "reactivite:12"];
const POINT = ["Les gros messages, aussi clairs qu'un bouton", "Un sujet, un fil", "Une carte par personne", "Le message épinglé du jour", "reactivite:3 bis", "reactivite:4", "reactivite:7", "reactivite:12"];

/** Ce que chaque passage lit en plus, avant de commencer. */
export const PASSAGES = {
  "la réponse à Marc": REPONSE,
  "le point du matin": [...POINT, "reactivite:11", "Les cartes, deuxième série", "Voir venir", "Le point du matin"],
  "le point du soir": [...POINT, "Les cartes, deuxième série", "Ta journée en clair", "Le point du soir"],
  "la veille": [...POINT, "La veille (11 h"],
  "le tour de minuit": ["Un sujet, un fil", "Le tour de minuit"],
  "le bilan du soir": ["Le bilan du soir", "Le message épinglé du jour", "Les cartes, deuxième série"],
  "les nouvelles de l'app": ["Un sujet, un fil", "reactivite:7", "Les nouvelles de l'app", "La liste à valider de 17 h"],
  "les appels": ["Comment fonctionne Duo Calls", "Les appels de Marc", "La cohérence avec les appels", "La bonne tâche à la bonne personne"],
  "le ménage des tâches": ["Le ménage des tâches de 19 h", "La to-do en symbiose", "Ses tâches, au bon moment"],
  "la préparation de nuit": ["Le commercial de nuit", "Le carnet, court et rangé"],
  "la préparation des rendez-vous": ["La fiche avant chaque rendez vous"],
  "la vigie des réseaux": ["La vigie des réseaux"],
  "le point contenu des créateurs": ["Le point contenu des créateurs", "Pourquoi une vidéo cale"],
  "la prospection du jour": ["Qui fait quoi : Gianni et Marc", "La prospection : Gianni ou Marc", "Comment on se présente"],
  "la prospection de la semaine": ["Qui fait quoi : Gianni et Marc", "La prospection : Gianni ou Marc", "La prospection du lundi", "Comment on se présente"],
  "la revue des tarifs du mois": ["La revue des tarifs du mois"],
  "la veille des pubs de la semaine": ["La veille des pubs du mardi"],
  "la veille créative de la semaine": ["La veille créative du jeudi", "Trouver une idée vraiment originale", "Avant de tourner, et dans un brief", "La grille d'une vidéo qui retient"],
  "le recrutement de la semaine": ["Le recrutement du mercredi", "Comment on se présente"],
  "le contrôle des données de la semaine": ["Le contrôle des données de la semaine"],
  "l'examen de la semaine": ["L'examen du dimanche"],
  "la correction de l'examen": ["L'examen du dimanche"],
};

/** Ce qui ne revient que certains jours. Dans le point du matin (1er janvier 2027) : le lundi, et le début
 * du mois (du 1er au 4 et le premier lundi, pour qu'un 1er férié ou une panne ne fasse rien oublier).
 * Dans la préparation de nuit : le dimanche, sa semaine relue (l'examen de 10 h n'a aucun outil de l'app).
 * Sans date lisible, tout est donné : mieux vaut une règle de trop qu'une règle perdue. */
export function sectionsDuJour(mode, jour) {
  const lu = /^\d{4}-\d{2}-\d{2}$/.test(jour ?? "") ? new Date(`${jour}T12:00:00Z`) : null;
  const d = lu && !Number.isNaN(lu.getTime()) ? lu : null;
  if (mode === "la préparation de nuit") return !d || d.getUTCDay() === 0 ? ["Ton bilan du dimanche soir"] : [];
  if (mode !== "le point du matin") return [];
  const lundi = "Le lundi, en plus";
  const mois = "Le début du mois, en plus";
  if (!d) return [lundi, "Le regard d'un patron", mois];
  const estLundi = d.getUTCDay() === 1;
  const quantieme = d.getUTCDate();
  return [...(estLundi ? [lundi, "Le regard d'un patron"] : []), ...(quantieme <= 4 || (estLundi && quantieme <= 7) ? [mois] : [])];
}

/** Tout ce qu'il faut avant un travail courant, en un seul appel (« fiche entière » : son nom seul).
 * Moins de 30 000 caractères chacun : au delà, Claude coupe la sortie d'une commande. */
export const KITS = {
  mail: ["Vérifier avant de préparer", "Comment on se présente", "Les relations, selon la personne", "La cohérence avec les appels", "voix"],
  carte: ["Ce que tu règles sans Marc", "Les mails à valider : un seul message", "La carte d'un mail, lisible en trois secondes", "Les cartes, deuxième série"],
  whatsapp: ["Vérifier avant de préparer", "Avant chaque message à un créateur", "Envoyer sur WhatsApp", "voix"],
  createur: ["Vérifier avant de préparer", "Avant chaque message à un créateur", "Le ton avec les créateurs", "L'exigence d'un grand talent manager", "Envoyer sur WhatsApp", "voix"],
  prix: ["Le prix tiré des vrais deals", "Négocier un prix", "Les objections", "prix"],
  video: ["La grille d'une vidéo qui retient", "algorithmes", "Les 8 leviers de l'attention"],
  idees: ["Trouver une idée vraiment originale", "Avant de tourner, et dans un brief", "La grille d'une vidéo qui retient", "Les 8 leviers de l'attention"],
  "idees-marque": ["Les idées de vidéo pour une marque", "Une bonne idée de vidéo"],
  page: ["Une réponse intéressée = un deal, dans l'heure", "La page de vente d'une marque", "Une bonne idée de vidéo", "Quand la marque répond à sa page"],
  contexte: ["La mise en contexte", "C'est quoi ce mail, c'est qui", "Une question sur un appel", "Lire un mail comme Marc", "Qui t'écrit", "reactivite:11"],
  tache: ["Ce que tu règles sans Marc", "Ses tâches, au bon moment", "La to-do en symbiose", "Chaque demande devient une tâche", "La bonne tâche à la bonne personne", "La cohérence avec les appels"],
};

const memo = new Map();
/** Un titre ou une recherche, sans accents, guillemets ni ponctuation (gardé : le même titre revient sans cesse). */
export function plat(t) {
  const cle = String(t ?? "");
  if (!memo.has(cle)) memo.set(cle, aplatir(cle));
  return memo.get(cle);
}
const aplatir = (t) =>
  t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/œ/g, "oe").replace(/[^a-z0-9]+/g, " ").trim();

/** Toutes les fiches, découpées : { fiche, intro, sections: [{ titre, texte }] }. */
export function lireFiches(dossier = join(ICI, "fiches")) {
  return readdirSync(dossier).filter((n) => n.endsWith(".md")).sort().map((n) => {
    const [tete, ...reste] = readFileSync(join(dossier, n), "utf8").split(/^(?=## )/m);
    const intro = tete.replace(/^# .*$/m, "").replace(/Une partie des consignes d'Alfred \(le tronc est `CLAUDE\.md`\)\.\s*/, "").trim();
    return { fiche: n.slice(0, -3), intro, sections: reste.map((s) => ({ titre: s.split("\n")[0].slice(3).trim(), texte: s.trim() })) };
  });
}

/** Les sections que désigne une demande : une seule si le titre est clair, plusieurs s'il est ambigu. */
export function trouver(demande, fiches) {
  const toutes = fiches.flatMap((f) => f.sections.map((s) => ({ fiche: f.fiche, ...s })));
  const nom = String(demande).trim().replace(/^fiches\//, "").replace(/\.md$/, "");
  const entiere = toutes.filter((s) => s.fiche === nom);
  if (entiere.length) return entiere;
  const numero = nom.match(/^([a-z]+)\s*:\s*(\d+(?: bis)?)$/);
  if (numero) return toutes.filter((s) => s.fiche === numero[1] && s.titre.startsWith(`${numero[2]}. `));
  const q = plat(nom);
  if (!q) return [];
  const sansNumero = (t) => plat(t).replace(/^\d+ (bis )?/, "");
  const essais = [
    (s) => plat(s.titre) === q || sansNumero(s.titre) === q,
    (s) => plat(s.titre.replace(/\s*\([^)]*\)$/, "")) === q,
    (s) => `${plat(s.titre)} `.startsWith(`${q} `) || `${sansNumero(s.titre)} `.startsWith(`${q} `),
    (s) => plat(s.titre).startsWith(q) || ` ${plat(s.titre)} `.includes(` ${q} `),
    (s) => q.split(" ").every((m) => ` ${plat(s.titre)}`.includes(` ${m}`)),
  ];
  for (const e of essais) {
    const r = toutes.filter(e);
    if (r.length) return r;
  }
  return [];
}

/** Les sections citées dans un texte, avec leur fiche, sauf celles déjà données. */
function renvois(texte, fiches, donnees) {
  const vus = new Map();
  for (const [, t] of texte.matchAll(/« ([^«»]{6,90}) »/g)) {
    const q = plat(t);
    for (const f of fiches) for (const s of f.sections) {
      const p = plat(s.titre);
      if ((p === q || p.startsWith(`${q} `)) && !donnees.has(s.titre)) vus.set(s.titre, `« ${t} » (${f.fiche})`);
    }
  }
  return [...vus.values()];
}

/** Le texte à lire pour des demandes : l'intro de chaque fiche une fois, les sections, leurs renvois. */
export function rendre(demandes, fiches, { avecRenvois = true } = {}) {
  const manque = [];
  const choisies = new Map();
  for (const d of demandes) {
    const r = trouver(d, fiches);
    const entiere = r.length > 1 && r.every((s) => s.fiche === String(d).trim().replace(/^fiches\//, "").replace(/\.md$/, ""));
    if (r.length === 1 || entiere) for (const s of r) choisies.set(`${s.fiche} ${s.titre}`, s);
    else manque.push(r.length ? `« ${d} » : plusieurs sections, précise laquelle : ${r.slice(0, 8).map((s) => `« ${s.titre} » (${s.fiche})`).join(", ")}.` : `« ${d} » : pas de section à ce nom. Essaie : node fiche.mjs cherche ${plat(d).split(" ").filter((m) => m.length > 3).slice(0, 2).join(" ")}`);
  }
  const intros = new Set();
  const morceaux = [];
  for (const s of choisies.values()) {
    const intro = fiches.find((f) => f.fiche === s.fiche)?.intro;
    if (intro && !intros.has(s.fiche)) morceaux.push(`(fiche ${s.fiche}) ${intro}`);
    intros.add(s.fiche);
    morceaux.push(s.texte);
  }
  let texte = morceaux.join("\n\n");
  if (avecRenvois && texte) {
    const r = renvois(texte, fiches, new Set([...choisies.values()].map((s) => s.titre)));
    if (r.length) texte += `\n\nCité plus haut, à lire seulement si tu en as besoin : ${r.join(", ")}.`;
  }
  return { texte, manque };
}

/** Les règles d'un passage, prêtes à coller au message de lancement. */
export function reglesDuPassage(mode, fiches, { vocal = false, jour } = {}) {
  const demandes = [...COMMUN, ...(PASSAGES[mode] ?? []), ...sectionsDuJour(mode, jour), ...(vocal ? ["reactivite:11", "Les commandes vocales"] : [])];
  return rendre(demandes, fiches, { avecRenvois: false });
}

/** Les sections qui parlent de tous ces mots : le titre d'abord, puis le texte. */
export function chercher(mots, fiches) {
  const m = plat(mots).split(" ").filter(Boolean);
  if (!m.length) return [];
  const dans = (t) => m.every((x) => ` ${t}`.includes(` ${x}`));
  const compte = (t) => m.reduce((n, x) => n + ` ${t}`.split(` ${x}`).length - 1, 0);
  return fiches
    .flatMap((f) => f.sections.map((s) => ({ fiche: f.fiche, titre: s.titre, t: plat(s.titre), c: plat(s.texte) })))
    .filter((s) => dans(s.c))
    .map((s) => ({ fiche: s.fiche, titre: s.titre, poids: (dans(s.t) ? 1000 : 0) + compte(s.c) }))
    .sort((a, b) => b.poids - a.poids)
    .slice(0, 12);
}

function main(args) {
  const fiches = lireFiches();
  const [ordre, ...reste] = args;
  if (ordre === "sommaire") {
    const nom = reste[0]?.replace(/^fiches\//, "").replace(/\.md$/, "");
    const l = fiches.filter((f) => !nom || f.fiche === nom);
    if (!l.length) return console.log(`Pas de fiche « ${nom} ». Les fiches : ${fiches.map((f) => f.fiche).join(", ")}.`), 1;
    console.log(l.map((f) => `${f.fiche}\n${f.sections.map((s) => `  « ${s.titre} »`).join("\n")}`).join("\n"));
    return 0;
  }
  if (ordre === "cherche") {
    const r = chercher(reste.join(" "), fiches);
    console.log(r.length ? r.map((s) => `« ${s.titre} » (${s.fiche})`).join("\n") : "Aucune section n'en parle. Essaie un seul mot, plus simple.");
    return r.length ? 0 : 1;
  }
  let r;
  if (ordre === "passage") r = reglesDuPassage(reste[0], fiches, { vocal: reste.includes("--vocal"), jour: reste[reste.indexOf("--jour") + 1 || reste.length] });
  else if (ordre === "kit") {
    if (!KITS[reste[0]]) return console.log(`Les kits : ${Object.keys(KITS).join(", ")}.`), 1;
    r = rendre(KITS[reste[0]], fiches);
  } else if (ordre) r = rendre(args, fiches);
  else return console.log('Usage : node fiche.mjs "<titre de section>" | kit <nom> | sommaire [fiche] | cherche <mots>'), 1;
  if (r.texte) console.log(r.texte);
  if (r.manque.length) console.log(`${r.texte ? "\n" : ""}${r.manque.join("\n")}`);
  return r.manque.length ? 1 : 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));

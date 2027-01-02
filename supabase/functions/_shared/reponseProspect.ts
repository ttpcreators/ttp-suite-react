// ============================================================================
// _shared/reponseProspect.ts : classer la réponse d'un prospect (marque, agence).
// ----------------------------------------------------------------------------
// Audit du 24 novembre 2026 (point M23). Quand une marque répond à un mail de prospection,
// gmail-poll (sequences.ts) range sa réponse dans l'une de ces cases :
//   - « interesse » : elle veut en savoir plus (tarifs, media kit, un appel) → tâche
//     « Visio : [marque] » avec le lien pour choisir un créneau ;
//   - « plus_tard » : pas maintenant (budget bouclé, l'an prochain) → tâche « Recontacter »
//     datée plus tard ;
//   - « refus » : non merci → tâche « Refus » qui PROPOSE la liste « ne plus contacter ».
//     Rien n'est ajouté tout seul : c'est Gianni ou Marc qui décide ;
//   - « a_lire » : rien de clair → tâche « Réponse à lire : [marque] » (pas « Visio »).
// Seuls SES mots comptent (26 décembre 2026) : l'extrait de Gmail colle notre propre mail derrière la
// réponse (« Le 22 déc. 2026 à 10:12, … a écrit : … tarifs … ») et code les apostrophes (&#39;) ; un
// « cela ne nous intéresse pas » passait donc pour un intérêt. `motsDuProspect` coupe et décode.
// Aucun mail n'est jamais envoyé ici. Règles PURES, testées par reponseProspect.test.ts.
// Les textes gardés (note, tâche) sont coupés sans casser d'emoji (couper, _shared/texteSur.ts).
// ============================================================================

import { couper } from "./texteSur.ts";

export type ClasseReponse = "interesse" | "plus_tard" | "refus" | "a_lire";

/** Page où le client choisit un créneau de visio avec l'agence. */
export const LIEN_RDV = "https://app.ttpcreators.pro/rdv/";

/** Jours avant de recontacter une marque qui a dit « plus tard ». */
export const JOURS_PLUS_TARD = 45;

const plat = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, " ");

// Ce qui sépare la réponse du mail cité : le premier trouvé coupe le texte.
const CITATIONS = [
  /\b(le|on|am|op|el|il giorno|em) (?:[^\s\d]{2,12}[ ,]{1,2}){0,2}\d{1,2}\b[^\n]{4,160}?(a [ée]crit|wrote|schrieb|schreef|escribi[óo]|ha scritto|escreveu)[^\n]{0,120}?:/i,
  // L'extrait s'arrête parfois avant « a écrit » : la date complète avec l'heure, puis une adresse ou la fin.
  /\ble (lun|mar|mer|jeu|ven|sam|dim)[a-z]*\.? \d{1,2} [a-zéèûô]+\.? \d{4} [àa] \d{1,2}[:h]\d{2},?(?=[^\n]{0,80}(<|@|$))/i,
  /-{3,} ?(original message|message d['’]origine|message transf[ée]r[ée]|forwarded message)/i,
  /\b(de|from) ?: [\s\S]{3,120}?\b(envoy[ée]e?|sent|date|to) ?:/i,
  /_{10,}/, /^>/m,
];
const ENTITES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decoder = (s: string) =>
  s.replace(/&(?:#(\d{1,6})|#x([0-9a-f]{1,5})|([a-z]{2,5}));/gi, (tout, dec, hexa, nom) => {
    const n = dec ? Number(dec) : hexa ? parseInt(hexa, 16) : 0;
    if (n) return n > 31 && n < 0x110000 && (n < 0xd800 || n > 0xdfff) ? String.fromCodePoint(n) : " ";
    return ENTITES[String(nom ?? "").toLowerCase()] ?? tout;
  });

/** Le texte écrit par la personne : apostrophes décodées, notre mail cité retiré. */
export function motsDuProspect(texte: string): string {
  const t = decoder(String(texte ?? ""));
  const coupe = Math.min(...CITATIONS.map((r) => r.exec(t)?.index ?? Infinity));
  return (Number.isFinite(coupe) ? t.slice(0, coupe) : t).trim();
}

const REFUS = [
  /\b(ne|n') ?(sommes|suis|sera|serons|est) (pas|plus) (interesse|interessee|interesses|interessees)/,
  /\bpas (interesse|interessee|interesses|interessees)\b/,
  /\bne (m'|nous |me |les |l')?interess(e|ent|ait|era|erait) (pas|plus)\b/, /\bpas (tres )?interessante?s? pour (nous|moi)\b/,
  /\bne (souhaitons|souhaite|desirons|desire) pas (collaborer|travailler|poursuivre|participer|donner suite|aller plus loin|etre (contact|sollicit|recontact))/,
  /\bdonn(ons|erons|erai) pas suite\b/, /\bne [a-z' ]{0,30}\bpas donner suite\b/, /\bregrettons de (ne pas pouvoir|vous informer|devoir)\b/, /\bau regret de\b/, /\bpas (notre|le) profil( type| recherche)?\b/,
  /\bnon,? merci\b/, /\bmerci,? mais non\b/,
  /\bne (plus|pas) (nous|me) (contacter|recontacter|solliciter|ecrire)/, /\bretirez[- ](moi|nous)\b/, /\bdesinscri/, /\bunsubscribe\b/, /\bremove (me|us)\b/,
  /\bne correspond(ent)? pas\b/, /\bpas (dans )?notre (cible|strategie|ligne)\b/, /\bne (travaillons|travaille|faisons|fait) pas (avec|d'|de |appel)/,
  /\bnous (declinons|devons decliner)\b/, /\bdecliner (votre|cette)\b/, /\bpas de suite\b/, /\bne (pas )?donner suite\b/, /\bne pouvons pas donner suite\b/,
  /\bdeja (accompagnee?s?|representee?s?|geree?s?|suivie?s?|managee?s?) par\b/, /\bdeja (en agence|dans une agence|avec une agence)\b/, /\b(already|currently) (represented|managed)\b/,
  /\bdeja confie\b/, /\bquelqu'un qui m'accompagne\b/, /\bdeja (une|un) (agent|manager|agence)\b/,
  /\bnot interested\b/, /\bno,? thanks?\b/, /\bwe (do not|don't) work with\b/, /\bnot a (good )?fit\b/, /\bpass on this\b/, /\bdecline\b/,
];
const PLUS_TARD = [
  /\bpas (pour le|en ce) moment\b/, /\bpas le (bon )?moment\b/, /\bpas pour l'instant\b/, /\bplus tard\b/,
  /\b(revenez|revenir|reviens) vers (nous|moi)\b/, /\b(re)?contactez[- ](nous|moi) (en|dans|a partir|debut|courant)/, /\b(l'annee|l'an) prochaine?\b/,
  /\bbudgets? (est|sont|deja|a ete|ont ete)? ?(boucle|alloue|epuise|ferme|utilise|consomme)s?\b/, /\b(aucun|pas de) budget\b/, /\bpas de besoins?\b/, /\bgardons? (en tete|votre (contact|proposition))\b/, /\bau cas ou\b/, /\breviendra vers vous\b/, /\bpour le moment\b/, /\bd'ici (\d+|deux|trois|quatre|quelques) (semaines|mois)\b/, /\bredis?cut/, /\bbudget (2027|de l'annee prochaine)\b/,
  /\b(debut|courant|fin) (d'annee|de l'annee|janvier|fevrier|mars|2027)\b/, /\bau (prochain|1er|premier|2e|second) (trimestre|semestre)\b/,
  /\bnot (right )?now\b/, /\bnext (year|quarter)\b/, /\breach out (again )?(in|next|later)\b/, /\bbudget is (already )?(closed|allocated|spent)\b/, /\bmaybe later\b/,
];
const INTERESSE = [
  /\binteress/, /\bavec plaisir\b/, /\bvolontiers\b/, /\bcarrement\b/, /\bpourquoi pas\b/,
  /\btarifs?\b/, /\bdevis\b/, /\bgrille\b/, /\bmedia ?kit\b/, /\bkit media\b/, /\bpropositions? (chiffree|commerciale|tarifaire)\b/, /\bcombien\b/, /\bprix\b/,
  /\b(un|en) (appel|call|visio)\b/, /\bvisio\b/, /\bechanger\b/, /\brendez[- ]vous\b/, /\brdv\b/, /\bdisponibilites?\b/, /\bdispo\b/,
  /\bpouvez[- ]vous (m'|nous )?(envoyer|transmettre|partager)\b/, /\benvoyez[- ](moi|nous)\b/, /\bje (vous )?(transmets|transfere)\b/, /\ben interne\b/,
  /\binterested\b/, /\bsounds (good|great)\b/, /\blet's\b/, /\brates?\b/, /\bpricing\b/, /\bhop on a call\b/, /\bsend (me|us|over)\b/,
];

// « Ce format ne nous intéresse pas, mais un TikTok pourquoi pas, vos tarifs ? » : un non suivi d'une
// ouverture n'est ni un refus ni un oui, quelqu'un doit le lire.
const MAIS = /\b(mais|en revanche|par contre|plutot|however|but)\b/;
const OUVERTURE = INTERESSE.filter((r) => !/interess|interested|en interne/.test(r.source));

/** Case de la réponse : refus et « plus tard » d'abord (« pas intéressé » contient « intéress »). */
export function classerReponse(objet: string, extrait: string): ClasseReponse {
  // L'objet « Re: Collaboration … » ne dit rien : seul l'extrait compte, l'objet seulement s'il est réécrit.
  const objetReecrit = /^\s*(re|tr|fwd?|aw)\s*:/i.test(objet) ? "" : objet;
  const t = plat(`${decoder(objetReecrit)} ${motsDuProspect(extrait)}`.slice(0, 600));
  if (!t.trim()) return "a_lire";
  if (REFUS.some((r) => r.test(t))) {
    const suite = MAIS.exec(t);
    return suite && OUVERTURE.some((r) => r.test(t.slice(suite.index))) ? "a_lire" : "refus";
  }
  if (PLUS_TARD.some((r) => r.test(t))) return "plus_tard";
  if (INTERESSE.some((r) => r.test(t))) return "interesse";
  return "a_lire";
}

/** Réponse notée dans la séquence du contact (types de _shared/sequence.ts). */
export function reponseSequence(c: ClasseReponse): "positive" | "negative" | "a_repondu" {
  return c === "interesse" ? "positive" : c === "refus" ? "negative" : "a_repondu";
}

const ETIQUETTE: Record<ClasseReponse, string> = { interesse: "Intéressé", plus_tard: "Plus tard", refus: "Refus", a_lire: "Réponse" };

/** Début de la note du journal du contact : « Intéressé : Re: … ». */
export const noteReponse = (c: ClasseReponse, objet: string) => couper(`${ETIQUETTE[c]} : ${objet}`, 140);

function addDays(jour: string, n: number): string {
  const d = new Date(`${jour}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Les textes possibles d'une tâche de réponse pour cette marque (pour ne pas en refaire une). */
export const textesTaches = (marque: string) => {
  const m = couper(marque, 80);
  return [`Visio : ${m}`, `Refus : ${m}`, `Recontacter : ${m}`, `Réponse à lire : ${m}`];
};

export type TacheReponse = { text: string; descr: string; priority: "haute" | "moyenne"; due: string };

/**
 * La tâche à créer pour une réponse. `visio` = la tâche « Visio » déjà écrite par tacheVisio
 * (contact en séquence) ou null. Le texte d'une tâche est sa clé anti-doublon.
 */
export function tacheReponse(
  classe: ClasseReponse,
  p: { marque: string; email: string; personne?: string; objet: string; extrait: string; jour: string; visio?: { text: string; descr: string } | null },
): TacheReponse {
  const marque = couper(p.marque || p.email, 80); // même découpe que textesTaches
  const contact = `Contact : ${p.personne?.trim() || "—"} · ${p.email}`;
  const reponse = `Sa réponse : « ${couper(p.objet, 140)} » ${couper(p.extrait, 280)}`;
  const avant = "Avant d'écrire : relire tout l'historique (mails, DM, fiche, collabs, devis).";
  if (classe === "refus") {
    return {
      text: `Refus : ${marque}`,
      descr: [
        `${marque} a dit non à la prospection (classement automatique, à vérifier).`, contact, reponse,
        "Proposition : l'ajouter à « ne plus contacter » (outil ne_plus_contacter, après ton accord). Rien n'est fait tout seul, aucun mail n'est envoyé.",
        "Si ce n'est pas un vrai non : supprimer cette tâche et répondre normalement.",
      ].join("\n"),
      priority: "moyenne",
      due: p.jour,
    };
  }
  if (classe === "plus_tard") {
    return {
      text: `Recontacter : ${marque}`,
      descr: [
        `${marque} a répondu « pas maintenant » (classement automatique, à vérifier). Recontacter vers le ${addDays(p.jour, JOURS_PLUS_TARD)}, ou à la date qu'elle donne.`,
        contact, reponse, avant,
      ].join("\n"),
      priority: "moyenne",
      due: addDays(p.jour, JOURS_PLUS_TARD),
    };
  }
  const base = p.visio ?? {
    text: `Visio : ${marque}`,
    descr: [`${marque} a répondu à un mail de prospection.`, contact, reponse].join("\n"),
  };
  return {
    text: classe === "interesse" ? base.text : `Réponse à lire : ${marque}`,
    descr: [
      classe === "interesse" ? "Classement automatique : intéressé." : "Classement automatique : rien de clair, à lire.",
      base.descr,
      classe === "interesse" ? `Si elle demande un créneau, le lien de réservation : ${LIEN_RDV}` : "Lire sa réponse et décider de la suite (le deal et sa page de vente, une relance plus tard, ou rien).",
      avant,
    ].join("\n"),
    priority: classe === "interesse" ? "haute" : "moyenne",
    due: p.jour,
  };
}

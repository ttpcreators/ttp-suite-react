// ============================================================================
// _shared/ticsIA.ts : un mail préparé par un agent ne doit pas « faire IA ».
// ----------------------------------------------------------------------------
// Demande de Marc (11 décembre 2026) : après les WhatsApp (PR 446), les mails aussi. « Je veux
// qu'on se dise que c'est moi qui écris. » creer_brouillon_mail refuse un brouillon qui contient
// une formule de chatbot, du gras en **, un titre en #, un tiret long ou plus de deux emojis.
// FORMULES_IA est une COPIE de agents/alfred/texte.mjs (contrôle des WhatsApp) : ticsIA.test.ts
// vérifie que les deux listes restent égales. Méthode : blader/humanizer (licence MIT).
// Les cinq dernières viennent du relevé de ses vrais mails (1er janvier 2027) : la franchise mise en
// scène et les politesses de machine. Le début qui se répète d'un mail à l'autre : repetition.ts.
// Logique PURE, testée par ticsIA.test.ts.
// ============================================================================

import { refusAgence } from "./talentManager.ts";

export const FORMULES_IA = [
  "j'esp[eè]re que (ce|mon) (message|mail) (te|vous) trouve",
  "n'h[ée]site[sz]? pas [àa] (revenir vers moi|me recontacter|me solliciter)",
  "si (tu as|vous avez) la moindre question",
  "je reste [àa] (ta|votre) (enti[eè]re )?disposition",
  "dans l'attente de (ton|votre) retour",
  "(je te|je vous) remercie par avance",
  "il est (important|essentiel|crucial) de (noter|souligner|rappeler)",
  "il convient de",
  "en (somme|d[ée]finitive)",
  "force est de constater",
  "(une|un) (v[ée]ritable|vrai) (atout|game[- ]changer|p[ée]pite|levier)",
  "au c(oe|œ)ur de (ton|ta|tes|votre|vos|notre|nos)",
  "(sublimer|sublime) (ton|ta|tes|votre|vos)",
  "plonge[rz]? (au c(oe|œ)ur|dans l'univers)",
  "(parfaite|parfaitement) (align[ée]e?s?|en phase) avec",
  "(une|cette) (belle|superbe|magnifique) (opportunit[ée]|aventure)",
  "je pr[ée]f[eè]re [êe]tre (franc|franche|honn[êe]te|transparente?|claire?)",
  "pour [êe]tre (tout [àa] fait |totalement |parfaitement )?(franc|franche|honn[êe]te|transparente?)",
  "en toute (transparence|franchise|honn[êe]tet[ée])",
  "merci d'avoir pris le temps de",
  "je comprends (tout [àa] fait|parfaitement|totalement)",
];

// Propres aux mails : la relance de chatbot que Marc ne tape jamais.
const FORMULES_MAIL = [
  "je me permets de (revenir|reviens) vers (vous|toi)",
  "suite [àa] (mon|notre) (pr[ée]c[ée]dent )?(mail|message|[ée]change),? je me permets",
  "dans les meilleurs d[ée]lais",
  "je reviens vers (vous|toi) afin de",
];

const FORMULE = new RegExp(`(^|[^\\p{L}])(${[...FORMULES_IA, ...FORMULES_MAIL].join("|")})(?=$|[^\\p{L}])`, "iu");
const EMOJI = /\p{Extended_Pictographic}/gu;

/** Le tic d'écriture IA d'un mail, en clair, ou null. Les liens et adresses ne comptent pas. */
export function ticsIAMail(texte: string): string | null {
  const t = String(texte ?? "").replace(/[’ʼ]/g, "'").replace(/\S+@\S+|\b(?:https?:\/\/|www\.)\S+/gi, " ");
  if (/\*\*|^\s*#{1,6}\s/m.test(t)) return "mise en forme de chatbot (gras en **, titre en #)";
  if (/[—–]/.test(t)) return "un tiret long";
  const f = FORMULE.exec(t);
  if (f) return `« ${f[2]} »`;
  const emojis = t.match(EMOJI) ?? [];
  if (emojis.length > 2) return `${emojis.length} emojis`;
  return null;
}

export const refusIA = (texte: string): string | null => {
  const tic = ticsIAMail(texte);
  return tic
    ? `Brouillon non créé : ça fait IA, ${tic}. Règle de Marc (11 décembre 2026) : on doit croire que c'est lui qui écrit. Réécris le mail en entier comme il le taperait : le salut, l'info dès la première phrase, court, des mots de tous les jours, une question ou une action à la fin. Pas de « Je me permets de revenir vers vous », « Je reste à votre disposition », « Dans l'attente de votre retour ». Ne change pas juste le mot pour passer.`
    : null;
};

/**
 * Les messages courts qui partent au nom de Marc : WhatsApp, DM Instagram, message LinkedIn
 * (11 décembre 2026 : un WhatsApp d'Alfred commençait par « Hellooo Ambre », rien ne le
 * contrôlait). Même ton que les mails (tonPro.ts) et mêmes tics d'IA, sans le plafond
 * d'emojis : une liste de 15 DM en porte plus de 2. Le texte vient de proposer_action.
 */
export function refusMessage(texte: string, ton: (t: string) => string | null): string | null {
  const familier = ton(texte);
  if (familier) return `Proposition non déposée : ton trop familier, ${familier}. Règle de Marc : « Hello Léa, » ou « Bonjour Léa, », jamais de surnom, de lettres étirées ou de formule pour rire. Réécris le message sobrement, comme Marc le taperait.`;
  const t = String(texte ?? "").replace(/[’ʼ]/g, "'").replace(/\S+@\S+|\b(?:https?:\/\/|www\.)\S+/gi, " ");
  const tic = /\*\*|^\s*#{1,6}\s/m.test(t) ? "mise en forme de chatbot (gras en **, titre en #)" : /[—–]/.test(t) ? "un tiret long" : (FORMULE.exec(t)?.[2] ? `« ${FORMULE.exec(t)![2]} »` : null);
  if (tic) return `Proposition non déposée : ça fait IA, ${tic}. On doit croire que c'est Marc qui écrit : réécris le message en entier, court, avec ses mots, une question ou une action à la fin.`;
  return refusAgence(texte, "Proposition non déposée");
}

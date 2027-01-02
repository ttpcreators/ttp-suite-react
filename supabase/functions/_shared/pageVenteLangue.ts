// ============================================================================
// _shared/pageVenteLangue.ts : une page de vente en français ou en anglais (demande de Marc,
// 29 décembre 2026 : l'anglais partout où passe quelqu'un qui ne parle pas français).
// ----------------------------------------------------------------------------
// Les textes de départ d'une page existent par paires. Changer la langue remplace ceux qui n'ont
// pas été réécrits (titres, formules, conditions, chiffres du media kit) ; un texte écrit à la main
// reste tel quel. Règles PURES, testées par pageVenteLangue.test.ts.
// ============================================================================

export type LanguePage = "fr" | "en";
export const languePage = (v: unknown): LanguePage => (v === "en" ? "en" : "fr");

const PAIRES: readonly (readonly [fr: string, en: string])[] = [
  ["Ce qu'on a", "What we"], ["compris de vous", "understood about you"],
  ["L'idée", "The idea"], ["pour chacun", "for each of them"],
  ["Pourquoi", "Why"], ["ensemble", "together"],
  ["Nos idées", "Our ideas"], ["pour vous", "for you"], ["Des idées", "Ideas"],
  ["Déjà fait", "Already done"], ["pour d'autres marques", "for other brands"],
  ["Vous vous demandez", "You may be"], ["peut-être", "wondering"],
  ["Est-ce que je valide la vidéo avant qu'elle sorte ?", "Do I approve the video before it goes out?"],
  ["Oui. Vous la recevez avant tout le monde, et une série de retouches est comprise. Rien n'est publié sans votre accord.", "Yes. You see it before anyone else, and one round of edits is included. Nothing is posted without your approval."],
  ["Est-ce que les idées peuvent changer ?", "Can the ideas change?"],
  ["Oui. Elles sont là pour lancer la discussion. On les ajuste ensemble avant le tournage, avec le créateur.", "Yes. They are here to start the conversation. We adjust them together before filming, with the creator."],
  ["Qui s'occupe de l'organisation ?", "Who handles the organisation?"],
  ["Marc. Il suit le contrat, le planning, l'envoi des produits et les publications. Vous avez une seule personne à qui écrire.", "Marc. He handles the contract, the schedule, product shipping and the posts. You have one person to write to."],
  ["Est-ce que je peux réutiliser les vidéos ?", "Can I reuse the videos?"],
  ["Oui, avec les options de la campagne : sur vos comptes, ou dans vos publicités. La durée se choisit dans le simulateur.", "Yes, with the campaign options: on your accounts, or in your ads. You choose how long in the simulator."],
  ["Comment je sais si ça a marché ?", "How do I know if it worked?"],
  ["Vous recevez les résultats de chaque publication 30 jours après sa sortie. Un lien suivi et un code promo au nom du créateur sont compris, sans supplément : vous voyez les visites et les ventes qui viennent de la campagne.", "You get the results of each post 30 days after it goes out. A tracked link and a promo code in the creator's name are included at no extra cost: you see the visits and sales that come from the campaign."],
  ["Vous recevez les résultats de chaque publication 30 jours après sa sortie.", "You get the results of each post 30 days after it goes out."], // les pages d'avant le 2 janvier 2027
  ["Deux idées différentes, pour voir laquelle plaît le plus.", "Two different ideas, to see which one people like most."],
  ["2 Reels et 6 stories par créateur.", "2 Reels and 6 stories per creator."],
  ["Lancement", "Launch"],
  ["Une vidéo qui donne envie, un carrousel qui explique.", "A video that makes people want it, a carousel that explains it."],
  ["1 Reel, 1 carrousel et 3 stories par créateur.", "1 Reel, 1 carousel and 3 stories per creator."],
  ["1 Reel, 1 carrousel, 3 stories", "1 Reel, 1 carousel, 3 stories"],
  ["Sur Instagram et Facebook", "On Instagram and Facebook"],
  ["Aucun concurrent direct pendant ce temps", "No direct competitor during that time"],
  ["Vous publiez aussi les vidéos chez vous", "You post the videos on your side too"],
  ["Composez", "Build"], ["votre campagne", "your campaign"],
  ["Tout est", "Everything is"], ["compris", "included"],
  ["Vous répondez au mail", "You reply to the email"], ["Une phrase suffit, sans engagement.", "One sentence is enough, no commitment."],
  ["3 Reels et 9 stories par créateur, à republier chez vous pendant 3 mois.", "3 Reels and 9 stories per creator, yours to repost for 3 months."],
  ["1 Reel et 3 stories par créateur.", "1 Reel and 3 stories per creator."],
  ["Chaque chiffre porte sa date et vient du compte du créateur. Aucune vue n'est garantie.", "Every figure is dated and comes from the creator's own account. Views are never guaranteed."],
  ["Devant", "In front of"],
  ["la caméra", "the camera"],
  ["Choisissez", "Choose"],
  ["votre formule", "your package"],
  ["Rien à payer", "Nothing to pay"],
  ["aujourd'hui", "today"],
  ["Une question ?", "A question?"],
  ["Une idée", "An idea"],
  ["Ici, sans engagement.", "Right here, no commitment."],
  ["Vous signez le devis", "You sign the quote"],
  ["Marc vous l'envoie avec le contrat.", "Marc sends it to you with the contract."],
  ["Avant tout le monde, avec une série de retouches comprise.", "Before anyone else, with one round of edits included."],
  ["Vous recevez les résultats", "You get the results"],
  ["30 jours après la publication.", "30 days after the post."],
  ["Acompte de 50 % à la signature, le solde après publication.", "50% deposit on signature, the balance after the post."],
  ["Mention « Collaboration commerciale » sur chaque publication, obligatoire.", "Every post is labelled as a paid partnership, as required by law."],
  ["Chiffres des media kits, relevés par l'agence.", "Figures from the media kits, checked by the agency."],
  ["Notre conseil. Une vidéo par mois, pour qu'on se souvienne de vous.", "Our pick. One video a month, so people remember you."],
  ["3 Reels et 9 stories, à republier chez vous pendant 3 mois.", "3 Reels and 9 stories, yours to repost for 3 months."],
  ["Pour un lancement qui se voit.", "For a launch people notice."],
  ["Pour un premier essai.", "For a first try."],
  ["Diffusion en publicité", "Use in your ads"],
  ["1 mois, sur Instagram et Facebook", "1 month, on Instagram and Facebook"],
  ["Exclusivité dans votre secteur", "Exclusivity in your sector"],
  ["Aucun concurrent direct pendant 1 mois", "No direct competitor for 1 month"],
  ["Republication sur vos comptes", "Reposting on your accounts"],
  ["Pendant 3 mois", "For 3 months"],
  // Les textes d'avant le 29 décembre 2026, encore dans les pages déjà préparées
  ["Les personnes", "The people"],
  ["La personne", "The person"],
  ["derrière l'idée", "behind the idea"],
  ["Trois façons", "Three ways"],
  ["de le faire", "to do it"],
  ["Choisir ne vous", "Choosing doesn't"],
  ["engage pas encore", "commit you yet"],
  ["Une question", "A question"],
  ["avant de choisir ?", "before you choose?"],
  // La suite
  ["Vous choisissez", "You choose"],
  ["Un clic sur cette page. Marc est prévenu.", "One click on this page. Marc is notified."],
  ["Vous recevez le devis", "You get the quote"],
  ["Avec le contrat à relire. Rien ne démarre avant votre signature.", "With the contract to review. Nothing starts before you sign."],
  ["Vous validez la vidéo", "You approve the video"],
  ["Vous la voyez avant tout le monde, avec une série de retouches comprise.", "You see it before anyone else, with one round of edits included."],
  ["Vous avez les résultats", "You get the results"],
  ["Un bilan 30 jours après la publication.", "A report 30 days after the post."],
  // Les conditions
  ["Prix nets, TVA non applicable (article 293 B du CGI).", "Net prices, VAT not applicable (article 293 B of the French Tax Code)."],
  ["Acompte de 50 % à la signature, le solde après la publication.", "50% deposit on signature, the balance after the post."],
  ["Tournage sous 3 semaines après réception des produits.", "Filming within 3 weeks of receiving the products."],
  ["Chaque publication porte la mention « Collaboration commerciale », comme la loi le demande.", "Every post is labelled as a paid partnership, as French law requires."],
  ["Chiffres du media kit de chaque créateur, relevés par l'agence.", "Figures from each creator's media kit, checked by the agency."],
  // Les formules
  ["Trois mois", "Three months"],
  ["Celle que nous conseillons. Une vidéo par mois : le public reconnaît le format au deuxième épisode, et attend le troisième.", "The one we recommend. One video a month: people recognise the format by the second episode, and wait for the third."],
  ["3 Reels et 9 stories. Vous pouvez republier les vidéos sur vos comptes pendant 3 mois.", "3 Reels and 9 stories. You can repost the videos on your accounts for 3 months."],
  ["Deux vidéos", "Two videos"],
  ["Deux vidéos le même mois, pour un lancement qui se voit.", "Two videos in the same month, for a launch people notice."],
  ["2 Reels et 6 stories.", "2 Reels and 6 stories."],
  ["Une vidéo", "One video"],
  ["Une vidéo, pour essayer une fois.", "One video, to try it once."],
  ["1 Reel et 3 stories.", "1 Reel and 3 stories."],
  // Les options
  ["Utiliser les vidéos dans vos publicités", "Use the videos in your ads"],
  ["Pendant 1 mois, sur Instagram et Facebook", "For 1 month, on Instagram and Facebook"],
  ["Être la seule marque de votre secteur", "Be the only brand in your sector"],
  ["Pas de concurrent direct chez ce créateur pendant 1 mois", "No direct competitor with this creator for 1 month"],
  ["Republier les vidéos sur vos comptes", "Repost the videos on your accounts"],
  ["Pendant 3 mois. Déjà compris dans la formule de trois mois", "For 3 months. Already included in the three-month package"],
  // Les mois
  ["Janvier", "January"], ["Février", "February"], ["Mars", "March"], ["Avril", "April"], ["Mai", "May"], ["Juin", "June"],
  ["Juillet", "July"], ["Août", "August"], ["Septembre", "September"], ["Octobre", "October"], ["Novembre", "November"], ["Décembre", "December"],
];
/** Les pays des media kits qui ne s'écrivent pas pareil. */
const PAYS: readonly (readonly [string, string])[] = [
  ["Belgique", "Belgium"], ["Suisse", "Switzerland"], ["Royaume-Uni", "United Kingdom"], ["États-Unis", "United States"], ["Allemagne", "Germany"],
  ["Espagne", "Spain"], ["Italie", "Italy"], ["Maroc", "Morocco"], ["Algérie", "Algeria"], ["Tunisie", "Tunisia"], ["Pays-Bas", "Netherlands"],
];

const cherche = (l: readonly (readonly [string, string])[], de: 0 | 1, s: string) => l.find((x) => x[de] === s)?.[1 - de];
const min = (s: string) => s[0].toLowerCase() + s.slice(1);
const maj = (s: string) => s[0].toUpperCase() + s.slice(1);
const N = "\u00a0";

/** Les textes qui portent un nom ou un chiffre, dans un sens puis dans l'autre. */
const VERS_EN: readonly [RegExp, (m: RegExpExecArray) => string | undefined][] = [
  [/^Abonnés (.+)$/, (m) => `${m[1]} followers`],
  [/^(\d[\d\s+-]*) ans$/, (m) => `Aged ${m[1]}`],
  [/^Public en (.+)$/, (m) => `Audience in ${cherche(PAYS, 0, m[1]) ?? m[1]}`],
  [/^vues en moyenne par vidéo(?: (.+))?$/, (m) => `average views per ${m[1] ? `${m[1]} ` : ""}video`],
  [/^pour (.+)$/, (m) => `for ${m[1]}`],
  [/^Une vidéo pensée pour (.+?)(?:, avec (.+))?\.$/, (m) => `A video made for ${m[1]}${m[2] ? `, with ${m[2].replace(/ et /g, " and ")}` : ""}.`],
  [/^Une idée de vidéo pour (.+), (un|\d) créateurs? pour la porter et trois façons de le faire\.$/, (m) => `A video idea for ${m[1]}, ${m[2] === "un" ? "one creator" : `${m[2]} creators`} to carry it and three ways to do it.`],
  [/^(Début|Fin) (.+)$/, (m) => { const x = cherche(PAIRES, 0, maj(m[2])); return x && `${m[1] === "Fin" ? "Late" : "Early"} ${x}`; }],
  [/^(\d+)(?:,(\d+))? %$/, (m) => `${m[1]}${m[2] ? `.${m[2]}` : ""}%`],
  [/^\d{1,3}(?:[\u00a0\u202f ]\d{3})+$/, (m) => m[0].replace(/[\u00a0\u202f ]/g, ",")],
];
const VERS_FR: readonly [RegExp, (m: RegExpExecArray) => string | undefined][] = [
  [/^(.+) followers$/, (m) => `Abonnés ${m[1]}`],
  [/^Aged (\d[\d\s+-]*)$/, (m) => `${m[1]} ans`],
  [/^Audience in (.+)$/, (m) => `Public en ${cherche(PAYS, 1, m[1]) ?? m[1]}`],
  [/^average views per (?:(.+) )?video$/, (m) => `vues en moyenne par vidéo${m[1] ? ` ${m[1]}` : ""}`],
  [/^for (.+)$/, (m) => `pour ${m[1]}`],
  [/^A video made for (.+?)(?:, with (.+))?\.$/, (m) => `Une vidéo pensée pour ${m[1]}${m[2] ? `, avec ${m[2].replace(/ and /g, " et ")}` : ""}.`],
  [/^A video idea for (.+), (one|\d) creators? to carry it and three ways to do it\.$/, (m) => `Une idée de vidéo pour ${m[1]}, ${m[2] === "one" ? "un créateur" : `${m[2]} créateurs`} pour la porter et trois façons de le faire.`],
  [/^(Early|Late) (.+)$/, (m) => { const x = cherche(PAIRES, 1, m[2]); return x && `${m[1] === "Late" ? "Fin" : "Début"} ${min(x)}`; }],
  [/^(\d+)(?:\.(\d+))?%$/, (m) => `${m[1]}${m[2] ? `,${m[2]}` : ""} %`],
  [/^\d{1,3}(?:,\d{3})+$/, (m) => m[0].replace(/,/g, N)],
];

/** Un texte de départ dans l'autre langue ; un texte écrit à la main revient tel quel. */
export function texteDepart(s: string, vers: LanguePage): string {
  const direct = cherche(PAIRES, vers === "en" ? 0 : 1, s);
  if (direct) return direct;
  for (const [re, f] of vers === "en" ? VERS_EN : VERS_FR) {
    const m = re.exec(s);
    const x = m && f(m);
    if (x) return x;
  }
  return s;
}

/** Tous les textes d'un contenu. Les identifiants, les adresses et la note de l'équipe ne bougent pas. */
export function enLangue<T>(v: T, vers: LanguePage): T {
  const passe = (x: unknown, cle = ""): unknown => {
    if (typeof x === "string") return ["id", "avec", "image", "video", "photo", "note", "marque", "legende", "validite", "langue", "chiffres"].includes(cle) ? x : texteDepart(x, vers);
    if (Array.isArray(x)) return x.map((y) => passe(y, cle));
    if (x && typeof x === "object") return Object.fromEntries(Object.entries(x).map(([k, y]) => [k, passe(y, k)]));
    return x;
  };
  return passe(v) as T;
}

// ============================================================================
// _shared/miseEnPageTelegram.ts : l'allure commune des messages du groupe « TTP Validation »
// (demandes de Marc, 2 janvier 2027 : des titres en gras et en capitales, et le @ d'un créateur à
// toucher, « comme ça je peux regarder rapidement qui c'est »).
// ----------------------------------------------------------------------------
// Les mêmes règles que chez Alfred (agents/alfred/mise-en-page.mjs), qui vit sur l'iMac et n'est pas
// déployé ici : agents/alfred/tests/mise-en-page.test.ts vérifie que les deux rendent la même chose.
// Logique PURE.
// ============================================================================

/** En capitales, sauf un @compte, une adresse mail, une durée (« 14 h », « 32 min ») et « 1er ». */
export const enCapitales = (t: unknown): string => String(t).replace(/([\w.+-]*@[\w.-]+|\d+ ?(?:h|min|k€|er)(?!\p{L}))|[\s\S]/gu, (m, garde) => garde ?? m.toUpperCase());
/** Un titre de 60 caractères au plus ; une phrase entière garde son écriture. */
export const titreCapitales = (t: string): string => (t.length <= 60 ? enCapitales(t) : t);

/**
 * Le @ d'un créateur ouvre son vrai profil. Sans ce lien, Telegram ouvre l'utilisateur TELEGRAM du même
 * nom : quelqu'un d'autre. Instagram d'office ; un autre réseau quand le texte le dit juste avant
 * (« TikTok : @zoe.test ») ou juste après (« @zoe.test (TikTok) »). Jamais une adresse mail, un nom de
 * domaine, un bot, un @ coupé (« @zoe.te… »), une adresse web ni un bloc à copier.
 */
const PROFIL: Record<string, (c: string) => string> = {
  instagram: (c) => `https://www.instagram.com/${c}/`,
  tiktok: (c) => `https://www.tiktok.com/@${c}`,
  youtube: (c) => `https://www.youtube.com/@${c}`,
  twitch: (c) => `https://www.twitch.tv/${c}`,
  snapchat: (c) => `https://www.snapchat.com/add/${c}`,
  threads: (c) => `https://www.threads.net/@${c}`,
  facebook: (c) => `https://www.facebook.com/${c}`,
  x: (c) => `https://x.com/${c}`,
};
const RESEAU = "instagram|insta|tiktok|youtube|twitch|snapchat|snap|linkedin|twitter|threads|telegram|facebook|(?<=sur )x|x(?=\\s*:)|(?<=[(,] ?)x(?=\\))";
const ALIAS: Record<string, string> = { insta: "instagram", snap: "snapchat", twitter: "x" };
// Le réseau écrit juste avant l'emporte (« TikTok : @zoe.test ») ; sinon celui d'après, sauf s'il présente un autre
// compte (« @zoe.test · TikTok : @zoe.tt »). Sur la même ligne seulement.
const RESEAU_AVANT = new RegExp(`(?<!\\p{L})(${RESEAU})["»”]?\\s*(?:[:=(→–-]|(?:de|est)(?!\\p{L}))?\\s*["«“]?\\s*$`, "iu");
const AUDIENCE = "(?:\\d[\\d\\s.,]*(?:k|M|millions?)?\\s*(?:d['’])?(?:abonnés|followers)\\s+)?"; // « @zoe.test, 12 400 abonnés sur TikTok »
const RESEAU_APRES = new RegExp(`^["»”]?(?:\\)(?= sur | · ))?\\s*[(,·/|[–-]?\\s*${AUDIENCE}(?:sur\\s+)?(${RESEAU})(?!\\p{L})(?!["»”]?\\s*(?:[:=→]|[(–-]?\\s*["«“]?@))`, "iu");
const RESEAU_VIRGULE = new RegExp(`(?<!\\p{L})(${RESEAU})\\s*[,·|]\\s*$`, "iu");
const ENTRE_COMPTES = /^\s*(?:,|&amp;|\/|et|ou)\s*$/i;
const DOMAINE = /\.(?:com|fr|net|org|io|pro|eu|uk|be|ch|ca|de|es|it|co|app|email)$/i;
const COMPTES = /<a\b[^>]*>[\s\S]*?<\/a>|<(pre|code)\b[^>]*>[\s\S]*?<\/\1>|<[^>]+>|https?:\/\/[^\s<]+|(?<![\p{L}\p{N}_.@/%+-])@([A-Za-z0-9_](?:[A-Za-z0-9._]{0,28}[A-Za-z0-9_])?)(?![\p{L}\p{N}_@…]|\.[A-Za-z0-9_…]|-[A-Za-z0-9])/gu;
export function comptesCliquables(html: unknown): string {
  const s = String(html ?? "");
  let prec: { fin: number; dit?: string } = { fin: -1 };
  return s.replace(COMPTES, (tout: string, _bloc: string | undefined, nom: string | undefined, pos: number) => {
    if (!nom || nom.length < 2 || DOMAINE.test(nom) || /bot$/i.test(nom)) return tout;
    const nu = (x: string) => x.replace(/<[^>]*>?/g, "");
    const avant = nu(s.slice(Math.max(0, pos - 30), pos)).split("\n").at(-1)!;
    const apres = nu(s.slice(pos + tout.length, pos + tout.length + 60)).split("\n")[0];
    // Plusieurs comptes de suite (« TikTok : @zoe.tt, @lea.tt ») ont le même réseau.
    const suite = prec.fin >= 0 && ENTRE_COMPTES.test(nu(s.slice(prec.fin, pos))) ? prec.dit : undefined;
    const dit = (RESEAU_AVANT.exec(avant) ?? RESEAU_APRES.exec(apres) ?? RESEAU_VIRGULE.exec(avant))?.[1].toLowerCase() ?? suite;
    prec = { fin: pos + tout.length, dit };
    const url = PROFIL[dit ? ALIAS[dit] ?? dit : "instagram"];
    return url ? `<a href="${url(nom)}">@${nom}</a>` : tout;
  });
}

/** Un nombre ne quitte jamais son unité au bout d'une ligne (« 2 400 / € »), ni un deux-points ou un « · » son mot. */
const MOIS = "janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre|janv\\.|févr\\.|avr\\.|juil\\.|sept\\.|oct\\.|nov\\.|déc\\.";
const UNITE = `(?:h|min|€|k€|M€|%|HT|TTC|mois|jours?|ans?|semaines?|heures?|minutes?|secondes?|abonnés|vues|${MOIS})`;
const GROUPES = new RegExp(`(\\d) (?=\\d{3}(?: \\d{3})*\\s?${UNITE}(?!\\p{L}))`, "gu");
const AVEC_UNITE = new RegExp(`(\\d(?:er)?) (?=${UNITE}(?!\\p{L}))`, "gu");
const serrer = (t: string) =>
  t
    .replace(/\u202f/g, "\u00a0")
    .replace(GROUPES, "$1\u00a0")
    .replace(AVEC_UNITE, "$1\u00a0")
    .replace(/(\d\u00a0h) (?=\d{2}(?!\d))/g, "$1\u00a0")
    .replace(/€ (?=(?:HT|TTC)(?!\p{L}))/gu, "€\u00a0")
    .replace(/« /g, "«\u00a0")
    .replace(/ (?=[:;?!»·](?:\s|$|[).,]))/g, "\u00a0");
export const insecables = (html: unknown): string =>
  String(html ?? "")
    .split(/(<(?:pre|code)\b[\s\S]*?<\/(?:pre|code)>|<[^>]+>)/)
    .map((m, i) => (i % 2 ? m : serrer(m)))
    .join("");

/**
 * Une carte tient toujours dans un message de Telegram (4 096 caractères lus, balises à part) : au besoin, c'est
 * le texte replié qui raccourcit. Trop longue, elle ne partirait pas du tout.
 */
export function tenir(carte: (place: number) => string, place: number): string {
  const lus = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&(?:lt|gt|amp);/g, "x").length;
  let c = carte(place);
  for (let p = place; lus(c) > 4090 && p > 200; ) c = carte((p = Math.max(200, p - 100)));
  return c;
}

/** La dernière main, juste avant l'envoi d'un message en HTML. */
export const habiller = (html: unknown): string => insecables(comptesCliquables(html));

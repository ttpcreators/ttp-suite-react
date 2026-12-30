/**
 * Un lien Instagram doit ouvrir l'app Instagram, pas Safari (Marc, 30/12/2026). iOS garde le dernier
 * choix de la personne : une fois passé par Safari, un lien « https » y retourne toujours. L'app
 * iPhone donne donc aussi l'adresse propre à Instagram (`instagram://`), que Safari ne prend jamais.
 */
export type LienInstagram = {
  /** L'adresse du site, sur « www » : la seule forme que l'app Instagram accepte à coup sûr. */
  lien: string;
  /** La même chose dans l'app Instagram ; null quand on ne sait pas l'écrire (story, partage). */
  app: string | null;
};

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
/** Des pages d'Instagram, pas des comptes. */
const PAGES = new Set(["about", "accounts", "ads", "api", "business", "challenge", "creators", "developer", "developers", "direct", "download", "emails", "explore", "help", "legal", "oauth", "press", "privacy", "reels", "stories", "share", "support", "terms", "web"]);

/** Le numéro d'une publication, écrit dans son code (« C8abc… ») : c'est lui que l'app Instagram demande. */
export function numeroDuCode(code: string): string | null {
  // Au-delà de 11 signes, le code porte une clé de partage (compte privé) : le numéro est au début.
  const utile = code.length > 28 ? code.slice(0, -28) : code;
  if (!/^[A-Za-z0-9_-]{5,14}$/.test(utile)) return null;
  let n = 0n;
  for (const c of utile) n = n * 64n + BigInt(ALPHABET.indexOf(c));
  return n.toString();
}

/** Un lien vers un compte, une publication, un réel ou une story Instagram ; null pour tout le reste. */
export function lienInstagram(url: string): LienInstagram | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol) || !/^(www\.)?(instagram\.com|instagr\.am)$/i.test(u.hostname)) return null;
  const bouts = u.pathname.split("/").filter(Boolean);
  if (!bouts.length) return null;
  const lien = `https://www.instagram.com/${bouts.join("/")}/${u.search}`;
  // « /p/CODE », « /reel/CODE », et les mêmes derrière le nom du compte (« /lena/reel/CODE »).
  const i = bouts.findIndex((b) => /^(p|reel|reels|tv)$/i.test(b));
  if ((i === 0 || i === 1) && bouts[i + 1]) {
    const n = numeroDuCode(bouts[i + 1]);
    return { lien, app: n && `instagram://media?id=${n}` };
  }
  const debut = bouts[0].toLowerCase();
  if ((debut === "stories" || debut === "share") && bouts[1]) return { lien, app: null };
  if (bouts.length === 1 && !PAGES.has(debut) && /^[a-z0-9._]{1,30}$/.test(debut)) return { lien, app: `instagram://user?username=${debut}` };
  return null;
}

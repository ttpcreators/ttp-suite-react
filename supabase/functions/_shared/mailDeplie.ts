// ============================================================================
// _shared/mailDeplie.ts : le mail auquel on répond, déplié dans la carte à valider (demande de Marc,
// 1er janvier 2027 : « que je puisse aussi lire le mail directement concerné »). Logique PURE.
// ----------------------------------------------------------------------------
// « Lire son mail » sous une réponse à confirmer : le texte exact du mail reçu s'ajoute au bas de la
// carte, replié. Aucun message en plus, et la carte reprend sa forme normale dès que Marc a décidé
// (elle se recalcule depuis la base, _shared/validationTelegram.ts). `expediteur` et `quand` disent la
// même chose que sources.mjs sur l'iMac (testé par mailDeplie.test.ts).
// ============================================================================

export type MailRecu = { de: string; ts: number; texte: string; pieces?: string[]; /** Personne n'a répondu : c'est notre dernier mail. */ nous?: boolean };

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const net = (v: unknown, n: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/** « Julie Martin <julie@nova.test> » : « Julie Martin, nova.test » ; une messagerie gratuite ne dit rien de plus. */
export function expediteur(de: string): string {
  const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(String(de ?? ""));
  const nom = net(m?.[1], 60), adresse = net(m?.[2] ?? de, 90);
  const site = adresse.split("@")[1] ?? "";
  if (!nom) return adresse;
  return /^(gmail|hotmail|outlook|live|yahoo|icloud|me|orange|free|sfr|laposte|wanadoo|proton|protonmail)\./i.test(site) || !site ? nom : `${nom}, ${site}`;
}

/** « aujourd'hui à 9 h 05 », « hier à 21 h 29 », « mercredi 30 décembre à 21 h 29 ». */
export function quand(ts: number, maintenant = Date.now()): string {
  if (!Number(ts)) return "";
  const zone = { timeZone: "Europe/Paris" } as const;
  const jour = (t: number) => new Date(t).toLocaleDateString("sv-SE", zone);
  const d = new Date(Number(ts));
  const h = d.toLocaleTimeString("fr-FR", { ...zone, hour: "numeric", minute: "2-digit" }).replace(":", " h ");
  const annee = jour(ts).slice(0, 4) === jour(maintenant).slice(0, 4) || maintenant - ts < 120 * 86_400_000 ? {} : { year: "numeric" as const };
  const quel = jour(ts) === jour(maintenant) ? "aujourd'hui" : jour(ts) === jour(maintenant - 86_400_000) ? "hier" : d.toLocaleDateString("fr-FR", { ...zone, weekday: "long", day: "numeric", month: "long", ...annee });
  return `${quel} à ${h}`;
}

/** Le bloc replié, en `place` caractères au plus (HTML compris). Trop long : la suite est derrière « Voir le fil ». */
export function blocMailRecu(m: MailRecu, place: number, maintenant = Date.now()): string {
  const pieces = (m.pieces ?? []).map((p) => net(p, 50)).filter(Boolean);
  const qui = [m.nous ? "" : expediteur(m.de), quand(m.ts, maintenant)].filter(Boolean).join(", ");
  const tete = `<b>${m.nous ? "NOTRE DERNIER MAIL" : "SON MAIL"}</b>${qui ? ` · ${esc(qui)}` : ""}${pieces.length ? `\n<i>📎 ${esc(pieces.slice(0, 3).join(", "))}${pieces.length > 3 ? ` et ${pieces.length - 3} de plus` : ""}</i>` : ""}`;
  const texte = m.texte.trim() || "(mail sans texte)";
  const libre = place - tete.length - "\n<blockquote expandable></blockquote>".length;
  let corps = esc(texte);
  if (corps.length > libre) {
    const fin = "…\n[la suite avec « Voir le fil »]";
    let n = Math.max(0, libre - fin.length);
    while (n > 0 && esc(texte.slice(0, n)).length > libre - fin.length) n -= 20;
    // Coupé entre deux mots, jamais au milieu d'un seul.
    corps = esc(texte.slice(0, n).replace(/\s+\S*$/, "")) + fin;
  }
  return `${tete}\n<blockquote expandable>${corps}</blockquote>`;
}

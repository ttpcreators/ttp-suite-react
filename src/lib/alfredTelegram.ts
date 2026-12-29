/**
 * « Demander à Alfred » mène à sa discussion Telegram (Marc, 29 déc. 2026) : logique pure, testée
 * par alfredTelegram.test.ts. Le nom du bot n'est jamais dans le code (dépôt public) : il est écrit
 * une fois dans l'app, dans `agent.agents.reglages.telegram`, avec le choix de chaque compte. Le bot
 * d'un fondateur ne répond qu'à lui : l'autre peut rester dans l'app.
 */
export type ChoixAlfred = "telegram" | "app";
export type ReglageTelegram = { bot: string; comptes: Record<string, ChoixAlfred> };

/** « @nom », « nom » ou « https://t.me/nom » : le nom seul. "" si ce n'est pas un nom Telegram. */
export function nomDuBot(v: unknown): string {
  const nom = String(v ?? "").trim().replace(/^(?:https?:\/\/)?(?:www\.)?(?:t|telegram)\.me\//i, "").replace(/^@/, "").replace(/[/?#].*$/, "");
  return /^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(nom) ? nom : "";
}

export function lireTelegram(reglages: unknown): ReglageTelegram {
  const t = ((reglages as { telegram?: unknown } | null)?.telegram ?? {}) as { bot?: unknown; comptes?: unknown };
  const comptes: Record<string, ChoixAlfred> = {};
  if (t.comptes && typeof t.comptes === "object" && !Array.isArray(t.comptes))
    for (const [k, v] of Object.entries(t.comptes)) if (v === "telegram" || v === "app") comptes[k] = v;
  return { bot: nomDuBot(t.bot), comptes };
}

/** Où mène le bouton pour ce compte. null : il n'a pas encore choisi. */
export function choixDe(r: ReglageTelegram, compte: string): ChoixAlfred | null {
  const choix = r.comptes[compte] ?? null;
  return choix === "telegram" && !r.bot ? null : choix;
}

/** La discussion, avec un début de message quand on part d'une fiche. */
export function lienTelegram(bot: string, message?: string): string {
  const texte = message?.trim();
  return `https://t.me/${bot}${texte ? `?text=${encodeURIComponent(texte)}` : ""}`;
}

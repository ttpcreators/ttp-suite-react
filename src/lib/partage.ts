/**
 * Partager un lien en un geste (testé par partage.test.ts) : le menu de partage du
 * téléphone (WhatsApp, message Instagram, Mail, AirDrop) avec le lien déjà prêt, sinon la
 * copie du lien. L'environnement (partage, presse-papiers) est passé en paramètre pour être
 * testable sans navigateur ; `envNavigateur()` le lit dans le navigateur.
 *
 * iPhone : le menu ne s'ouvre que dans le geste de l'utilisateur. Appeler `partagerLien`
 * directement dans le clic, sans `await` avant.
 */

export type DonneesPartage = { title?: string; url: string };
export type PartageEnv = {
  share?: (d: DonneesPartage) => Promise<void>;
  copy?: (texte: string) => Promise<void>;
};
/** partage : menu ouvert et envoyé ; copie : lien copié ; annule : menu fermé sans rien ; echec : ni l'un ni l'autre. */
export type PartageResultat = "partage" | "copie" | "annule" | "echec";

/** Le créateur a fermé le menu de partage sans choisir d'app : on ne copie rien en douce. */
export function estAnnulation(e: unknown): boolean {
  return !!e && typeof e === "object" && (e as { name?: unknown }).name === "AbortError";
}

export async function partagerLien(d: DonneesPartage, env: PartageEnv): Promise<PartageResultat> {
  if (env.share) {
    try {
      await env.share(d);
      return "partage";
    } catch (e) {
      if (estAnnulation(e)) return "annule";
      // Partage refusé (autorisation, données) : on retombe sur la copie du lien.
    }
  }
  if (env.copy) {
    try {
      await env.copy(d.url);
      return "copie";
    } catch {
      /* presse-papiers bloqué */
    }
  }
  return "echec";
}

/** Partage et presse-papiers du navigateur (absents : undefined). */
export function envNavigateur(): PartageEnv {
  const nav = typeof navigator !== "undefined" ? navigator : undefined;
  return {
    share: nav && typeof nav.share === "function" ? (d) => nav.share(d) : undefined,
    copy: nav?.clipboard && typeof nav.clipboard.writeText === "function" ? (s) => nav.clipboard.writeText(s) : undefined,
  };
}

/** Le navigateur a-t-il un menu de partage ? (sinon, le bouton « Copier le lien » suffit). */
export function peutPartager(env: PartageEnv = envNavigateur()): boolean {
  return !!env.share;
}

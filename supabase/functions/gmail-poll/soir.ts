// ============================================================================
// gmail-poll/soir.ts : l'envoi du mail du soir aux créateurs sans notifications.
// ----------------------------------------------------------------------------
// Règles, journal et choix des destinataires : _shared/mailDuSoirDb.ts. Ici : la boîte qui
// l'envoie (talent@, sinon partnerships@) et les deux essais à la main (agence ou CRON_SECRET) :
//   { "mail_du_soir": "apercu" } : qui recevrait quoi, sans rien envoyer ;
//   { "mail_du_soir": "essai", "createur": "ZZZ …" } : le mail d'un compte de test, tout de suite.
// ============================================================================

import { mimeMessage } from "../_shared/backup.ts";
import { boxToken, envoyerMime, talentAddress } from "../_shared/gmailBox.ts";
import type { getServiceClient } from "../_shared/google.ts";
import { apercuDuSoir, essaiDuSoir, passageDuSoir, resultatEnvoi, type Envoi, type MailCreateur } from "../_shared/mailDuSoirDb.ts";
import { EN_TETE_APP } from "../_shared/mailKind.ts";

type Sb = ReturnType<typeof getServiceClient>;

const DOMAINE = (Deno.env.get("AGENCY_MAIL_DOMAIN") ?? "ttpcreators.pro").toLowerCase();

const envoyeur = (sb: Sb) => async (m: MailCreateur): Promise<Envoi> => {
  const talent = talentAddress();
  let jeton: string;
  try {
    jeton = await boxToken(sb, talent ? "talent" : "partnerships", "send");
  } catch (e) {
    console.error("mail du soir, boîte indisponible", (e as Error)?.message);
    return "plus_tard";
  }
  const res = await envoyerMime(jeton, mimeMessage({
    from: `TTP Creators <${talent || `partnerships@${DOMAINE}`}>`, to: [m.a], subject: m.sujet, html: m.html,
    // Pas de réponse automatique en retour, et pas de copie dans la boîte mail de son espace.
    entetes: { "Auto-Submitted": "auto-generated", [EN_TETE_APP]: "mail-du-soir" },
  }));
  if (!res.ok) console.error("mail du soir", res.status, (await res.text().catch(() => "")).slice(0, 200));
  return resultatEnvoi(res.status);
};

/** Le passage de 18 h ; null hors de l'heure ou quand il n'y a rien à dire. Ne lève jamais. */
export const mailDuSoir = (sb: Sb) => passageDuSoir(sb, { now: new Date(), domaine: DOMAINE, envoyer: envoyeur(sb) });

export async function mailDuSoirALaMain(sb: Sb, demande: { mail_du_soir?: unknown; createur?: unknown }): Promise<Record<string, unknown>> {
  try {
    if (demande.mail_du_soir === "apercu") return { ok: true, apercu: await apercuDuSoir(sb, new Date(), DOMAINE) };
    if (demande.mail_du_soir === "essai") return { ok: true, ...(await essaiDuSoir(sb, String(demande.createur ?? "").trim(), { now: new Date(), domaine: DOMAINE, envoyer: envoyeur(sb) })) };
    return { error: "demande_inconnue" };
  } catch (e) {
    return { error: (e as Error)?.message ?? "erreur" };
  }
}

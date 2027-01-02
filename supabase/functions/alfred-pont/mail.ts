// ============================================================================
// alfred-pont/mail.ts : le vrai mail, à montrer à Marc sous la réponse d'Alfred (1er janvier 2027).
// ----------------------------------------------------------------------------
// { action: "mail", fil, boite?, rang? } → { ok, de, a, ts, objet, texte, pieces, rang, total, boite, url }.
// Le dernier message reçu du fil (ou le n° `rang`), mail transféré compris, et le lien qui l'ouvre dans
// Spark, sur le téléphone. Lecture seule : rien n'est marqué lu. Sans boîte, les deux de l'agence
// sont essayées. Le texte vient de l'extérieur : l'iMac l'envoie à Marc et ne le garde pas.
// ============================================================================
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { vientDeNous } from "../_shared/dossier.ts";
import { sparkLink } from "../_shared/mcpAdmin.ts";
import { boxAddress, lireMailEntier } from "../ttp-mcp/gmail.ts";

/** Un mail affiché en entier : au delà, Marc l'ouvre (trois messages Telegram au plus). */
const TEXTE_MAX = 12_000;

export async function mailPourMarc(sb: SupabaseClient, corps: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fil = String(corps.fil ?? "").trim();
  if (!/^[0-9a-f]{12,20}$/i.test(fil)) return { error: "fil attendu (rechercher_mails le donne)" };
  const dite = String(corps.boite ?? "").trim().toLowerCase().replace(/@(ttpcreators\.pro)?$/, "");
  const rang = Number.isInteger(corps.rang) ? Number(corps.rang) : 0;
  const agence = Deno.env.get("AGENCY_MAIL_DOMAIN") ?? "ttpcreators.pro";
  // La boîte donnée d'abord, puis celles de l'agence : Alfred se trompe parfois de boîte, jamais de fil.
  const boites = [...new Set([dite, "partnerships", "talent"].filter(Boolean))];
  let raison = "fil introuvable";
  for (const boite of boites) {
    try {
      const m = await lireMailEntier(sb, boite, fil, rang, (de) => vientDeNous(de, boite, agence));
      if (!m) continue;
      const { rfcId, messageId, ...vu } = m;
      return { ok: true, ...vu, texte: m.texte.slice(0, TEXTE_MAX), boite, url: sparkLink(boxAddress(boite), rfcId, messageId) };
    } catch (e) {
      raison = String((e as Error)?.message ?? e).slice(0, 160);
    }
  }
  return { error: raison };
}

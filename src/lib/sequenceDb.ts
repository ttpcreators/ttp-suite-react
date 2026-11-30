/**
 * Écriture de la séquence de prospection d'une fiche contact depuis l'app (bouton « Fait » des
 * Séquences du jour, page À contacter). Règles : supabase/functions/_shared/sequence.ts.
 *
 * L'écriture est conditionnelle : elle n'a lieu que si la séquence n'a pas changé depuis que
 * l'app l'a lue (même `maj`). Si la relève (gmail-reconcile), Alfred ou une réponse lue par
 * gmail-poll l'a écrite entre-temps, rien n'est écrit et la séquence fraîche est renvoyée :
 * jamais de double avance.
 */
import { supabase } from "./supabase";
import { etapeFaite, lireSequence, type Sequence } from "../../supabase/functions/_shared/sequence.ts";

export type FaitResultat =
  | { ok: true; sequence: Sequence }
  | { ok: false; raison: "change"; sequence?: unknown }
  | { ok: false; raison: "erreur" };

/** La prochaine étape prévue (relance partie) est faite. `lue` : la colonne `sequence` telle que l'app l'a lue. */
export async function marquerEtapeFaite(contactId: string, lue: unknown, now = new Date()): Promise<FaitResultat> {
  const seq = lireSequence(lue);
  const next = seq ? etapeFaite(seq, {}, now) : null;
  if (!next) return { ok: false, raison: "change" };
  const majLue = (lue as { maj?: unknown } | null)?.maj;
  const maj = supabase.from("contacts").update({ sequence: next }).eq("id", contactId);
  const { data, error } = await (typeof majLue === "string" ? maj.eq("sequence->>maj", majLue) : maj.is("sequence->>maj", null)).select("id");
  if (error) {
    console.warn("[sequence] fait :", error.message);
    return { ok: false, raison: "erreur" };
  }
  if (data?.length) return { ok: true, sequence: next };
  // Aucune ligne écrite : séquence changée entre-temps, ou écriture refusée. On relit pour
  // afficher l'état réel ; même `maj` qu'avant = refus, pas un changement.
  const frais = await supabase.from("contacts").select("sequence").eq("id", contactId).maybeSingle<{ sequence: unknown }>();
  if (frais.error || !frais.data) return { ok: false, raison: "erreur" };
  const majFraiche = (frais.data.sequence as { maj?: unknown } | null)?.maj;
  return majFraiche === majLue ? { ok: false, raison: "erreur" } : { ok: false, raison: "change", sequence: frais.data.sequence };
}

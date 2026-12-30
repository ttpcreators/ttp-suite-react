import { lireTrace, type Trace } from "../../supabase/functions/_shared/signature.ts";
import { supabase } from "./supabase";

/**
 * La signature et le paraphe du compte connecté (table `signatures`, chacun les siens). Sans la
 * table (SQL 2026-12-29-signatures pas encore passé) ou hors ligne, ils restent sur l'appareil.
 */
export type Signatures = { signature: Trace | null; paraphe: Trace | null };

const cle = (uid: string) => `ttp:signature:${uid}`;
const compte = async () => (await supabase.auth.getSession()).data.session?.user.id ?? "";
function surAppareil(uid: string): Signatures {
  try {
    const v = JSON.parse(localStorage.getItem(cle(uid)) ?? "{}") as Record<string, unknown>;
    return { signature: lireTrace(v.signature), paraphe: lireTrace(v.paraphe) };
  } catch {
    return { signature: null, paraphe: null };
  }
}

export async function lireSignatures(): Promise<Signatures> {
  const uid = await compte();
  const ici = surAppareil(uid);
  const { data, error } = await supabase.from("signatures").select("signature, paraphe").eq("user_id", uid).maybeSingle<{ signature: unknown; paraphe: unknown }>();
  if (error) return ici;
  return { signature: lireTrace(data?.signature) ?? ici.signature, paraphe: lireTrace(data?.paraphe) ?? ici.paraphe };
}

/** Garde les deux tracés. Le compte d'abord ; l'appareil seulement si la base ne peut pas. */
export async function garderSignatures(s: Signatures): Promise<void> {
  const uid = await compte();
  if (!uid) return;
  const { error } = await supabase.from("signatures").upsert({ user_id: uid, ...s, maj_le: new Date().toISOString() });
  try {
    if (error) localStorage.setItem(cle(uid), JSON.stringify(s));
    else localStorage.removeItem(cle(uid));
  } catch {
    /* stockage plein ou interdit : elle sert pour ce document */
  }
}

import { useEffect, useSyncExternalStore } from "react";
import { assistantDe, reglagesAvecAssistant, SANS_ASSISTANT, type Assistant, type ConnexionMienne } from "@/lib/assistant";
import type { ChoixAlfred } from "@/lib/alfredTelegram";
import { supabase } from "@/lib/supabase";
import { getCache, setCache } from "@/lib/viewCache";

/*
 * L'assistant du compte connecté (règles : src/lib/assistant.ts), lu une fois et partagé par toute
 * l'app. Gardé sur l'appareil avec les écrans du matin : son prénom est là dès l'ouverture.
 */
const CLE = "assistant";
const abonnes = new Set<() => void>();
let lecture: Promise<void> | null = null;

type Ligne = { id: string; nom: string | null; reglages: Record<string, unknown> | null };
const agents = () => supabase.schema("agent").from("agents");
const lireLigne = () => agents().select("id, nom, reglages").or("slug.eq.talent-manager,nom.ilike.Alfred").limit(1);

async function lire(): Promise<void> {
  const { data: s } = await supabase.auth.getSession();
  const compte = s.session?.user.id;
  if (!compte) return;
  const [l, c] = await Promise.all([lireLigne(), supabase.from("mcp_grants").select("id, client_name, agent").eq("user_id", compte).is("revoked_at", null)]);
  if (l.error || c.error) return; // pas lu (hors ligne) : on garde ce que l'app savait
  setCache<Assistant>(CLE, assistantDe(compte, ((l.data as Ligne[] | null) ?? [])[0] ?? null, (c.data as ConnexionMienne[] | null) ?? []));
  abonnes.forEach((f) => f());
}

const instantane = () => getCache<Assistant>(CLE) ?? SANS_ASSISTANT;

export function useAssistant(): Assistant {
  useEffect(() => {
    lecture ??= lire().catch(() => undefined);
  }, []);
  return useSyncExternalStore((f) => (abonnes.add(f), () => void abonnes.delete(f)), instantane, () => SANS_ASSISTANT);
}

/** Écrit le prénom et le bot du sien. Relu juste avant : ses heures et ses règles vivent dans le même champ. */
export async function noterAssistant(compte: string, x: { nom: string; bot: string; choix: ChoixAlfred }): Promise<boolean> {
  const { data, error } = await lireLigne();
  const ligne = ((data as Ligne[] | null) ?? [])[0];
  if (error || !ligne) return false;
  const { data: ecrit, error: e } = await agents().update({ reglages: reglagesAvecAssistant(ligne.reglages, compte, x) }).eq("id", ligne.id).select("id");
  if (e || !ecrit?.length) return false;
  await (lecture = lire().catch(() => undefined));
  return true;
}

import { etatAppIphone, type AppIphone } from "./ancienneIcone";
import { supabase } from "./supabase";

/** Relue au retour sur la page (l'app vient peut-être d'être installée), une fois par minute au plus. */
const GARDEE_MS = 60_000;
let lecture: { uid: string; quand: number; app: Promise<AppIphone | null> } | null = null;

async function lire(uid: string): Promise<AppIphone | null> {
  const { data, error } = await supabase.from("push_subscriptions").select("ua").eq("user_id", uid).like("endpoint", "apns:%").limit(10);
  if (!error) return etatAppIphone((data ?? []) as { ua: string | null }[]);
  lecture = null; // hors connexion : on relira au prochain passage
  return null;
}

/** L'app iPhone du compte connecté. null : pas de session, ou lecture impossible. */
export async function lireAppIphone(): Promise<AppIphone | null> {
  const { data } = await supabase.auth.getSession();
  const uid = data.session?.user.id;
  if (!uid) return null;
  if (lecture?.uid !== uid || Date.now() - lecture.quand > GARDEE_MS) lecture = { uid, quand: Date.now(), app: lire(uid) };
  return lecture.app;
}

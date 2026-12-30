import { supabase } from "@/lib/supabase";

/** Adresse du connecteur (serveur MCP) : Paramètres › Assistants IA. */
export const MCP_URL = "https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/ttp-mcp";

/** Crée la clé d'un second agent (ttp-mcp, /cle : fondateurs seulement). La clé n'est rendue qu'ici, une fois. */
export async function creerCleAgent(nom: string): Promise<{ cle: string } | { erreur: string }> {
  const { data } = await supabase.auth.getSession();
  const jeton = data.session?.access_token;
  if (!jeton) return { erreur: "Reconnecte-toi, puis réessaie" };
  try {
    const res = await fetch(`${MCP_URL}/cle`, { method: "POST", headers: { Authorization: `Bearer ${jeton}`, "Content-Type": "application/json" }, body: JSON.stringify({ nom }) });
    const r = (await res.json().catch(() => ({}))) as { cle?: string; error_description?: string };
    if (res.ok && r.cle) return { cle: r.cle };
    // L'ancienne version du connecteur ne connaît pas cette adresse.
    if (res.status === 404) return { erreur: "Pas encore activé : une mise à jour est en attente" };
    return { erreur: r.error_description ?? "Clé non créée, réessaie" };
  } catch {
    return { erreur: "Pas de réseau, réessaie" };
  }
}

/** Le message à coller dans l'assistant : il construit la connexion, sans jamais voir la clé dans la discussion. */
export function messagePourAgent(nom: string): string {
  return [
    `Crée un connecteur personnalisé nommé « TTP Suite » vers ce serveur MCP : ${MCP_URL}`,
    "Transport : HTTP (streamable), réponses en JSON. Il demande un en-tête Authorization : Bearer suivi d'une clé.",
    "Ouvre ta fenêtre sécurisée pour que je colle la clé : ne me la demande jamais dans la discussion et ne l'écris nulle part.",
    `Ensuite, lis les instructions du serveur : tu y es ${nom}, à côté d'Alfred. Commence toujours par l'outil journal_agents, pour savoir ce qui est déjà fait.`,
  ].join("\n");
}

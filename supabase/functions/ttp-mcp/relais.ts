// ============================================================================
// ttp-mcp/relais.ts : un appel servi loin de la base est refait près d'elle.
// ----------------------------------------------------------------------------
// Une fonction tourne près de celui qui l'appelle. La base est à Londres et claude.ai appelle
// depuis les États-Unis : chaque petite lecture y coûte 111 ms au lieu de 26, et un outil en fait
// de 5 à 35 (relevé du 2 janvier 2027 : 1,9 s l'appel médian et 235 appels de plus de 6 s en un
// jour, contre 29 pour Alfred, servi par Zurich). La fonction lointaine passe donc l'appel, tel
// quel, à la même fonction à Londres, et rend sa réponse.
// - Jamais deux fois la même action : l'appel est refait sur place seulement si Londres n'a rien
//   commencé, ou s'il ne fait que lire. Une écriture coupée en route rend une erreur qui le dit.
// - Depuis l'Europe, rien ne change : le détour coûterait ce qu'il fait gagner.
// ============================================================================

/** La région de la base (Londres). À changer si le projet Supabase déménage. */
export const REGION_BASE = "eu-west-2";
/** Posé sur l'appel relayé : la fonction de Londres ne le relaie pas à son tour. */
export const ENTETE_RELAIS = "x-ttp-relais";
/** Ce que l'appel relayé garde de l'appel d'origine. */
const ENTETES_PASSES = ["authorization", "content-type", "accept", "mcp-protocol-version", "mcp-session-id"];
/** Ce que la réponse garde : le reste (longueur, compression) ne vaut que pour l'aller de Londres. */
const ENTETES_RENDUS = ["content-type", "cache-control", "www-authenticate", "allow", "mcp-session-id"];
/** Notre fonction ne répond ici que par ces codes : tout autre vient de la plateforme. */
const A_NOUS = [200, 202, 400, 401];
/** La fonction n'a pas démarré (en-tête sb-error-code) : rien n'a été fait. */
const PAS_DEMARREE = /^(BOOT_ERROR|NOT_FOUND|RATE_LIMIT_EXCEEDED|LOAD_FUNCTION_\w+)$/;
/** La fonction a démarré puis a planté ou dépassé son temps : la refaire ici échouerait pareil. */
const PLANTEE = /^(EDGE_FUNCTION_ERROR|IDLE_TIMEOUT|WORKER_\w+)$/;
/** Londres ne répond pas : cette instance travaille sur place pendant une minute. */
const REPOS_MS = 60_000;

const COUPE = "Erreur : la liaison s'est coupée pendant cet appel. Il a peut-être été fait : vérifie avant de le refaire.";

type Message = { id?: unknown; method?: unknown; params?: { name?: unknown } };
const messages = (corps: string): { liste: Message[]; lot: boolean } => {
  try {
    const v = JSON.parse(corps) as unknown;
    return { lot: Array.isArray(v), liste: (Array.isArray(v) ? v : [v]).filter((m): m is Message => !!m && typeof m === "object") };
  } catch {
    return { lot: false, liste: [] };
  }
};

/** Réponse MCP d'une écriture dont on ne sait pas si elle a été faite. */
function reponseCoupee(corps: string): unknown {
  const { liste, lot } = messages(corps);
  const l = liste.filter((m) => m.id !== undefined).map((m) =>
    m.method === "tools/call"
      ? { jsonrpc: "2.0", id: m.id, result: { content: [{ type: "text", text: COUPE }], isError: true } }
      : { jsonrpc: "2.0", id: m.id, error: { code: -32603, message: COUPE } });
  return lot ? l : l[0] ?? { jsonrpc: "2.0", id: null, error: { code: -32603, message: COUPE } };
}

export type Relais = {
  url: string;
  /** Région de cette instance (SB_REGION) ; absente en local. */
  region: string | undefined;
  /** Un outil qui écrit : son appel ne se refait jamais dans le doute. */
  ecrit: (outil: string) => boolean;
  entetes: Record<string, string>;
  aller?: typeof fetch;
  maintenant?: () => number;
};

/** Crée le relais d'une instance. Il rend la réponse de Londres, ou null : l'appel se fait sur place. */
export function creerRelais(r: Relais): (req: Request, corps: string) => Promise<Response | null> {
  const loin = !!r.region && !r.region.startsWith("eu-");
  const heure = r.maintenant ?? Date.now;
  let repos = 0;
  return async (req, corps) => {
    if (!loin || req.headers.has(ENTETE_RELAIS) || heure() < repos) return null;
    // Londres n'a pas répondu. Rien de commencé, ou rien qui écrive : l'appel se fait ici.
    const sansLondres = (rienFait: boolean, pourquoi: string): Response | null => {
      repos = heure() + REPOS_MS;
      console.warn("ttp-mcp relais", r.region, pourquoi.slice(0, 160));
      const ecrit = messages(corps).liste.some((m) => m.method === "tools/call" && r.ecrit(String(m.params?.name ?? "")));
      if (rienFait || !ecrit) return null;
      return new Response(JSON.stringify(reponseCoupee(corps)), { status: 200, headers: { ...r.entetes, "Content-Type": "application/json", "Cache-Control": "no-store" } });
    };
    const entetes: Record<string, string> = { "x-region": REGION_BASE, [ENTETE_RELAIS]: "1" };
    for (const h of ENTETES_PASSES) {
      const v = req.headers.get(h);
      if (v) entetes[h] = v;
    }
    let rep: Response, texte: string;
    try {
      // Le corps part en flux : un texte, le moteur (Deno) le renvoie de lui-même quand une liaison déjà
      // ouverte casse, et l'action se faisait deux fois (essai du 2 janvier 2027).
      rep = await (r.aller ?? fetch)(r.url, { method: "POST", headers: entetes, body: new Blob([corps]).stream() });
      // Lue en entier ici : coupée au milieu, elle compte comme une panne, pas comme une réponse.
      texte = await rep.text();
    } catch (e) {
      const { name, message, cause } = e as Error;
      const detail = `${name} ${message} ${cause ? String(cause) : ""}`;
      // Refusé avant de partir (trop d'appels d'affilée), ou jamais relié.
      return sansLondres(name === "RateLimitError" || /\(Connect\)|dns error|tcp connect/i.test(detail), detail);
    }
    const panne = rep.headers.get("sb-error-code") ?? "";
    if (!A_NOUS.includes(rep.status) && !PLANTEE.test(panne)) {
      // Un refus de la porte d'entrée (404, 413, 429…) arrive avant que la fonction démarre.
      return sansLondres(PAS_DEMARREE.test(panne) || rep.status < 500, `${rep.status} ${panne}`);
    }
    const rendus: Record<string, string> = { ...r.entetes };
    for (const h of ENTETES_RENDUS) {
      const v = rep.headers.get(h);
      if (v) rendus[h] = v;
    }
    return new Response(texte || null, { status: rep.status, headers: rendus });
  };
}

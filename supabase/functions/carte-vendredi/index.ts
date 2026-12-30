// ============================================================================
// carte-vendredi/index.ts : « Ce que l'agence a fait pour toi » (carte du vendredi).
// ----------------------------------------------------------------------------
// Deux usages :
//   1. JWT créateur : renvoie SA carte de la semaine, filtrée ici, côté serveur
//      (le créateur ne lit ni les tâches internes ni le blob agence). JWT agence : la
//      carte du créateur nommé dans `creator` (aperçu de l'espace créateur).
//   2. CRON_SECRET (pg_cron, le vendredi, sql/2026-11-29-carte-vendredi.sql) avec
//      { kind: "vendredi" } : une notification à chaque créateur qui a au moins une ligne.
//      Seul le passage de 17 h à Paris envoie (le cron tape à 15 h et 16 h UTC) ;
//      `force: true` pour un essai hors créneau. Réglage agence `notifPrefs.pushCarteVendredi`.
// Les règles (ce qui entre dans la carte, ce qui n'en sort jamais) sont dans
// _shared/carteVendredi.ts, testées.
//
// AUTH (config.toml → verify_jwt = false, appelé par pg_cron) : CRON_SECRET ou JWT vérifié ici.
// Secrets : CRON_SECRET, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.
// ============================================================================

import { corsHeaders, getServiceClient, timingSafeEqualStr } from "../_shared/google.ts";
import { deepLinkUrl, loadNotifPrefs, makePayload, pushReady, sendTo } from "../_shared/push.ts";
import { carteVendredi, semaine, textePush, TITRE_PUSH, type Carte, type CarteIn } from "../_shared/carteVendredi.ts";

const CRON_SECRET = Deno.env.get("CRON_SECRET") ?? "";
const HEURE_ENVOI = 17;

type Sb = ReturnType<typeof getServiceClient>;
type Donnees = Omit<CarteIn, "createur" | "now"> & { langs: Map<string, "fr" | "en">; actifs: string[] };

/** Heure à Paris (0 à 23). */
function heureParis(now: Date): number {
  const h = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hour12: false }).format(now);
  return Number(h) % 24;
}

/** Une lecture qui échoue donne une liste vide (rien ne sort plutôt qu'un doute). */
async function lire<T>(nom: string, q: PromiseLike<{ data: unknown; error: { message?: string } | null }>): Promise<T[]> {
  const { data, error } = await q;
  if (error) {
    console.error(`carte-vendredi: lecture ${nom} impossible`, error.message ?? error);
    return [];
  }
  return (data ?? []) as T[];
}

/** Tout ce qui a bougé depuis la veille du lundi (le tri fin, à l'heure de Paris, est dans carteVendredi). */
async function charger(sb: Sb, now: Date): Promise<Donnees> {
  const { du } = semaine(now);
  const [y, m, d] = du.split("-").map(Number);
  const depuis = new Date(Date.UTC(y, m - 1, d - 1)).toISOString();

  const creators = await lire<{ name: string | null; lang: string | null; status: string | null }>(
    "creators", sb.from("creators").select("name,lang,status"),
  );
  const todos = await lire<CarteIn["todos"][number]>(
    "todos",
    sb.from("todos").select("text,creator,creators,source,visible_createur,done,done_at")
      .eq("done", true).eq("source", "agency").eq("visible_createur", true).gte("done_at", depuis),
  );
  const etapes = await lire<{ collab_id: string; step: number; reached_at: string }>(
    "collab_steps", sb.from("collab_steps").select("collab_id,step,reached_at").gte("reached_at", depuis),
  );
  const ids = [...new Set(etapes.map((e) => e.collab_id).filter(Boolean))];
  const collabs = ids.length
    ? await lire<CarteIn["collabs"][number]>("collabs", sb.from("collabs").select("id,brand,creator").in("id", ids))
    : [];
  const briefs = await lire<CarteIn["briefs"][number]>(
    "briefs", sb.from("briefs").select("brand,creator,created_at").gte("created_at", depuis),
  );
  const documents = await lire<CarteIn["documents"][number]>(
    "documents", sb.from("documents").select("creator,type,path,created_at").gte("created_at", depuis),
  );

  const langs = new Map<string, "fr" | "en">();
  const actifs: string[] = [];
  for (const c of creators) {
    const n = String(c.name ?? "").trim();
    if (!n) continue;
    langs.set(n, c.lang === "en" ? "en" : "fr");
    if (String(c.status ?? "actif").toLowerCase() !== "inactif") actifs.push(n);
  }
  return { roster: [...langs.keys()], todos, collabs, etapes, briefs, documents, langs, actifs };
}

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get("Origin"));
  const json = (b: unknown, status = 200) =>
    new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const authz = req.headers.get("Authorization") ?? "";
  const bearer = authz.startsWith("Bearer ") ? authz.slice(7).trim() : "";
  if (!bearer) return json({ error: "unauthorized" }, 401);

  let body: { kind?: string; force?: boolean; creator?: string } = {};
  try {
    body = await req.json();
  } catch {
    /* pas de corps */
  }

  const sb = getServiceClient();
  const now = new Date();

  // ─── 2. Le push du vendredi (pg_cron) ───
  if (CRON_SECRET && timingSafeEqualStr(bearer, CRON_SECRET)) {
    if (body.kind !== "vendredi") return json({ error: "kind_inconnu" }, 400);
    const s = semaine(now);
    const force = body.force === true;
    if (!force && s.jour !== 4) return json({ ok: true, skipped: "pas_vendredi" });
    if (!force && heureParis(now) !== HEURE_ENVOI) return json({ ok: true, skipped: `hors_${HEURE_ENVOI}h`, parisHour: heureParis(now) });
    if (!pushReady()) return json({ error: "vapid_not_configured" }, 500);
    const prefs = await loadNotifPrefs(sb);
    if (prefs.pushCarteVendredi === false) return json({ ok: true, skipped: "pref_off" });

    const data = await charger(sb, now);
    let createurs = 0;
    let envoyes = 0;
    let vides = 0;
    for (const nom of data.actifs) {
      const carte = carteVendredi({ ...data, createur: nom, now });
      if (!carte.items.length) {
        vides++;
        continue;
      }
      const lang = data.langs.get(nom) ?? "fr";
      const r = await sendTo(sb, { creator: nom }, makePayload({
        kind: "agency-activity",
        title: TITRE_PUSH[lang],
        body: textePush(carte, lang),
        url: deepLinkUrl({ open: "cs-tab", tab: "accueil" }),
        tag: `ttp-vendredi-${carte.du}`,
        lang,
      }, { capitalize: true }), { secours: false }); // un résumé : son mail du soir a déjà dit chaque nouvelle
      createurs++;
      envoyes += r.sent;
    }
    // Pas de nom dans la réponse (journaux du cron) : des comptes seulement.
    return json({ ok: true, semaine: `${s.du}→${s.au}`, createurs, envoyes, vides });
  }

  // ─── 1. La carte d'un créateur (espace créateur, ou aperçu par l'agence) ───
  const { data: u, error: uErr } = await sb.auth.getUser(bearer);
  if (uErr || !u?.user) return json({ error: "unauthorized" }, 401);
  const { data: prof, error: profErr } = await sb
    .from("profiles").select("role,creator_name").eq("user_id", u.user.id)
    .maybeSingle<{ role: string; creator_name: string | null }>();
  // Fail-closed : profil illisible ou absent, rôle inconnu → refus.
  if (profErr || !prof) return json({ error: "forbidden" }, 403);
  let nom = "";
  if (prof.role === "creator") nom = String(prof.creator_name ?? "").trim(); // jamais le corps de la requête
  else if (prof.role === "agency") nom = String(body.creator ?? "").trim().slice(0, 80);
  else return json({ error: "forbidden" }, 403);
  if (!nom) {
    const { du, au, visible } = semaine(now);
    return json({ du, au, visible, items: [], total: 0 } satisfies Carte);
  }

  const data = await charger(sb, now);
  const carte = carteVendredi({ ...data, createur: nom, now });
  return json(carte);
});

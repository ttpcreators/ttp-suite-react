// ============================================================================
// team-notify/index.ts : notifications « qui fait quoi » de l'équipe agence.
// ----------------------------------------------------------------------------
// Appelée par l'app juste après une action d'un compte agence (ajout, « Fait »,
// suppression, avancée). Elle lit les lignes que la BASE a notées pour CE compte
// (table agency_activity, remplie par un déclencheur) et pas encore envoyées, puis
// envoie une notification push aux AUTRES comptes agence (jamais à l'auteur).
// Rien n'est repris du corps de la requête : impossible d'inventer une action.
//
// Sécurité : JWT requis (verify_jwt) + rôle agence vérifié dans profiles.
// Préférence : notifPrefs.pushTeamActivity (blob agence), activée par défaut.
// Secrets : VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mêmes que daily-digest).
// ============================================================================

import { getServiceClient, corsHeaders } from "../_shared/google.ts";
import { lienActivite } from "../_shared/activityLien.ts";
import { activityText, type ActivityRow } from "../_shared/activityText.ts";
import { deepLinkUrl, loadNotifPrefs, makePayload, pushReady, sendTo } from "../_shared/push.ts";

type Sb = ReturnType<typeof getServiceClient>;
type Row = ActivityRow & { id: string; actor_name: string | null; creator: string | null };

/** Préférence de l'agence (blob notifPrefs) : activée sauf si coupée. */
async function prefOn(sb: Sb, key: string): Promise<boolean> {
  return (await loadNotifPrefs(sb))[key] !== false;
}

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get("Origin"));
  const res = (b: unknown, status = 200) =>
    new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return res({ error: "methode" }, 405);

  const sb = getServiceClient();
  const authz = req.headers.get("Authorization") ?? "";
  const bearer = authz.startsWith("Bearer ") ? authz.slice(7).trim() : "";
  const { data: u } = bearer ? await sb.auth.getUser(bearer) : { data: null };
  const uid = u?.user?.id;
  if (!uid) return res({ error: "non_autorise" }, 401);
  const { data: prof } = await sb.from("profiles").select("role").eq("user_id", uid).maybeSingle<{ role: string }>();
  if (prof?.role !== "agency") return res({ error: "non_autorise" }, 403);

  // Actions de l'appelant, notées par la base dans les 10 dernières minutes et pas encore envoyées.
  const since = new Date(Date.now() - 10 * 60_000).toISOString();
  const { data: rowsRaw, error } = await sb.from("agency_activity")
    .select("id, actor_name, verb, entity, label, detail, creator")
    .eq("actor_id", uid).is("pushed_at", null).gte("created_at", since)
    .order("created_at").limit(20);
  // « On t'a donné une tâche » (SQL 2026-12-20) : à la personne désignée seulement.
  const designes = await envoyerDesignations(sb, uid, since);
  if (error) return res({ ok: true, sent: designes.sent, skipped: "journal_absent" });
  const rows = (rowsRaw ?? []) as Row[];
  if (!rows.length) return res({ ok: true, sent: designes.sent });
  // Marquées AVANT l'envoi : deux appels rapprochés n'envoient jamais deux fois la même chose.
  await sb.from("agency_activity").update({ pushed_at: new Date().toISOString() }).in("id", rows.map((r) => r.id));
  if (!(await prefOn(sb, "pushTeamActivity"))) return res({ ok: true, sent: 0, skipped: "pref_off" });
  if (!pushReady()) return res({ ok: true, sent: 0, skipped: "vapid_absent" });

  const who = (rows[rows.length - 1].actor_name || "L'équipe").slice(0, 40);
  const texts = rows.map((r) => activityText(r));
  const payload = makePayload({
    kind: "team",
    title: rows.length === 1 ? `${who} ${texts[0].action}` : `${who} · ${rows.length} actions`,
    body: rows.length === 1 ? texts[0].what : texts.slice(-4).map((t) => `${t.action} : ${t.what}`).join(" · "),
    // L'objet dont parle l'action ; plusieurs actions : leur page, ou Activité.
    url: await lienActivite(sb, rows),
    tag: `ttp-team-${uid}`,
  });

  // Appareils des AUTRES comptes agence uniquement (jamais l'auteur).
  const { sent } = await sendTo(sb, { agency: true, exclude: uid }, payload);
  return res({ ok: true, actions: rows.length, sent: sent + designes.sent });
});

/** Notifications des tâches données par l'appelant (file todo_designations, remplie par la base). */
async function envoyerDesignations(sb: Sb, uid: string, since: string): Promise<{ sent: number }> {
  const { data, error } = await sb.from("todo_designations")
    .select("id, todo_id, assignee, actor_name, label")
    .eq("actor_id", uid).is("pushed_at", null).gte("created_at", since).order("created_at").limit(20);
  if (error || !data?.length) return { sent: 0 }; // SQL pas encore lancé, ou rien à envoyer
  const lignes = data as { id: string; todo_id: string; assignee: string; actor_name: string | null; label: string }[];
  await sb.from("todo_designations").update({ pushed_at: new Date().toISOString() }).in("id", lignes.map((l) => l.id));
  if (!(await prefOn(sb, "pushTeamActivity")) || !pushReady()) return { sent: 0 };
  let sent = 0;
  for (const l of lignes) {
    const payload = makePayload({
      kind: "team",
      title: `${(l.actor_name || "L'équipe").slice(0, 40)} t'a donné une tâche`,
      body: l.label,
      url: deepLinkUrl({ open: "view", view: "todo", item: l.todo_id }),
      tag: `ttp-tache-${l.todo_id}`,
    });
    sent += (await sendTo(sb, { userIds: [l.assignee] }, payload)).sent;
  }
  return { sent };
}

// ============================================================================
// report-error/index.ts
// ----------------------------------------------------------------------------
// Reçoit un crash de rendu depuis l'ErrorBoundary du front, le JOURNALISE dans
// public.error_log, et envoie UNE notif push à l'agence (« ⚠️ bug survenu »).
//
// AUTH : verify_jwt=false — le crash peut survenir même déconnecté (écran login).
// Anti-spam : on ne pousse QUE la première occurrence d'un même message sur 30 min
// (mais on journalise toujours). Respecte la préférence notifPrefs.pushErrors.
// ============================================================================

import { getServiceClient, corsHeaders } from "../_shared/google.ts";
import { loadNotifPrefs, makePayload, pushReady, sendTo } from "../_shared/push.ts";
import { signalementPrevu } from "../_shared/absencesPrevues.ts";
import { couper } from "../_shared/texteSur.ts";

/** notifPrefs depuis le blob agence (tout activé par défaut). */
async function pushErrorsEnabled(sb: ReturnType<typeof getServiceClient>): Promise<boolean> {
  return (await loadNotifPrefs(sb)).pushErrors !== false;
}

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get("Origin"));
  const jsonRes = (b: unknown, status = 200) =>
    new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return jsonRes({ error: "method" }, 405);

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return jsonRes({ error: "bad_request" }, 400);
  }
  // Coupés sans séparer un emoji, sans caractère nul (_shared/texteSur.ts) : sinon la base
  // refuse la ligne, et le bug disparaît sans trace (ni Diagnostic, ni cloche).
  const message = couper(String(body.message ?? ""), 500).trim();
  if (!message) return jsonRes({ error: "empty" }, 400);
  // Un SQL qui attend encore l'accord de Marc : une app iPhone déjà installée le signale toujours, ce n'est pas un bug.
  if (signalementPrevu(message)) return jsonRes({ ok: true, logged: false, prevu: true });
  const page = couper(String(body.page ?? ""), 80);
  const stack = couper(String(body.stack ?? ""), 4000);
  const componentStack = couper(String(body.componentStack ?? ""), 4000);
  const url = couper(String(body.url ?? ""), 300);
  const userAgent = couper(String(body.userAgent ?? ""), 300);
  // Rôle pris dans une liste fermée : l'alerte Telegram (déclencheur alerte_bug, SQL
  // 2026-12-01) le cite, et l'appelant n'est pas authentifié.
  const role = body.role === "agency" || body.role === "creator" ? body.role : "";

  const sb = getServiceClient();

  // Garde-fou anti-flood : endpoint NON authentifié (verify_jwt=false) → un script
  // pourrait gonfler error_log sans limite. Au-delà de 60 insertions/minute (très
  // au-dessus du trafic d'erreurs réel), on cesse d'insérer. (audit 2026-07-13)
  const oneMinAgo = new Date(Date.now() - 60_000).toISOString();
  const { count: recentCount } = await sb.from("error_log")
    .select("id", { count: "exact", head: true }).gte("created_at", oneMinAgo);
  // Plafond par jour en plus (60/min tenait encore 86 000 lignes par jour) : au-delà, on
  // n'enregistre plus et on ne notifie plus jusqu'au lendemain.
  const oneDayAgo = new Date(Date.now() - 86400_000).toISOString();
  const { count: dayCount } = await sb.from("error_log")
    .select("id", { count: "exact", head: true }).gte("created_at", oneDayAgo);
  const flooding = (recentCount ?? 0) > 60 || (dayCount ?? 0) > 2000;

  // 1) Journalise (service role → bypass RLS), sauf en cas de flood manifeste.
  if (!flooding) {
    await sb.from("error_log").insert({
      message, page, stack, component_stack: componentStack, url, user_agent: userAgent, role,
    }).then(({ error }) => {
      if (error) console.warn("report-error journal refusé", error.message);
    }, () => {});
  }

  // 2) Push agence — seulement la 1re occurrence de ce message sur 30 min, ET au plus une
  //    notification toutes les 10 min tous messages confondus (des messages tous différents
  //    envoyés par un script ne doivent pas faire sonner les téléphones en boucle).
  const since = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const { count } = await sb.from("error_log")
    .select("id", { count: "exact", head: true })
    .eq("message", message).gte("created_at", since);
  const occurrences = count ?? 1;
  const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { count: anyRecent } = await sb.from("error_log")
    .select("id", { count: "exact", head: true }).gte("created_at", tenMinAgo);
  // Conservation : le journal ne garde que 90 jours (nettoyage de temps en temps).
  if (Math.random() < 0.05) {
    await sb.from("error_log").delete().lt("created_at", new Date(Date.now() - 90 * 86400_000).toISOString()).then(() => {}, () => {});
  }

  let pushed = 0;
  if (!flooding && occurrences <= 1 && (anyRecent ?? 1) <= 1 && pushReady() && (await pushErrorsEnabled(sb))) {
    // SÉCURITÉ (audit 2026-07-13) : endpoint non authentifié → NE PAS mettre de texte
    // contrôlé par l'appelant (message/page) dans la notif, sinon vecteur de phishing
    // vers les téléphones agence. Corps générique ; le détail reste dans error_log.
    // Tag FIXE → les pushs se remplacent au lieu de s'empiler (anti-spam).
    const payload = makePayload({
      kind: "error",
      title: "Erreur dans l'app",
      body: "Détail dans Diagnostique.",
      url: "/?open=view&view=diagnostique",
      tag: "ttp-error",
    });
    pushed = (await sendTo(sb, { agency: true }, payload)).sent;
  }

  return jsonRes({ ok: true, logged: true, occurrences, pushed });
});

// ============================================================================
// ttp-mcp/captures.ts : les captures de stats des créateurs, lues par Alfred, remplissent leur
// media kit (demande de Marc, 27 décembre 2026). Fondateurs seulement.
//   • `captures_stats` LIT : les captures déposées dans l'app et pas encore lues, à qui en demander,
//     et les cases du kit d'un créateur avant de le remplir ;
//   • `remplir_mediakit` ÉCRIT tout le kit chiffré en un appel. La page est publique : un agent le
//     fait valider (_shared/verrouAgent.ts), sauf l'aperçu, qui n'écrit rien.
// Règles pures : _shared/capturesStats.ts.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import type { AdminTool } from "./admin.ts";
import { readAppState } from "../_shared/appState.ts";
import { isMain, markStatsMonth, parisMonth, recordAutoMeasure, type AutoPlatform } from "../_shared/autoStats.ts";
import {
  ACTION_KIT, ACTIONS_LUES, CAPTURE_MAX_JOURS, CASES, CHIFFRES_LUS, RESEAUX, capturesALire, cleCreateur, detailKit, publicDeCapture, remplirKit, type DocStats, type Reseau, type Trace,
} from "../_shared/capturesStats.ts";
import { titleCase } from "../_shared/controle.ts";
import { ligneFicheCreateur } from "../_shared/lienApp.ts";
import { chiffresReels, type Mesure } from "../_shared/mediakitControle.ts";
import { nomDuRoster } from "../_shared/nomRoster.ts";
import { str } from "../_shared/texteSur.ts";

type Json = Record<string, unknown>;
const ok = (text: string) => ({ text });
const fail = (text: string) => ({ text, isError: true });
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const jourParis = () => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(new Date());
const jourFr = (iso: string) => iso.slice(0, 10).split("-").reverse().slice(0, 2).join("/");
const RESEAUX_SUIVIS: AutoPlatform[] = ["instagram", "tiktok", "youtube"];

async function lireRoster(sb: SupabaseClient): Promise<Json[] | null> {
  const { data, error } = await sb.from("creators").select("id, name, status, platform, stats_month, mediakit, ig, tt, yt").order("sort_order");
  return error ? null : ((data as Json[] | null) ?? []);
}
const actif = (f: Json) => String(f.status ?? "").trim().toLowerCase() !== "inactif";

/** Les cases chiffrées du kit, telles qu'elles sont. */
function kitActuel(mk: unknown): string[] {
  const kit = obj(mk);
  const blocs = Array.isArray(kit.platforms) ? (kit.platforms as unknown[]).map(obj) : [];
  const out = blocs.flatMap((b) => {
    const r = String(b.key ?? "").toLowerCase() as Reseau;
    if (!Object.hasOwn(CASES, r)) return [];
    const cases = [...Object.values(CASES[r]), ["er", "engagement"], ["ageBracket", "tranche d'âge principale"]];
    return [`- ${RESEAUX[r]} : ${cases.map(([c, label]) => `${label} ${String(b[c] ?? "").trim() || "vide"}`).join(" ; ")}`];
  });
  const a = obj(kit.audience), g = obj(a.gender);
  const liste = (v: unknown) => (Array.isArray(v) ? v.map(obj).filter((x) => x.pct).map((x) => `${String(x.label ?? x.name ?? "").trim()} ${x.pct} %`).join(", ") : "") || "vide";
  return [...(out.length ? out : ["- Aucun réseau dans le kit"]), `- Audience : femmes ${g.femmes || "vide"}, hommes ${g.hommes || "vide"} ; âges ${liste(a.age)} ; pays ${liste(a.pays)} ; villes ${liste(a.villes)}`];
}

const capturesStats: AdminTool = {
  name: "captures_stats",
  title: "Captures de stats à lire et à demander",
  description:
    "Les captures de statistiques que les créateurs envoient depuis leur espace (30 derniers jours) : celles qui attendent d'être lues, avec la commande qui les ouvre, puis à qui en demander ce mois ci. Avec un nom : ses captures et toutes les cases chiffrées de son media kit, vides ou remplies. Une capture lue : remplir_mediakit. Les captures d'un post de collab n'y sont pas (noter_stats_bilan).",
  inputSchema: { type: "object", properties: { createur: { type: "string", description: "Facultatif : un seul créateur" } }, additionalProperties: false },
  founder: true,
  run: async (sb, _c, a) => {
    const depuis = new Date(Date.now() - CAPTURE_MAX_JOURS * 86_400_000).toISOString();
    const [roster, docs, journal] = await Promise.all([
      lireRoster(sb),
      sb.from("documents").select("id, creator, name, path, created_at, collab_id").eq("type", "stats").gte("created_at", depuis).limit(1000),
      sb.schema("agent").from("journal").select("action, detail, cree_le").in("action", ACTIONS_LUES).gte("cree_le", depuis).limit(1000),
    ]);
    if (!roster || docs.error || journal.error) return fail("Lecture impossible : réessaie dans un instant.");
    const attente = capturesALire((docs.data as DocStats[] | null) ?? [], (journal.data as Trace[] | null) ?? [], Date.now());
    const fichiers = (f: Json) => (attente.get(cleCreateur(f.name)) ?? []).map((d) => `  - déposée le ${jourFr(String(d.created_at))} : node telegram.mjs capture ${d.id}`);

    if (str(a.createur, 80)) {
      const r = nomDuRoster(str(a.createur, 80), roster.map((f) => String(f.name ?? "")));
      if (!r || "erreur" in r) return fail(r && "erreur" in r ? r.erreur : "Créateur manquant.");
      const f = roster.find((x) => x.name === r.nom)!;
      const lire = fichiers(f);
      return ok([
        `# ${titleCase(r.nom)} · réseau principal : ${String(f.platform ?? "").trim() || "non précisé"} · stats du mois : ${f.stats_month === parisMonth() ? "à jour" : "à faire"}`,
        lire.length ? "## Captures à lire" : "Aucune capture en attente dans l'app (regarde aussi WhatsApp).", ...lire,
        "## Son media kit aujourd'hui", ...kitActuel(f.mediakit), ligneFicheCreateur(f.id),
      ].filter(Boolean).join("\n"));
    }
    const mois = parisMonth();
    const actifs = roster.filter(actif);
    const aLire = actifs.filter((f) => attente.has(cleCreateur(f.name)));
    const aDemander = actifs.filter((f) => !attente.has(cleCreateur(f.name)) && f.stats_month !== mois);
    return ok([
      aLire.length ? `# Captures à lire · ${aLire.length}` : "# Aucune capture à lire dans l'app",
      ...aLire.flatMap((f) => [`- ${titleCase(String(f.name))}`, ...fichiers(f)]),
      aDemander.length ? `# Pas de stats ce mois ci · ${aDemander.length}` : "# Tout le monde a ses stats du mois",
      ...aDemander.map((f) => `- ${titleCase(String(f.name))}${f.stats_month ? ` (dernières : ${f.stats_month})` : " (jamais reçues)"}`),
    ].join("\n"));
  },
};

const NOMBRE = { type: "string", description: "Tel que lu : 12 345, 12,3k, 1,2M" };
const PARTS = { type: "array", maxItems: 12, items: { type: "object", properties: { nom: { type: "string" }, pct: { type: "string" } }, required: ["nom", "pct"], additionalProperties: false } };

const remplirMediakit: AdminTool = {
  name: "remplir_mediakit",
  title: "Remplir le media kit d'après ses captures",
  description:
    "Remplit les cases chiffrées du media kit d'un créateur avec ce qui est LU sur ses captures de statistiques : abonnés, vues, comptes touchés, vues moyennes, stories, engagement (calculé ici : interactions ÷ vues, la formule de l'app) et audience (femmes, hommes, âges, pays, villes). Un seul appel pour tous ses réseaux. Une case absente de la capture ne se donne pas : elle ne bouge pas. Tout est refusé si un chiffre est douteux (autre compte, mauvaise période, total faux). `apercu: true` montre avant et après sans rien écrire : toujours d'abord. La page est publique : un agent fait valider le même appel sans `apercu`. Bio, tarifs, marques et photos ne bougent pas.",
  inputSchema: {
    type: "object",
    properties: {
      createur: { type: "string", description: "Nom du créateur, tel qu'au roster" },
      date: { type: "string", description: "Jour de la capture, AAAA-MM-JJ" },
      source: { type: "string", description: "D'où elle vient : « app, déposée le 27/12 », « WhatsApp du 27/12 », « envoyée par Marc »" },
      reseaux: {
        type: "array", maxItems: 5,
        items: {
          type: "object",
          properties: {
            plateforme: { type: "string", enum: Object.keys(RESEAUX) },
            periode_jours: { type: "number", description: "Période écrite sur la capture (30, ou 28 sur TikTok). Obligatoire avec un chiffre en _30j" },
            ...Object.fromEntries(CHIFFRES_LUS.map((c) => [c, NOMBRE])),
          },
          required: ["plateforme"], additionalProperties: false,
        },
      },
      audience: {
        type: "object", description: "L'audience du réseau PRINCIPAL (le kit n'en montre qu'une)",
        properties: { plateforme: { type: "string", enum: Object.keys(RESEAUX) }, femmes: { type: "string" }, hommes: { type: "string" }, ages: PARTS, pays: PARTS, villes: PARTS },
        required: ["plateforme"], additionalProperties: false,
      },
      apercu: { type: "boolean", description: "true : montre avant et après, n'écrit rien" },
      confirme: { type: "boolean", description: "true seulement si Marc a confirmé un écart que l'outil refuse" },
    },
    required: ["createur", "date", "source"],
    additionalProperties: false,
  },
  write: true,
  founder: true,
  run: async (sb, _c, a) => {
    const source = str(a.source, 200);
    if (!source) return fail("Dis d'où vient la capture (source).");
    const [roster, st] = await Promise.all([lireRoster(sb), readAppState(sb) as Promise<Json>]);
    if (!roster) return fail("Lecture du roster impossible : réessaie dans un instant.");
    const r = nomDuRoster(str(a.createur, 80), roster.map((f) => String(f.name ?? "")));
    if (!r || "erreur" in r) return fail(r && "erreur" in r ? r.erreur : "Créateur manquant.");
    const f = roster.find((x) => x.name === r.nom)!;
    const nom = titleCase(r.nom);
    const date = str(a.date, 10);
    const reels = chiffresReels({ name: r.nom, mediakit: f.mediakit, ig: f.ig, tt: f.tt, yt: f.yt }, Array.isArray(st.engagementHistory) ? (st.engagementHistory as Mesure[]) : []);
    const principal = String(f.platform ?? "").trim();
    // Même règle que src/lib/platform.ts : sans réseau principal défini, chacun l'est.
    const estPrincipal = (x: Reseau) => ((RESEAUX_SUIVIS as string[]).includes(x) ? isMain(principal, x as AutoPlatform) : !principal || (x === "snapchat" ? /snap/i : /twitter|(^|\s)x($|\s)/i).test(principal));
    const k = remplirKit(f.mediakit, {
      date, aujourdhui: jourParis(), reseaux: a.reseaux, audience: a.audience, confirme: a.confirme === true, estPrincipal,
      abonnesReels: Object.fromEntries(Object.entries(reels).map(([x, v]) => [x, v.abonnes?.valeur])),
    });
    if ("erreurs" in k) return fail([`Media kit de ${nom} : rien de rangé.`, ...k.erreurs.map((e) => `✗ ${e}`)].join("\n"));
    const liste = k.changements.map((c) => `• ${c}`);
    if (a.apercu === true) return ok([`Aperçu du media kit de ${nom}, rien n'est écrit :`, ...(liste.length ? liste : ["• rien ne change"]), "Relis chaque chiffre sur la capture, puis le même appel sans apercu (un agent : proposer_action, avec cette liste en contenu)."].join("\n"));

    if (liste.length) {
      const { data, error } = await sb.from("creators").update({ mediakit: k.mediakit }).eq("id", f.id).select("id");
      if (error || !(data as Json[] | null)?.length) return fail(`Media kit de ${nom} non mis à jour : ${error?.message ?? "fiche introuvable"}`);
    }
    // Le même public sert aux pages de vente, avec sa date. Table pas encore créée : le kit est rempli quand même.
    const pub = publicDeCapture(a.audience);
    const range = pub ? await sb.from("releves_createurs").insert({ creator_id: f.id, reseau: "instagram", chiffre: "public", detail: pub, releve_le: date, capture: String(source ?? "").slice(0, 300) || null, saisi_par: "Claude" }) : null;
    // Le kit et le contrôle des mails comparent à la dernière mesure : celle de la capture en est une.
    for (const m of k.mesures) {
      if (!(RESEAUX_SUIVIS as string[]).includes(m.reseau)) continue;
      await recordAutoMeasure(sb, { id: String(f.id), name: r.nom, platform: principal || null }, { platform: m.reseau as AutoPlatform, er: m.er, followers: m.abonnes, detail: `Capture du ${jourFr(date)} : interactions ÷ vues (30 j) × 100`, encore: true });
    }
    // Le mois n'est coché que si le réseau principal est lu, avec ses chiffres des 30 jours.
    const complet = k.reseaux.some((x) => estPrincipal(x)) && (Array.isArray(a.reseaux) ? a.reseaux : []).some((x) => estPrincipal(String(obj(x).plateforme ?? "") as Reseau) && String(obj(x).vues_30j ?? obj(x).comptes_touches_30j ?? "").trim());
    if (complet && date.slice(0, 7) === parisMonth()) await markStatsMonth(sb, String(f.id));
    const { error: ej } = await sb.schema("agent").from("journal").insert({ action: ACTION_KIT, detail: detailKit(nom, k.reseaux.map((x) => RESEAUX[x]).join(", "), jourFr(date), source) });
    return ok([
      liste.length ? `✓ Media kit de ${nom} rempli :` : `Media kit de ${nom} : déjà à jour, rien ne change.`, ...liste,
      liste.length ? "La page publique est à jour tout de suite, le PDF dans l'heure." : "",
      range && !range.error ? "Son public est aussi rangé pour ses pages de vente, pour 90 jours." : "",
      ej ? "⚠ Trace au journal non écrite : ses captures resteront « à lire »." : "",
      complet ? "" : "Stats du mois pas cochées : il manque les vues sur 30 jours de son réseau principal.",
      ligneFicheCreateur(f.id),
    ].filter(Boolean).join("\n"));
  },
};

export const CAPTURES_TOOLS: AdminTool[] = [capturesStats, remplirMediakit];

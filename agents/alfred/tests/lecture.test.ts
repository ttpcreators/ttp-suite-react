import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Alfred lit tout ce que l'app sait (lot 6 de docs/DONNEES-ET-ALFRED.md, point 19) : chaque table
// lue par l'app et chaque clé du blob agence a au moins un outil de LECTURE du connecteur ouvert à
// Alfred (liste `lire` de alfred.sh, outil sans `write: true`), ou une raison écrite de ne pas en
// avoir dans docs/LECTURE-ALFRED.md. Ce test tourne dans le contrôle « build » des PR.
// Une nouvelle table ou une nouvelle clé du blob : l'ajouter aux listes ci-dessous, puis lui donner
// un outil de lecture (un champ d'un outil existant suffit) ou une ligne dans docs/LECTURE-ALFRED.md.
const ici = fileURLToPath(new URL("..", import.meta.url));
const racine = join(ici, "..", "..");
const fonctions = join(racine, "supabase", "functions");
const lire = (...p: string[]) => readFileSync(join(...p), "utf8");
const tsDe = (dossier: string) =>
  readdirSync(dossier).filter((n) => n.endsWith(".ts") && !n.endsWith(".test.ts")).map((n) => lire(dossier, n));

/** Tables publiques lues par l'app (SETUP.sql croisé avec les lectures de src/, relevé du 6 déc. 2026). */
const TABLES_APP = [
  "activity_events", "agency_activity", "agency_mediakit", "athlete_pool", "briefs", "collab_mails", "collab_posts", "collab_steps",
  "collabs", "contacts", "creator_base_meta", "creator_lists", "creator_mail_notes", "creator_mail_settings", "creator_mail_status_log",
  "creator_mail_threads", "creator_pool", "creator_roadmap", "creators", "documents", "email_activity", "error_log", "events", "gifting",
  "ideas", "ig_connexions", "ig_messages", "ig_planned", "ig_profile_history", "ig_profiles", "ig_quota", "ig_radar", "ig_rivals",
  "ig_sync_state", "ig_threads", "invoices", "mail_reply_drafts", "mcp_grants", "mcp_log", "messages", "module_rows", "nav_seen", "profiles",
  "prospects", "push_subscriptions", "today_marks", "todo_routines", "todos", "tt_brand_status", "tt_commercial", "yt_quota", "yt_radar",
];

/** Clés du blob agence (ligne `__app_state__` de module_rows) lues ou écrites par l'app (relevé du 6 déc. 2026). */
const CLES_BLOB = [
  "accessAccounts", "agencyPhoto", "agencySignature", "athleteTracking", "backupStatus", "brandContractHistory", "brandSites",
  "checklists", "collabApporteur", "collabAutoTasks", "collabCashMode", "collabConformite", "collabDealOrigin", "commentaires", "comptaSettings",
  "conformiteIncidents", "contractConfigs", "contractDeadlines", "contractDrafts", "contractHistory", "contractRefs", "controleIgnores", "creatorCommission",
  "creatorExclusive", "creatorJournal", "creatorMonthly", "creatorPayouts", "creatorProfiles", "credVault", "customTemplates", "debriefData",
  "diagnosticHistory", "dmLabels", "dmThreadLabels", "engagementHistory", "exclusivites", "favoritesOrder", "feHistory", "folderFrameColors",
  "folderTabTones", "gianniCommission", "hiddenPages", "invoiceBankAccounts", "invoiceDetails", "invoiceIssuer", "invoiceReminders", "itemNotes",
  "mailIgnoredSenders", "mailModelFavorites", "mailSettings", "mailSignatures", "mailTemplates", "mediakitMailTemplates", "notes",
  "notifDismissed", "notifPrefs", "notifTexts", "objByMonth", "pinnedPages", "poolTracking", "pricingRates", "prospectIssue", "prospectMailTemplates",
  "prospectPerte", "prospectRelais", "prospectSettings", "prospectSuivi", "quotes", "rdvListes", "rdvMarc", "representationConfigs", "sourcingRejects", "statsSnapshots",
  "trashBin", "ugcRoster", "usageRights", "widgetKey",
];

/** Raisons permises pour une table ou une clé sans outil de lecture. */
const CATEGORIES = ["argent", "secret", "technique", "interface", "lot 5", "à décider"];

// ── Les outils de lecture ouverts à Alfred ───────────────────────────────────
const alfred = lire(ici, "alfred.sh");
const listeLire = new Set((alfred.match(/^lire="([^"]*)"$/m)?.[1] ?? "").split(/\s+/).filter(Boolean));
const sourcesMcp = tsDe(join(fonctions, "ttp-mcp"));
type Bloc = { nom: string; texte: string; ecrit: boolean };
const blocs: Bloc[] = sourcesMcp.flatMap((texte) => {
  const lignes = [...texte.matchAll(/^ {2}name: "([a-z][a-z0-9_]*)",$/gm)];
  return lignes.map((m, i) => {
    const bloc = texte.slice(m.index, i + 1 < lignes.length ? lignes[i + 1].index : texte.length);
    const run = bloc.search(/^ {2}run:/m);
    return { nom: m[1], texte: bloc, ecrit: /^ {2}write: true,$/m.test(run >= 0 ? bloc.slice(0, run) : bloc) };
  });
});
const lecture = blocs.filter((b) => !b.ecrit && listeLire.has(b.nom));

// Une clé lue sous un autre nom (`IGNORES_KEY` pour « controleIgnores ») : les constantes du connecteur et de _shared.
const constantes = new Map<string, string[]>();
for (const t of [...sourcesMcp, ...tsDe(join(fonctions, "_shared"))]) {
  for (const m of t.matchAll(/\bconst ([A-Z][A-Z0-9_]*) = "([A-Za-z_]+)"/g)) constantes.set(m[2], [...(constantes.get(m[2]) ?? []), m[1]]);
}

// lire_donnees ouvre toutes les tables de TABLES (_shared/mcpAdmin.ts).
const mcpAdmin = lire(fonctions, "_shared", "mcpAdmin.ts");
const blocTables = mcpAdmin.slice(mcpAdmin.indexOf("export const TABLES"), mcpAdmin.indexOf("\n};", mcpAdmin.indexOf("export const TABLES")));
const tablesLireDonnees = lecture.some((b) => b.nom === "lire_donnees") ? [...blocTables.matchAll(/^ {2}([a-z_]+): \{/gm)].map((m) => m[1]) : [];

function outilsTable(t: string): string[] {
  const viaAdmin = tablesLireDonnees.includes(t) ? ["lire_donnees"] : [];
  return [...viaAdmin, ...lecture.filter((b) => b.texte.includes(`from("${t}")`)).map((b) => b.nom)];
}
// Une clé lue par une fonction d'aide du connecteur (`engHistory(st)` lit `engagementHistory`) : le nom
// de la fonction compte aussi, sur un niveau. Fonction d'aide = déclaration en début de ligne hors des outils.
// Les fonctions d'aide de supabase/functions/_shared comptent aussi (ex. lectureAlfred.ts, appelé par `collabs`).
const aides: { nom: string; texte: string }[] = [...sourcesMcp, ...tsDe(join(fonctions, "_shared"))].flatMap((texte) => {
  const debuts = [...texte.matchAll(/^(?:export )?(?:async )?(?:const|function) ([A-Za-z_][A-Za-z0-9_]*)\b/gm)];
  return debuts.map((m, i) => ({ nom: m[1], texte: texte.slice(m.index, i + 1 < debuts.length ? debuts[i + 1].index : texte.length) }))
    .filter((a) => !/^ {2}name: "/m.test(a.texte));
});
const mot = (n: string) => new RegExp(`\\b${n}\\b`);
// Le nom d'une clé compte seulement comme accès (`st.notes`, `st["notes"]`, `"notes"`), pas comme mot
// d'une phrase (« ses notes » dans une description) ; constantes et fonctions d'aide : le mot seul.
const cle = (n: string) => new RegExp(`(?:\\.|["'\`])${n}\\b`);
function outilsCle(k: string): string[] {
  const directs = [cle(k), ...(constantes.get(k) ?? []).map(mot)];
  const viaAides = aides.filter((a) => directs.some((re) => re.test(a.texte))).map((a) => a.nom);
  const noms = [...directs, ...viaAides.map(mot)];
  return lecture.filter((b) => noms.some((re) => re.test(b.texte))).map((b) => b.nom);
}

// ── Les exceptions écrites ───────────────────────────────────────────────────
type Exception = { nom: string; genre: string; categorie: string; raison: string };
const doc = lire(racine, "docs", "LECTURE-ALFRED.md");
const exceptions: Exception[] = [...doc.matchAll(/^\| `([A-Za-z_]+)` \| ([^|]+) \| ([^|]+) \| ([^|]*) \|$/gm)].map((m) => ({
  nom: m[1], genre: m[2].trim(), categorie: m[3].trim(), raison: m[4].trim(),
}));
const exceptionDe = (nom: string, genre: string) => exceptions.find((e) => e.nom === nom && e.genre === genre);

const QUOI_FAIRE =
  "Donne-lui un outil de lecture ouvert à Alfred (un champ dans un outil existant de supabase/functions/ttp-mcp, rangé dans `lire` de agents/alfred/alfred.sh), " +
  "ou écris pourquoi il n'en a pas dans docs/LECTURE-ALFRED.md (argent réservé, secret, technique, interface, à décider).";

describe("Alfred lit tout ce que l'app sait", () => {
  it("les listes du test suivent le dépôt", () => {
    expect(lecture.length, "Aucun outil de lecture trouvé : alfred.sh ou ttp-mcp ont bougé ?").toBeGreaterThan(50);
    const setup = lire(racine, "supabase", "SETUP.sql");
    const absentes = TABLES_APP.filter((t) => !setup.includes(`create table if not exists public.${t} (`));
    expect(absentes, "Table de la liste TABLES_APP absente de supabase/SETUP.sql : renommée ou supprimée ? Mets la liste à jour.").toEqual([]);
    expect(exceptions.length, "docs/LECTURE-ALFRED.md illisible : garde le tableau « | `nom` | table ou clé | catégorie | raison | ».").toBeGreaterThan(5);
  });

  it("chaque table lue par l'app a un outil de lecture, ou une raison écrite", () => {
    const trous = TABLES_APP.filter((t) => !outilsTable(t).length && !exceptionDe(t, "table"));
    expect(trous, `Table sans outil de lecture pour Alfred. ${QUOI_FAIRE}`).toEqual([]);
  });

  it("chaque clé du blob agence a un outil de lecture, ou une raison écrite", () => {
    const trous = CLES_BLOB.filter((k) => !outilsCle(k).length && !exceptionDe(k, "clé"));
    expect(trous, `Clé du blob agence sans outil de lecture pour Alfred. ${QUOI_FAIRE}`).toEqual([]);
  });

  it("chaque exception a une catégorie, une raison et vise un nom connu", () => {
    const mal = exceptions.filter((e) => !CATEGORIES.includes(e.categorie) || e.raison.length < 10 || !["table", "clé"].includes(e.genre)).map((e) => e.nom);
    expect(mal, `Ligne de docs/LECTURE-ALFRED.md sans catégorie connue (${CATEGORIES.join(", ")}), sans genre (table ou clé) ou sans vraie raison.`).toEqual([]);
    const inconnus = exceptions.filter((e) => !(e.genre === "table" ? TABLES_APP : CLES_BLOB).includes(e.nom)).map((e) => e.nom);
    expect(inconnus, "docs/LECTURE-ALFRED.md cite une table ou une clé absente des listes du test : retire la ligne, ou ajoute le nom à la liste.").toEqual([]);
    const doubles = exceptions.filter((e, i) => exceptions.findIndex((x) => x.nom === e.nom && x.genre === e.genre) !== i).map((e) => e.nom);
    expect(doubles, "Ligne en double dans docs/LECTURE-ALFRED.md.").toEqual([]);
  });

  it("une exception devenue inutile se retire (sauf celles du lot 5, retirées à sa fusion)", () => {
    const lues = exceptions
      .filter((e) => e.categorie !== "lot 5")
      .filter((e) => (e.genre === "table" ? outilsTable(e.nom) : outilsCle(e.nom)).length)
      .map((e) => `${e.nom} (lu par ${(e.genre === "table" ? outilsTable(e.nom) : outilsCle(e.nom)).join(", ")})`);
    expect(lues, "Cette table ou cette clé a maintenant un outil de lecture : retire sa ligne de docs/LECTURE-ALFRED.md.").toEqual([]);
  });
});

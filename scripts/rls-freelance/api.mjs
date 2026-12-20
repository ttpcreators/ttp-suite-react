// Test par l'API (HTTP), comme un freelance malin qui ouvrirait la console de son
// navigateur : connexion avec son mot de passe, puis lecture directe de chaque table
// exposée, des fonctions et du stockage. Base LOCALE seulement.
//
// Variables (données par lancer.sh depuis `supabase status -o env`) :
//   API_URL, ANON_KEY, SERVICE_ROLE_KEY
const { API_URL, ANON_KEY, SERVICE_ROLE_KEY } = process.env;
if (!API_URL || !ANON_KEY || !SERVICE_ROLE_KEY) {
  console.error("API_URL, ANON_KEY et SERVICE_ROLE_KEY sont nécessaires (base locale).");
  process.exit(2);
}
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API_URL)) {
  console.error("Refus : ce test ne tourne que sur une base locale.");
  process.exit(2);
}

const resultats = [];
const note = (ok, test) => resultats.push({ ok, test });

async function appel(chemin, { jeton = ANON_KEY, methode = "GET", corps, entetes = {} } = {}) {
  const r = await fetch(`${API_URL}${chemin}`, {
    method: methode,
    headers: { apikey: ANON_KEY, Authorization: `Bearer ${jeton}`, "Content-Type": "application/json", ...entetes },
    body: corps === undefined ? undefined : JSON.stringify(corps),
  });
  const texte = await r.text();
  let json = null;
  try { json = texte ? JSON.parse(texte) : null; } catch { /* texte brut */ }
  return { statut: r.status, json, texte };
}
const admin = (chemin, o = {}) => appel(chemin, { ...o, jeton: SERVICE_ROLE_KEY, entetes: { apikey: SERVICE_ROLE_KEY, Prefer: "return=representation", ...(o.entetes ?? {}) } });

const MOT_DE_PASSE = "ZzzFreelanceApi-2026!";
const EMAIL = `zzz-freelance-api-${Date.now()}@exemple.test`;

// ── Préparation (clé service, base locale) ───────────────────────────────────
const cree = await admin("/auth/v1/admin/users", { methode: "POST", corps: { email: EMAIL, password: MOT_DE_PASSE, email_confirm: true } });
const uid = cree.json?.id;
if (!uid) { console.error("Création du compte de test impossible", cree.texte); process.exit(1); }
await admin(`/rest/v1/profiles?user_id=eq.${uid}`, { methode: "PATCH", corps: { role: "freelance", creator_name: null, display_name: "ZZZ Freelance API" } });
await admin("/rest/v1/creators", { methode: "POST", corps: [{ name: "ZZZ-Api-Suivi", ca: "55555", commission: "20", phone: "0600000009" }, { name: "ZZZ-Api-Hors", ca: "44444" }] });
await admin("/rest/v1/collabs", { methode: "POST", corps: [
  { brand: "ZZZ Api Marque", creator: "ZZZ-Api-Suivi", title: "Suivie", cachet: "55555" },
  { brand: "ZZZ Api Autre", creator: "ZZZ-Api-Hors", title: "Cachée", cachet: "44444" },
] });
await admin("/rest/v1/messages", { methode: "POST", corps: { thread_key: "annonce-api", body: "Annonce", creator: null } });
await admin("/rest/v1/freelance_createurs", { methode: "POST", corps: { user_id: uid, creator: "ZZZ-Api-Suivi" } });

try {
  // ── Connexion comme le freelance ─────────────────────────────────────────────
  const login = await appel("/auth/v1/token?grant_type=password", { methode: "POST", corps: { email: EMAIL, password: MOT_DE_PASSE } });
  const jeton = login.json?.access_token;
  note(!!jeton, "connexion du freelance avec son mot de passe");

  // ── Chaque table et vue exposée par l'API : aucune ligne ─────────────────────
  const spec = await appel("/rest/v1/", { jeton: SERVICE_ROLE_KEY, entetes: { apikey: SERVICE_ROLE_KEY } });
  const chemins = Object.keys(spec.json?.paths ?? {}).filter((p) => p !== "/" && !p.startsWith("/rpc/"));
  const publiques = new Set(["/public_roster", "/public_mediakit", "/public_agency_mediakit", "/public_creator_lists"]);
  note(chemins.length > 50, `${chemins.length} tables et vues exposées testées`);
  for (const p of chemins) {
    const r = await appel(`/rest/v1${p}?select=*&limit=5`, { jeton });
    const lignes = Array.isArray(r.json) ? r.json.length : 0;
    if (p === "/profiles") {
      const autres = Array.isArray(r.json) ? r.json.filter((x) => x.user_id !== uid).length : 0;
      note(autres === 0 && lignes <= 1, `/profiles : sa ligne seulement (${lignes} ligne(s), ${autres} d'autres comptes)`);
    } else if (publiques.has(p)) {
      const visiteur = await appel(`/rest/v1${p}?select=*&limit=5`);
      note(lignes === (Array.isArray(visiteur.json) ? visiteur.json.length : 0), `${p} : pas plus qu'un visiteur`);
    } else {
      note(lignes === 0, `${p} : ${lignes} ligne(s) (statut ${r.statut})`);
    }
  }

  // ── Écritures directes refusées ──────────────────────────────────────────────
  for (const [table, corps] of [
    ["ideas", { text: "pirate", creator: "ZZZ-Api-Suivi" }],
    ["freelance_createurs", { user_id: uid, creator: "ZZZ-Api-Hors" }],
    ["messages", { thread_key: "x", body: "pirate", creator: "ZZZ-Api-Suivi" }],
  ]) {
    const r = await appel(`/rest/v1/${table}`, { jeton, methode: "POST", corps });
    note(r.statut >= 400, `écriture directe dans ${table} refusée (statut ${r.statut})`);
  }
  const promo = await appel(`/rest/v1/profiles?user_id=eq.${uid}`, { jeton, methode: "PATCH", corps: { role: "agency" }, entetes: { Prefer: "return=representation" } });
  note(!(Array.isArray(promo.json) && promo.json.length), "il ne peut pas se donner le rôle agence");

  // ── Ses fonctions : seulement ses créateurs, aucun montant ──────────────────
  const collabs = await appel("/rest/v1/rpc/fl_collabs", { jeton, methode: "POST", corps: {} });
  note(Array.isArray(collabs.json) && collabs.json.length === 1 && collabs.json[0].creator === "ZZZ-Api-Suivi", "fl_collabs : seulement sa collab");
  note(!/55555|44444|cachet|ZZZ-Api-Hors/.test(collabs.texte), "fl_collabs : ni cachet ni autre créateur");
  const createurs = await appel("/rest/v1/rpc/fl_mes_createurs", { jeton, methode: "POST", corps: {} });
  note(!/55555|commission|0600000009|ZZZ-Api-Hors/.test(createurs.texte), "fl_mes_createurs : ni CA, ni commission, ni téléphone");
  const autre = await appel("/rest/v1/rpc/fl_ajouter_idee", { jeton, methode: "POST", corps: { p_creator: "ZZZ-Api-Hors", p_text: "x" } });
  note(autre.statut >= 400, `idée pour un créateur non assigné refusée (statut ${autre.statut})`);
  const liste = await appel("/rest/v1/rpc/freelances_liste", { jeton, methode: "POST", corps: {} });
  note(liste.statut >= 400, `liste des freelances refusée (statut ${liste.statut})`);

  // ── Stockage : aucun fichier ─────────────────────────────────────────────────
  const buckets = await appel("/storage/v1/bucket", { jeton });
  note(!Array.isArray(buckets.json) || buckets.json.every((b) => b.public), "stockage : aucun dossier privé listé");
  for (const b of ["documents", "avatars", "ig-media", "ig-posts"]) {
    const r = await appel(`/storage/v1/object/list/${b}`, { jeton, methode: "POST", corps: { prefix: "", limit: 5 } });
    note(!Array.isArray(r.json) || r.json.length === 0, `stockage ${b} : rien de listé`);
  }

  // ── Fonctions serveur (Edge) qui ne regardent que le rôle : refus attendu ───
  // (non lancées en local ; vérifiées par lecture du code : elles exigent role = agency
  // ou creator, et le connecteur Claude exige role = agency.)
} finally {
  // ── Nettoyage ────────────────────────────────────────────────────────────────
  await admin(`/rest/v1/freelance_createurs?user_id=eq.${uid}`, { methode: "DELETE" });
  await admin(`/rest/v1/freelance_journal?user_id=eq.${uid}`, { methode: "DELETE" });
  await admin("/rest/v1/collabs?creator=in.(ZZZ-Api-Suivi,ZZZ-Api-Hors)", { methode: "DELETE" });
  await admin("/rest/v1/briefs?creator=in.(ZZZ-Api-Suivi,ZZZ-Api-Hors)", { methode: "DELETE" });
  await admin("/rest/v1/creators?name=in.(ZZZ-Api-Suivi,ZZZ-Api-Hors)", { methode: "DELETE" });
  await admin("/rest/v1/messages?thread_key=eq.annonce-api", { methode: "DELETE" });
  await admin(`/auth/v1/admin/users/${uid}`, { methode: "DELETE" });
}

for (const r of resultats.filter((x) => !x.ok)) console.log(`ÉCHEC ${r.test}`);
const echecs = resultats.filter((x) => !x.ok).length;
console.log(`${resultats.length} tests API, ${echecs} échec(s)`);
process.exit(echecs ? 1 : 0);

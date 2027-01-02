// Aucune liste ne doit s'arrêter en silence à 1 000 lignes.
//
// La base (PostgREST) ne rend jamais plus de 1 000 lignes par requête, même avec `.limit(5000)`, et ne
// prévient pas. Trouvé dans la nuit du 2 janvier 2027 : 12 tâches ouvertes invisibles dans l'app, 7 900
// créateurs absents de la Base créateurs, les deux tiers du carnet inconnus des radars. Ce test lit le
// code : une lecture d'une longue table doit être paginée, bornée à 1 000 au plus, ou porter sur
// quelques lignes choisies. Sinon :
//   - dans l'app : fetchAllRows (src/lib/fetchAllRows.ts) ;
//   - dans les fonctions : toutLire (supabase/functions/_shared/toutLire.ts) ;
//   - un échantillon voulu : `.limit(1000)` au plus, avec un commentaire.

import { describe, expect, it } from "vitest";

/** Le code de l'app et des fonctions, sans les tests ni la démonstration. */
const CODE: Record<string, string> = {
  ...import.meta.glob<string>(["../**/*.{ts,tsx}", "!../**/*.test.*", "!./demo/**"], { query: "?raw", import: "default", eager: true }),
  ...import.meta.glob<string>(["../../supabase/functions/**/*.ts", "!../../**/*.test.ts"], { query: "?raw", import: "default", eager: true }),
};
const nomDe = (chemin: string) => chemin.replace(/^\.\.\/\.\.\//, "").replace(/^\.\.\//, "src/").replace(/^\.\//, "src/lib/");

/** Les tables de plus de 1 000 lignes (comptées le 2 janvier 2027). Une table qui grossit s'ajoute ici. */
const LONGUES = new Set([
  "todos", "contacts", "creator_pool", "email_activity", "agency_activity", "envoi_file", "mcp_log", "mcp_tokens",
  "ig_threads", "ig_messages", "ig_profiles", "ig_radar", "ig_profile_history", "journal", "evenements", "actions",
]);

/** Lectures vérifiées à la main : elles ne peuvent pas dépasser 1 000 lignes, ou leurs pages sont écrites plus loin. */
const VUES: Record<string, { combien: number; pourquoi: string }> = {
  "src/views/Sourcing.tsx ig_radar": { combien: 1, pourquoi: "bornée juste après : les 1 000 dernières vues (RADAR_LIMIT)" },
  "supabase/functions/_shared/baseCreateursDb.ts ig_profiles": { combien: 1, pourquoi: "chaque page repart du dernier pseudo" },
  "supabase/functions/_shared/profilInstagramDb.ts ig_profiles": { combien: 2, pourquoi: "un lot borné juste après (.limit)" },
  "supabase/functions/_shared/validationBot.ts actions": { combien: 1, pourquoi: "les cartes qui attendent, sur quelques jours" },
  "supabase/functions/_shared/activityLien.ts (au choix)": { combien: 1, pourquoi: "une seule ligne (.limit(1) juste après)" },
  "supabase/functions/_shared/livraisonsDb.ts todos": { combien: 1, pourquoi: "deux étiquettes posées par l'app, les plus récentes d'abord" },
  "supabase/functions/_shared/relanceFigeesDb.ts todos": { combien: 1, pourquoi: "une étiquette posée par l'app, les plus récentes d'abord" },
  "supabase/functions/carte-vendredi/index.ts todos": { combien: 1, pourquoi: "les tâches faites de la semaine" },
  "supabase/functions/sauvegarde-semaine/index.ts (au choix)": { combien: 1, pourquoi: "les pages sont posées juste après (.range)" },
  "supabase/functions/ttp-mcp/admin.ts ig_threads": { combien: 1, pourquoi: "une conversation, filtrée juste après" },
  "supabase/functions/ttp-mcp/admin.ts (au choix)": { combien: 1, pourquoi: "100 lignes au plus (.limit après les filtres)" },
  "supabase/functions/ttp-mcp/envois.ts envoi_file": { combien: 2, pourquoi: "bornées juste après (.limit)" },
  "supabase/functions/ttp-mcp/fiche.ts (au choix)": { combien: 1, pourquoi: "trois lignes (.limit(3) juste après)" },
  "supabase/functions/ttp-mcp/nomProche.ts email_activity": { combien: 1, pourquoi: "trois pages au plus, les plus récentes d'abord (.range juste après)" },
  "supabase/functions/ttp-mcp/tools.ts (au choix)": { combien: 1, pourquoi: "bornée juste après (.limit)" },
  "supabase/functions/ttp-mcp/tools.ts contacts": { combien: 1, pourquoi: "les pages sont posées juste après (.range)" },
  "supabase/functions/ttp-mcp/tools.ts actions": { combien: 2, pourquoi: "bornée juste après ; et deux semaines de cartes écartées" },
  "supabase/functions/ttp-mcp/tools.ts mcp_log": { combien: 1, pourquoi: "bornée juste après (.limit)" },
};

/** Pas une lecture, une seule ligne, un simple compte, ou des pages. */
const BORNEE = /\.(range|maybeSingle|single|insert|update|delete|upsert)[<(]|head:\s*true/;
/** Des lignes choisies : par identifiant, par nom exact, ou les seules tâches ouvertes. */
const CHOISIE = /\.(eq|in|ilike)\(\s*["'](id|collab_id|thread_id|contact_id|contact_email|username|creator|brand|email|handle|text|lot|brouillon|token_hash)["']|\.eq\("done", false\)|\.not\("done", "is", true\)|done\.is\.null,done\.eq\.false|OUVERTE_OU_SUIVIE|creatorOrFilter\(|email\.ilike\./;

/** La requête entière, du `.from(` à la fin de l'instruction. */
function chaine(s: string, debut: number): string {
  let prof = 0;
  let i = s.indexOf(")", debut) + 1;
  for (; i < s.length && i < debut + 1500; i++) {
    if ("([{".includes(s[i])) prof++;
    else if (")]}".includes(s[i])) {
      if (!prof) break;
      prof--;
    } else if (!prof && (s[i] === ";" || s[i] === ",")) break;
  }
  return s.slice(debut, i);
}

/** Le plafond d'un `.limit(…)` : un nombre, ou la constante du même fichier qui le porte. */
function plafond(ecrit: string, code: string): number {
  const nombre = (s: string) => Number(s.replaceAll("_", ""));
  if (/^\d/.test(ecrit)) return nombre(ecrit);
  const pose = new RegExp(`\\b${ecrit.replaceAll(".", "\\.")}\\s*=\\s*(\\d[\\d_]*)`).exec(code);
  return pose ? nombre(pose[1]) : Number.NaN;
}

/** Une table choisie par le code (`.from(table)`) peut être l'une des longues : elle compte aussi. */
const AU_CHOIX = "(au choix)";

export function lecturesCoupees(code: string): { table: string; ligne: number }[] {
  return [...code.matchAll(/\.from\(\s*(?:["'](\w+)["']|[^"'()\s][^()]*)\)/g)].flatMap((m) => {
    const table = m[1] ?? AU_CHOIX;
    if (m[1] && !LONGUES.has(m[1])) return [];
    const q = chaine(code, m.index);
    if (!q.includes(".select(") || BORNEE.test(q) || CHOISIE.test(q)) return [];
    // Au-dessus de 1 000, un plafond n'est jamais tenu. Calculé (`Math.min(…)`, un argument), il se relit à la main.
    const limites = [...q.matchAll(/\.limit\(\s*([\w.]+)/g)].map((l) => plafond(l[1], code));
    if (limites.some((n) => Number.isNaN(n) || n <= 1000)) return [];
    return [{ table, ligne: code.slice(0, m.index).split("\n").length }];
  });
}

describe("les longues listes se lisent en entier", () => {
  it("aucune lecture ne s'arrête en silence à 1 000 lignes", () => {
    const par = new Map<string, number[]>();
    for (const [chemin, code] of Object.entries(CODE)) {
      for (const { table, ligne } of lecturesCoupees(code)) par.set(`${nomDe(chemin)} ${table}`, [...(par.get(`${nomDe(chemin)} ${table}`) ?? []), ligne]);
    }
    expect(Object.keys(CODE).length).toBeGreaterThan(500); // le code est bien lu
    const nouvelles = [...par].filter(([cle, lignes]) => lignes.length > (VUES[cle]?.combien ?? 0)).map(([cle, lignes]) => `${cle}, ligne ${lignes.join(" ou ")}`);
    expect(nouvelles, "Ces lectures s'arrêtent à 1 000 lignes : fetchAllRows dans l'app, toutLire dans les fonctions (voir en haut de ce test).").toEqual([]);
    const perimees = Object.keys(VUES).filter((cle) => (par.get(cle)?.length ?? 0) < VUES[cle].combien);
    expect(perimees, "Ces exceptions ne servent plus : les retirer de VUES.").toEqual([]);
  });

  it("reconnaît une lecture coupée et laisse passer les autres", () => {
    const lu = (q: string) => lecturesCoupees(`const r = await sb${q};`).length;
    expect(lu(`.from("contacts").select("brand")`)).toBe(1);
    expect(lu(`.from("contacts").select("brand").not("instagram", "is", null)`)).toBe(1);
    expect(lu(`.from("mcp_log").select("tool").gte("at", hier).limit(20000)`)).toBe(1);
    expect(lu(`.from("mcp_log").select("tool").gte("at", hier).limit(20_000)`)).toBe(1);
    expect(lu(`.from("contacts").select("brand").order("id").range(de, a)`)).toBe(0);
    expect(lu(`.from("contacts").select("id").eq("id", id).maybeSingle()`)).toBe(0);
    expect(lu(`.from("contacts").select("id", { count: "exact", head: true })`)).toBe(0);
    expect(lu(`.from("contacts").select("id, brand").in("email", adresses)`)).toBe(0);
    expect(lu(`.from("email_activity").select("id").order("created_at").limit(50)`)).toBe(0);
    expect(lu(`.from("contacts").insert(lignes).select("id")`)).toBe(0);
    expect(lu(`.from("creators").select("name")`)).toBe(0);
    // Une table au choix du code, un plafond porté par une constante.
    expect(lu(`.from(table).select("*").limit(2000)`)).toBe(1);
    expect(lu(`.from(sportifs ? "athlete_pool" : "creator_pool").select("*").order("sort_order")`)).toBe(1);
    expect(lu(`.from(table).select("*").order("id").range(de, a)`)).toBe(0);
    expect(lu(`.from(table).update(patch).eq("id", id).select("id")`)).toBe(0);
    expect(lecturesCoupees(`const MAX = 5_000; const r = await sb.from("todos").select("text").limit(MAX);`)).toHaveLength(1);
    expect(lecturesCoupees(`const MAX = 500; const r = await sb.from("todos").select("text").limit(MAX);`)).toHaveLength(0);
  });
});

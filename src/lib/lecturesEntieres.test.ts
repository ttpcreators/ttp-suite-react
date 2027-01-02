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
  "src/lib/diagnostics.ts todos": { combien: 1, pourquoi: "l'écran de diagnostic regarde un échantillon des titres" },
  "src/views/Sourcing.tsx ig_radar": { combien: 1, pourquoi: "les pages sont posées juste après (.range)" },
  "supabase/functions/_shared/baseCreateursDb.ts ig_profiles": { combien: 1, pourquoi: "chaque page repart du dernier pseudo" },
  "supabase/functions/_shared/profilInstagramDb.ts ig_profiles": { combien: 2, pourquoi: "un lot borné juste après (.limit)" },
  "supabase/functions/_shared/validationBot.ts actions": { combien: 1, pourquoi: "les cartes qui attendent, sur quelques jours" },
  "supabase/functions/_shared/tableauLundi.ts creator_pool": { combien: 1, pourquoi: "deux semaines de prises de contact" },
  "supabase/functions/_shared/livraisonsDb.ts todos": { combien: 1, pourquoi: "deux étiquettes posées par l'app, les plus récentes d'abord" },
  "supabase/functions/_shared/relanceFigeesDb.ts todos": { combien: 1, pourquoi: "une étiquette posée par l'app, les plus récentes d'abord" },
  "supabase/functions/carte-vendredi/index.ts todos": { combien: 1, pourquoi: "les tâches faites de la semaine" },
  "supabase/functions/ttp-mcp/admin.ts ig_threads": { combien: 1, pourquoi: "une conversation, filtrée juste après" },
  "supabase/functions/ttp-mcp/envois.ts envoi_file": { combien: 2, pourquoi: "bornées juste après (.limit)" },
  "supabase/functions/ttp-mcp/nomProche.ts email_activity": { combien: 1, pourquoi: "bornée juste après (.limit)" },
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

export function lecturesCoupees(code: string): { table: string; ligne: number }[] {
  return [...code.matchAll(/\.from\(\s*["'](\w+)["']\s*\)/g)].flatMap((m) => {
    if (!LONGUES.has(m[1])) return [];
    const q = chaine(code, m.index);
    if (!q.includes(".select(") || BORNEE.test(q) || CHOISIE.test(q)) return [];
    const limites = [...q.matchAll(/\.limit\(\s*([\w.]+)/g)].map((l) => Number(l[1].replaceAll("_", "")));
    // Un plafond écrit avec un nom (`LIMITE`) se relit dans le code ; un nombre au-dessus de 1 000 n'est jamais tenu.
    if (limites.some((n) => Number.isNaN(n) || n <= 1000)) return [];
    return [{ table: m[1], ligne: code.slice(0, m.index).split("\n").length }];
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
  });
});

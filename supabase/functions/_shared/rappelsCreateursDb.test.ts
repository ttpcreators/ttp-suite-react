import { describe, expect, it } from "vitest";
import { apercuRappels, envoyerRappels, essaiRappel, type MessageRappel } from "./rappelsCreateursDb.ts";

// Faux client Supabase : chaque table renvoie ses lignes ; une table ou une colonne peut
// manquer (erreur PostgREST) ; les insertions sont notées. Données fictives uniquement.
type Err = { message: string; code?: string };
type Table = { data?: unknown[]; error?: Err; sansColonne?: string };
function fauxClient(tables: Record<string, Table>, refusInsert: Err | null = null) {
  const inserts: { table: string; valeur: unknown }[] = [];
  const sb = {
    from(table: string) {
      let cols = "";
      let insert: unknown = null;
      const filtres: [string, unknown[]][] = [];
      const q: Record<string, unknown> = {};
      for (const m of ["not", "gte", "limit", "order"]) q[m] = () => q;
      // Filtres « in » et « eq » appliqués aux lignes qui ont la colonne.
      q.in = (col: string, vals: unknown[]) => {
        filtres.push([col, vals]);
        return q;
      };
      q.eq = (col: string, val: unknown) => {
        filtres.push([col, [val]]);
        return q;
      };
      q.select = (c: string) => {
        cols = c;
        return q;
      };
      q.insert = (v: unknown) => {
        insert = v;
        return q;
      };
      q.then = (ok: (r: unknown) => unknown) => {
        if (insert) {
          if (refusInsert) return Promise.resolve({ data: null, error: refusInsert }).then(ok);
          inserts.push({ table, valeur: insert });
          return Promise.resolve({ data: null, error: null }).then(ok);
        }
        const t = tables[table] ?? {};
        if (t.sansColonne && cols.includes(t.sansColonne)) {
          return Promise.resolve({ data: null, error: { code: "42703", message: `column ${table}.${t.sansColonne} does not exist` } }).then(ok);
        }
        const rows = (t.data ?? []).filter((r) => filtres.every(([c, v]) => !(c in (r as object)) || v.includes((r as Record<string, unknown>)[c])));
        return Promise.resolve({ data: t.error ? null : rows, error: t.error ?? null }).then(ok);
      };
      return q;
    },
  };
  return { sb, inserts };
}

const AUJ = "2026-11-18";
const SANS_JOURNAL: Table = { error: { code: "PGRST205", message: "Could not find the table 'public.rappels_createurs' in the schema cache" } };
const base = (p: Record<string, Table> = {}): Record<string, Table> => ({
  push_subscriptions: { data: [{ user_id: "u1" }, { user_id: "u2" }, { user_id: null }] },
  profiles: { data: [{ user_id: "u1", creator_name: "ZZZ Alice" }, { user_id: "u2", creator_name: "ZZZ Bruno" }] },
  creators: { data: [{ name: "ZZZ Alice", lang: "fr", status: "actif", stats_month: "2026-11", rappels_matin: true }, { name: "ZZZ Bruno", lang: "en", status: "actif", stats_month: "2026-11", rappels_matin: true }] },
  briefs: { data: [{ id: "b1", brand: "Alpha", due: AUJ, status: "cours", creator: "ZZZ Alice" }, { id: "b2", brand: "Beta", due: "2026-11-19", status: "cours", creator: "ZZZ Bruno" }] },
  collabs: { data: [] },
  collab_posts: { data: [] },
  rappels_createurs: { data: [] },
  ...p,
});
function envoi() {
  const envoyes: { createur: string; lang: string; msg: MessageRappel }[] = [];
  const f = async (createur: string, lang: "fr" | "en", msg: MessageRappel) => {
    envoyes.push({ createur, lang, msg });
    return { sent: 1, total: 1 };
  };
  return { f, envoyes };
}

describe("envoyerRappels", () => {
  it("un rappel par créateur abonné, dans sa langue, noté d'abord dans le journal", async () => {
    const { sb, inserts } = fauxClient(base());
    const { f, envoyes } = envoi();
    const b = await envoyerRappels(sb, AUJ, f);
    expect(b).toMatchObject({ abonnes: 2, rappels: 2, envoyes: 2, dejaFaits: 0, erreurs: 0, journal: true, parType: { rendu: 2 } });
    expect(envoyes.map((e) => [e.createur, e.lang, e.msg.title])).toEqual([
      ["ZZZ Alice", "fr", "Aujourd'hui : ton contenu Alpha"],
      ["ZZZ Bruno", "en", "Tomorrow: your Beta content"],
    ]);
    expect(envoyes[0].msg).toMatchObject({ url: "/?open=cs-tab&tab=missions&item=b1", tag: "ttp-rappel-2026-11-18" });
    expect(inserts).toEqual([
      { table: "rappels_createurs", valeur: { creator: "ZZZ Alice", jour: AUJ, type: "rendu", ref: "b1" } },
      { table: "rappels_createurs", valeur: { creator: "ZZZ Bruno", jour: AUJ, type: "rendu", ref: "b2" } },
    ]);
    // Réponse du cron : des comptes, jamais de nom.
    expect(JSON.stringify(b)).not.toMatch(/ZZZ|Alpha|Beta/);
  });

  it("deuxième passage le même jour : rien ne repart", async () => {
    const { sb, inserts } = fauxClient(base({ rappels_createurs: { data: [{ creator: "ZZZ Alice" }, { creator: "ZZZ Bruno" }] } }));
    const { f, envoyes } = envoi();
    expect(await envoyerRappels(sb, AUJ, f)).toMatchObject({ rappels: 2, envoyes: 0, dejaFaits: 2 });
    expect(envoyes).toEqual([]);
    expect(inserts).toEqual([]);
  });

  it("passage concurrent (clé déjà prise au moment de noter) : pas d'envoi", async () => {
    const { sb } = fauxClient(base(), { code: "23505", message: "duplicate key value violates unique constraint" });
    const { f, envoyes } = envoi();
    expect(await envoyerRappels(sb, AUJ, f)).toMatchObject({ envoyes: 0, dejaFaits: 2, erreurs: 0 });
    expect(envoyes).toEqual([]);
  });

  it("journal impossible à écrire : pas d'envoi (jamais de doublon)", async () => {
    const { sb } = fauxClient(base(), { message: "panne" });
    const { f, envoyes } = envoi();
    expect(await envoyerRappels(sb, AUJ, f)).toMatchObject({ envoyes: 0, erreurs: 2 });
    expect(envoyes).toEqual([]);
  });

  it("avant le SQL (table du journal et colonne du réglage absentes) : envoi sans journal", async () => {
    const { sb, inserts } = fauxClient(base({ rappels_createurs: SANS_JOURNAL, creators: { ...base().creators, sansColonne: "rappels_matin" } }));
    const { f, envoyes } = envoi();
    expect(await envoyerRappels(sb, AUJ, f)).toMatchObject({ journal: false, envoyes: 2, erreurs: 0 });
    expect(envoyes).toHaveLength(2);
    expect(inserts).toEqual([]);
  });

  it("journal illisible pour une autre raison : arrêt, rien ne part", async () => {
    const { sb } = fauxClient(base({ rappels_createurs: { error: { message: "délai dépassé" } } }));
    const { f, envoyes } = envoi();
    expect((await envoyerRappels(sb, AUJ, f)).arret).toMatch(/journal/);
    expect(envoyes).toEqual([]);
  });

  it("briefs illisibles : arrêt, rien ne part", async () => {
    const { sb } = fauxClient(base({ briefs: { error: { message: "panne" } } }));
    const { f, envoyes } = envoi();
    expect((await envoyerRappels(sb, AUJ, f)).arret).toMatch(/briefs/);
    expect(envoyes).toEqual([]);
  });

  it("rappels coupés par le créateur, fiche inactive ou sans appareil : rien pour lui", async () => {
    const creators = { data: [{ name: "ZZZ Alice", lang: "fr", status: "actif", stats_month: "2026-11", rappels_matin: false }, { name: "ZZZ Bruno", lang: "en", status: "inactif", stats_month: "2026-11", rappels_matin: true }] };
    const { sb } = fauxClient(base({ creators }));
    const { f, envoyes } = envoi();
    expect(await envoyerRappels(sb, AUJ, f)).toMatchObject({ abonnes: 1, coupes: 1, rappels: 0, envoyes: 0 });
    expect(envoyes).toEqual([]);

    const seul = fauxClient(base({ push_subscriptions: { data: [{ user_id: "u1" }] } }));
    const e2 = envoi();
    expect(await envoyerRappels(seul.sb, AUJ, e2.f)).toMatchObject({ abonnes: 1, rappels: 1 });
    expect(e2.envoyes.map((e) => e.createur)).toEqual(["ZZZ Alice"]);
  });

  it("sans colonnes de lecture du brief : les autres rappels partent quand même", async () => {
    const { sb } = fauxClient(base({ briefs: { ...base().briefs, sansColonne: "read_at" } }));
    const { f, envoyes } = envoi();
    expect(await envoyerRappels(sb, AUJ, f)).toMatchObject({ envoyes: 2 });
    expect(envoyes).toHaveLength(2);
  });

  it("sans la date de publication des collabs : les autres rappels partent quand même", async () => {
    const { sb } = fauxClient(base({ collabs: { ...base().collabs, sansColonne: "publication_le" } }));
    const { f } = envoi();
    expect(await envoyerRappels(sb, AUJ, f)).toMatchObject({ envoyes: 2 });
  });
});

describe("essais", () => {
  it("aperçu : ce qui partirait, sans rien envoyer ni noter", async () => {
    const { sb, inserts } = fauxClient(base());
    const r = await apercuRappels(sb, AUJ);
    expect(r).toMatchObject({ abonnes: 2, apercu: [{ createur: "ZZZ Alice", type: "rendu" }, { createur: "ZZZ Bruno", type: "rendu", titre: "Tomorrow: your Beta content" }] });
    expect(inserts).toEqual([]);
  });

  it("essai : seulement un compte de test ZZZ, hors journal", async () => {
    const { sb, inserts } = fauxClient(base());
    const { f, envoyes } = envoi();
    expect(await essaiRappel(sb, AUJ, "ZZZ Bruno", f)).toEqual({ type: "rendu", envoyes: 1 });
    expect(envoyes.map((e) => e.createur)).toEqual(["ZZZ Bruno"]);
    expect(inserts).toEqual([]);
    expect(await essaiRappel(sb, AUJ, "Créateur Réel", f)).toHaveProperty("arret");
    expect(envoyes).toHaveLength(1);
  });
});

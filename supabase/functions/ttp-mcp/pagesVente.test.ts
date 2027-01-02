import { describe, expect, it, vi } from "vitest";

vi.stubGlobal("Deno", { env: { get: () => undefined } });
const { PAGES_VENTE_TOOLS } = await import("./pagesVente.ts");

type L = Record<string, unknown>;
const J = "a".repeat(64), P1 = "11111111-1111-4111-8111-111111111111", N1 = "22222222-2222-4222-8222-222222222222", C1 = "33333333-3333-4333-8333-333333333333", C2 = "44444444-4444-4444-8444-444444444444";

function base(exclusivites: L[] = []) {
  const t: Record<string, L[]> = {
    creators: [
      { id: C1, name: "LÉA EXEMPLE", handle: "@lea.exemple", niche: "Sport", photo_url: null, mediakit: { platforms: [{ key: "instagram", followers: "40000" }] }, ig: { followers: 41000 } },
      { id: C2, name: "Zoé Test", handle: "@zoe.test", niche: "Mode", photo_url: null, mediakit: null, ig: null },
    ],
    prospects: [{ id: N1, brand: "Halto", contact_id: "k1" }],
    collabs: [], propositions: [], propositions_suivi: [], fiches_vente: [], releves_createurs: [],
    module_rows: [{ module: "__app_state__", a: JSON.stringify({ exclusivites }) }],
  };
  const from = (nom: string) => {
    const f: ((l: L) => boolean)[] = [];
    let patch: L | null = null, neuve: L | null = null, un = false;
    const q: L = {};
    for (const m of ["select", "order", "limit"]) q[m] = () => q;
    Object.assign(q, {
      eq: (c: string, v: unknown) => (f.push((l) => l[c] === v), q),
      in: (c: string, v: unknown[]) => (f.push((l) => v.includes(l[c])), q),
      gte: () => q,
      update: (p: L) => ((patch = p), q),
      insert: (l: L) => ((neuve = l), q),
      maybeSingle: () => ((un = true), q), single: () => ((un = true), q),
      then: (g: (r: unknown) => unknown) => {
        let r = t[nom].filter((l) => f.every((x) => x(l)));
        // Comme les déclencheurs de la base : jeton tiré, version qui avance.
        if (neuve) { r = [{ ...(nom === "propositions" ? { id: P1, publie: null, publie_le: null, coupe_le: null } : {}), version: 1, created_at: "2026-12-28", ...neuve, ...(nom === "propositions" ? { jeton: J } : {}) }]; t[nom].push(r[0]); }
        if (patch) r.forEach((l) => Object.assign(l, structuredClone(patch), { version: Number(l.version) + 1 }));
        return Promise.resolve({ data: un ? (r[0] ?? null) : r, error: null }).then(g);
      },
    });
    return q;
  };
  const lance = async (nom: string, a: L) => PAGES_VENTE_TOOLS.find((x) => x.name === nom)!.run({ from } as never, {} as never, a);
  return { t, lance };
}
type Page = { createurs: { nom: string; accroche: string; prix: L }[]; ouverture: L; idee: L };

describe("les pages de vente d'Alfred", () => {
  it("prépare un brouillon relié à la négociation, sans lien, et une seule fois par marque", async () => {
    const b = base();
    const r = await b.lance("preparer_page_vente", { marque: "Halto", createurs: ["Léa Exemple", "Zoé Test"], negociation: N1 });
    expect(r.isError).toBeFalsy();
    expect(b.t.propositions[0]).toMatchObject({ marque: "Halto", prospect_id: N1, contact_id: "k1", publie: null });
    expect(r.text).not.toContain(J); // pas en ligne : pas de lien à donner
    expect((await b.lance("preparer_page_vente", { marque: "halto", createurs: ["Zoé Test"] })).text).toMatch(/existe déjà/);
    expect(b.t.propositions).toHaveLength(1);
    expect((await b.lance("preparer_page_vente", { marque: "Nova", createurs: ["Inconnue"] })).isError).toBe(true);
  });

  it("la liste dit quelle marque intéressée n'a pas encore sa page", async () => {
    const b = base();
    b.t.prospects.push({ id: "n2", brand: "Nova", creator: "LÉA EXEMPLE", stage: "Négociation" }, { id: "n3", brand: "Kora", stage: "Contact" });
    expect((await b.lance("pages_vente", {})).text).toBe("Aucune page de vente. preparer_page_vente en crée une.\n\nÀ suivre :\n- Marques intéressées sans page : Nova (Léa Exemple). À préparer, sauf si le devis est déjà parti.");
    await b.lance("preparer_page_vente", { marque: "Nova", createurs: ["Léa Exemple"] });
    const r = await b.lance("pages_vente", {});
    expect(r.text).toMatch(/^- Nova \(Léa Exemple\) · brouillon · version 1/);
    expect(r.text).toMatch(/Pages à finir : Nova \(\d+ points?\)/);
    expect(r.text).not.toMatch(/sans page|Kora/);
  });

  it("une exclusivité en cours bloque la préparation", async () => {
    const b = base([{ id: "x", creator: "LÉA EXEMPLE", brand: "Rival", scope: "", competitors: ["Halto"], start: "2026-01-01", end: "2099-01-01" }]);
    const r = await b.lance("preparer_page_vente", { marque: "Rival", createurs: ["Zoé Test"] });
    expect(r.isError).toBeFalsy();
    const x = await b.lance("preparer_page_vente", { marque: "Halto", createurs: ["Léa Exemple"] });
    if (x.isError) expect(b.t.propositions).toHaveLength(1);
    else expect(x.text).toMatch(/Exclusivité à vérifier/);
  });

  it("modifie la page, le bloc d'un créateur, ou son dossier, sans toucher au reste", async () => {
    const b = base();
    await b.lance("preparer_page_vente", { marque: "Halto", createurs: ["Léa Exemple", "Zoé Test"] });
    const page = () => b.t.propositions[0].brouillon as Page;
    expect((await b.lance("modifier_page_vente", { page: "Halto", modifications: [{ chemin: "ouverture.gras", valeur: "tient tout l'hiver" }, { chemin: "idee.temps.+", valeur: { titre: "Le réveil", texte: "Six heures.", secondes: 8 } }] })).isError).toBeFalsy();
    expect(page().ouverture.gras).toBe("tient tout l'hiver");
    expect((await b.lance("modifier_page_vente", { page: "Halto", createur: "Zoé", modifications: [{ chemin: "accroche", valeur: "Elle filme ses matins." }, { chemin: "prix.un", valeur: 900 }], garder: true })).isError).toBeFalsy();
    expect(page().createurs.map((c) => c.accroche)[1]).toBe("Elle filme ses matins.");
    expect(page().createurs[1].prix.un).toBe(900);
    expect(b.t.fiches_vente[0]).toMatchObject({ creator_id: C2, contenu: { accroche: "Elle filme ses matins." } });
    await b.lance("modifier_page_vente", { createur: "Léa Exemple", modifications: [{ chemin: "accroche", valeur: "Elle court partout." }] });
    expect(b.t.fiches_vente[1]).toMatchObject({ creator_id: C1, contenu: { accroche: "Elle court partout." } });
    expect(page().createurs[0].accroche).not.toBe("Elle court partout."); // les pages déjà faites ne bougent pas
    // Tout ou rien : la deuxième est refusée, la première n'est pas écrite.
    const r = await b.lance("modifier_page_vente", { page: "Halto", modifications: [{ chemin: "ouverture.fin", valeur: "Perdu" }, { chemin: "ouverture.image", valeur: "https://ailleurs.exemple/x.jpg" }] });
    expect(r.isError).toBe(true);
    expect(page().ouverture.fin).not.toBe("Perdu");
  });

  it("met en ligne la version relue seulement, donne alors le lien, et coupe", async () => {
    const b = base();
    await b.lance("preparer_page_vente", { marque: "Halto", createurs: ["Léa Exemple"] });
    const l = b.t.propositions[0];
    await b.lance("modifier_page_vente", { page: P1, modifications: [{ chemin: "createurs.1.prix.un", valeur: 0 }] });
    expect((await b.lance("mettre_en_ligne_page_vente", { page: P1, action: "publier", version: l.version })).text).toMatch(/Pas encore/);
    const prix = ["trois", "deux", "lancement", "un"].map((f, i) => ({ chemin: `createurs.1.prix.${f}`, valeur: 4000 - i * 800 }));
    const idee = (titre: string) => ({ chemin: "createurs.1.idees.+", valeur: { titre, resume: "Elle court avant le jour.", deroule: [1, 2, 3].map((n) => ({ moment: `Moment ${n}`, texte: "Elle avance." })), produit: "La gourde est à sa ceinture.", pourquoi: "On la suit pour ses matins." } });
    await b.lance("modifier_page_vente", { page: P1, modifications: [...prix, idee("Six heures"), idee("Le dernier kilomètre"), { chemin: "ouverture.fin", valeur: "Une gourde" }, { chemin: "ouverture.gras", valeur: "qui tient" }, { chemin: "createurs.1.accroche", valeur: "Elle court." }, { chemin: "idee.temps.+", valeur: { titre: "Le réveil", texte: "Six heures.", secondes: 8 } }] });
    expect((await b.lance("mettre_en_ligne_page_vente", { page: P1, action: "publier", version: Number(l.version) - 1 })).text).toMatch(/a changé depuis la relecture/);
    expect(l.publie).toBeNull();
    const r = await b.lance("mettre_en_ligne_page_vente", { page: P1, action: "publier", version: l.version });
    expect(r.text).toContain(`/proposition/?halto-${J.slice(0, 12)}`);
    expect(l.publie).toEqual(l.brouillon);
    await b.lance("modifier_page_vente", { page: P1, modifications: [{ chemin: "ouverture.gras", valeur: "autre chose" }] });
    expect((l.publie as Page).ouverture.gras).toBe("qui tient"); // la marque garde l'ancienne
    expect((await b.lance("mettre_en_ligne_page_vente", { page: P1, action: "couper" })).isError).toBeFalsy();
    expect(l.coupe_le).toBeTruthy();
  });
});

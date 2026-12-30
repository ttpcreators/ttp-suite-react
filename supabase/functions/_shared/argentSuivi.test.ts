import { describe, expect, it } from "vitest";
import { collabsSansFacture, dernierJourOuvre, messageArgent, pointArgent, texteArgent, type ArgCollab, type ArgFacture } from "./argentSuivi.ts";
import { reversementRows } from "./reversements.ts";

// Mercredi 23 décembre 2026 : le point précédent date de mardi.
const AUJ = "2026-12-23";
const collab = (c: Partial<ArgCollab> & { id: string }): ArgCollab => ({ brand: "Nova", creator: "zoé test", step: 6, status: "active", cachet: "900 € HT", ...c });
const facture = (f: Partial<ArgFacture> & { id: string }): ArgFacture => ({ party: "Nova × Zoé", amount: "600", status: "attente", creator: "Zoé Test", ...f });
const point = (o: Partial<Parameters<typeof pointArgent>[0]> = {}) => pointArgent({ today: AUJ, collabs: [], etapes: [], factures: [], ...o });

describe("dernierJourOuvre", () => {
  it("la veille en semaine, le vendredi pour un lundi ou un week-end", () => {
    expect(dernierJourOuvre("2026-12-23")).toBe("2026-12-22");
    expect(dernierJourOuvre("2026-12-21")).toBe("2026-12-18");
    expect(dernierJourOuvre("2026-12-20")).toBe("2026-12-18");
    expect(dernierJourOuvre("2026-12-19")).toBe("2026-12-18");
  });
});

describe("collabsSansFacture (même règle que « À corriger » de l'app)", () => {
  it("publiée et vivante sans facture : oui ; pas publiée, perdue, archivée ou facturée : non", () => {
    const collabs = [
      collab({ id: "c1" }),
      collab({ id: "c2", brand: "Orbite", step: 4 }),
      collab({ id: "c3", brand: "Bulle", status: "perdue" }),
      collab({ id: "c4", brand: "Pixel", status: "archivee" }),
      collab({ id: "c5", brand: "Halo", step: 7 }),
      collab({ id: "c6", brand: "Lune Rousse", step: 7 }),
    ];
    const factures = [
      facture({ id: "f5", collab_id: "c5" }),
      // Pas reliée à une collab : même créateur et même marque (le début de « party »).
      facture({ id: "f6", party: "LUNE ROUSSE × Zoé", creator: "ZOÉ TEST" }),
    ];
    expect(collabsSansFacture(collabs, factures).map((c) => c.id)).toEqual(["c1"]);
  });

  it("une facture annulée ne compte pas, ni celle reliée à une AUTRE collab de la même marque", () => {
    const collabs = [collab({ id: "c1" }), collab({ id: "c2" }), collab({ id: "c3", brand: "Orbite" })];
    const factures = [facture({ id: "f1", collab_id: "c1" }), facture({ id: "f3", collab_id: "c3", status: "annulee" })];
    expect(collabsSansFacture(collabs, factures).map((c) => c.id)).toEqual(["c2", "c3"]);
  });

  it("après « Stats à 7 jours », seule une collab que la marque paie au créateur attend encore sa facture (la commission)", () => {
    const collabs = [collab({ id: "c1", step: 8 }), collab({ id: "c2", brand: "Orbite", step: 9 }), collab({ id: "c3", brand: "Bulle", step: 9 }), collab({ id: "c4", brand: "Pixel", step: 8 })];
    expect(collabsSansFacture(collabs, [], { c3: "createur", c4: "createur" }).map((c) => c.id)).toEqual(["c3"]);
  });
});

describe("pointArgent : à facturer", () => {
  it("les jours comptent depuis l'arrivée à « Publication », jamais depuis la dernière écriture", () => {
    const p = point({
      collabs: [collab({ id: "c1" }), collab({ id: "c2", brand: "Orbite", creator: "tom test", step: 7, cachet: "600" })],
      etapes: [
        { collab_id: "c1", step: 5, reached_at: "2026-11-20T10:00:00Z" },
        { collab_id: "c1", step: 6, reached_at: "2026-12-04T21:00:45.785758+00:00" },
        // Passée de 5 à 7 sans ligne pour l'étape 6 : la première étape à partir de 6 fait foi.
        { collab_id: "c2", step: 5, reached_at: "2026-12-01T10:00:00Z" },
        { collab_id: "c2", step: 7, reached_at: "2026-12-22T10:00:00Z" },
      ],
    });
    expect(p.depuis).toBe("2026-12-22");
    expect(p.aFacturer).toEqual([
      { collabId: "c1", nom: "Nova × Zoé Test", etape: 6, cachet: "900 € HT", montant: 900, devise: "EUR", commission: false, affiliation: false, sansMontant: null, publieeLe: "2026-12-04", jours: 19, nouveau: false },
      { collabId: "c2", nom: "Orbite × Tom Test", etape: 7, cachet: "600", montant: 600, devise: "EUR", commission: false, affiliation: false, sansMontant: null, publieeLe: "2026-12-22", jours: 1, nouveau: true },
    ]);
    expect(p.dort).toBe(1500);
  });

  it("sans date d'arrivée à l'étape : pas de nombre de jours inventé", () => {
    const [l] = point({ collabs: [collab({ id: "c1" })] }).aFacturer;
    expect(l.publieeLe).toBeNull();
    expect(l.jours).toBeNull();
    expect(l.nouveau).toBe(false);
  });

  it("gifting : rien à facturer ; affiliation seule, cachet vide ou illisible : listés à part, sans montant", () => {
    const p = point({
      collabs: [
        collab({ id: "c1", cachet: "Gifting (produit offert)" }),
        collab({ id: "c2", brand: "Orbite", cachet: "affiliation" }),
        collab({ id: "c3", brand: "Bulle", cachet: "" }),
        collab({ id: "c4", brand: "Pixel", cachet: "10 % des ventes" }),
        collab({ id: "c5", brand: "Halo", cachet: "550 € + affiliation" }),
        // Lu comme l'app : un seul montant, même avec des mots autour.
        collab({ id: "c6", brand: "Lune", cachet: "400 € HT tout compris" }),
      ],
    });
    expect(p.aFacturer.map((l) => [l.collabId, l.montant, l.affiliation])).toEqual([["c5", 550, true], ["c6", 400, false]]);
    expect(p.sansMontant.map((l) => [l.collabId, l.sansMontant])).toEqual([["c2", "affiliation"], ["c3", "cachet non saisi"], ["c4", "cachet illisible"]]);
    expect(p.dort).toBe(950);
  });

  it("la marque paie le créateur en direct : l'agence ne facture que sa commission", () => {
    const p = point({
      collabs: [collab({ id: "c1", cachet: "1 000 €" }), collab({ id: "c2", brand: "Orbite", cachet: "80 €" })],
      modes: { c1: "createur", c2: "createur" },
      tauxDe: () => 25,
    });
    // Sous 100 € HT, pas de commission (même règle que les factures) : rien à facturer.
    expect(p.aFacturer.map((l) => [l.collabId, l.montant, l.commission])).toEqual([["c1", 250, true]]);
    expect(p.sansMontant).toEqual([]);
  });

  it("un cachet dans une autre devise est listé, mais ne s'ajoute pas au total en euros", () => {
    const p = point({ collabs: [collab({ id: "c1", cachet: "1 000 $" })] });
    expect(p.aFacturer[0]).toMatchObject({ montant: 1000, devise: "USD" });
    expect(p.dort).toBe(0);
  });
});

describe("pointArgent : les factures", () => {
  const factures = [
    facture({ id: "f1", party: "Bulle × Zoé", status: "brouillon", created_at: "2026-12-11T10:00:00Z" }),
    // 1 000 € HT + 20 % de TVA écrite sur la facture : le client doit 1 200 € TTC.
    facture({ id: "f2", ref: "F-12", party: "Pixel × Tom", amount: "1 000", status: "attente", date: "2026-11-19", creator: "Tom Test" }),
    facture({ id: "f3", party: "Halo × Zoé", amount: "800", date: "2027-01-12" }),
    facture({ id: "f4", party: "Lune × Tom", amount: "300", date: "2026-12-22" }),
    facture({ id: "f5", party: "Comète × Zoé", amount: "450", date: AUJ }),
    facture({ id: "f6", party: "Vieux × Tom", amount: "100", status: "retard", date: "" }),
    facture({ id: "f7", party: "Écho × Zoé", amount: "200", date: "08/10/2026" }),
    facture({ id: "f8", party: "Annulée × Zoé", amount: "999", status: "annulee", date: "2026-10-01" }),
    facture({ id: "f9", party: "Sol × Zoé", amount: "500", status: "payee", paid_at: "2026-12-22T09:00:00Z" }),
    facture({ id: "f10", party: "Mer × Zoé", amount: "700", status: "payee", paid_at: "2026-12-10T09:00:00Z" }),
  ];
  const p = point({
    factures,
    details: { f2: { items: [{ qty: 1, unit: 1000 }], vatRate: 20 } },
    relances: { f2: { count: 2, last: "2026-12-10" } },
  });

  it("à envoyer : chaque brouillon, avec son âge", () => {
    expect(p.aEnvoyer).toEqual([{ id: "f1", ref: "", nom: "Bulle × Zoé", client: "", montant: 600, jour: "2026-12-11", jours: 12, relances: 0, derniereRelance: null, nouveau: false }]);
  });

  it("en retard : le TTC, les jours de retard et les relances déjà faites, le plus gros d'abord", () => {
    expect(p.enRetard.map((f) => [f.id, f.montant, f.jours, f.relances, f.nouveau])).toEqual([
      ["f2", 1200, 34, 2, false],
      ["f4", 300, 1, 0, true],
      ["f7", 200, 76, 0, false],
      ["f6", 100, null, 0, false],
    ]);
    expect(p.enRetard[0].derniereRelance).toBe("2026-12-10");
  });

  it("à encaisser : pas encore échue (le jour même ne compte pas), la plus proche d'abord", () => {
    expect(p.aEncaisser.map((f) => [f.id, f.montant, f.jours])).toEqual([["f5", 450, 0], ["f3", 800, 20]]);
  });

  it("payé depuis le dernier point : oui ; avant : non", () => {
    expect(p.payes).toEqual([{ id: "f9", ref: "", nom: "Sol × Zoé", montant: 500, jour: "2026-12-22" }]);
  });

  it("ce qui dort : à créer, à envoyer et en retard, pas ce qui n'est pas encore échu", () => {
    expect(p.dort).toBe(600 + 1200 + 300 + 200 + 100);
  });
});

describe("pointArgent : reversements et déclarations", () => {
  it("à reverser : le reste, et depuis quand la marque a payé la plus ancienne facture pas encore reversée", () => {
    const reversements = reversementRows({
      invoices: [
        { id: "a", amount: "1 000", status: "payee", creator: "zoé test", party: "Sol × Zoé", paid_at: "2026-11-01T10:00:00Z" },
        { id: "b", amount: "1 200", status: "payee", creator: "zoé test", party: "Comète × Zoé", paid_at: "2026-12-14T10:00:00Z" },
        { id: "c", amount: "500", status: "payee", creator: "tom test", party: "Halo × Tom", paid_at: "2026-12-01T10:00:00Z" },
      ],
      details: {},
      // La part de Zoé sur la première facture (800 €) est déjà virée, celle de Tom aussi (400 €).
      payouts: { "zoé test": [{ date: "2026-11-05", amount: 800 }], "tom test": [{ date: "2026-12-02", amount: 400 }] },
      rosterRates: { "zoé test": 20, "tom test": 20 },
      savedRates: {},
    });
    expect(point({ reversements }).aReverser).toEqual([{ createur: "Zoé Test", reste: 960, horsRoster: false, depuis: "2026-12-14", jours: 9, marque: "Comète", factures: 1 }]);
  });

  it("à déclarer : les jours qui restent, ou le retard", () => {
    const p = point({
      declarations: [
        { titre: "URSSAF du 4e trimestre 2026", ca: 1400, cotisations: 310, dateLimite: "2027-01-31", enRetard: false },
        { titre: "URSSAF du 3e trimestre 2026", ca: 900, cotisations: 200, dateLimite: "2026-10-31", enRetard: true },
      ],
    });
    expect(p.aDeclarer).toEqual([
      { titre: "URSSAF du 3e trimestre 2026", cotisations: 200, dateLimite: "2026-10-31", jours: -53, enRetard: true },
      { titre: "URSSAF du 4e trimestre 2026", cotisations: 310, dateLimite: "2027-01-31", jours: 39, enRetard: false },
    ]);
  });
});

describe("messageArgent : le message « L'argent » de Marc", () => {
  it("le total, ce qui est nouveau, puis chaque rubrique, toujours dans le même ordre", () => {
    const reversements = reversementRows({
      invoices: [{ id: "b", amount: "1 200", status: "payee", creator: "zoé test", party: "Comète × Zoé", paid_at: "2026-12-14T10:00:00Z" }],
      details: {}, payouts: {}, rosterRates: { "zoé test": 20 }, savedRates: {},
    });
    const p = point({
      collabs: [collab({ id: "c1" }), collab({ id: "c2", brand: "Orbite", creator: "tom test", cachet: "600" })],
      etapes: [{ collab_id: "c1", step: 6, reached_at: "2026-12-04T10:00:00Z" }, { collab_id: "c2", step: 6, reached_at: "2026-12-22T10:00:00Z" }],
      factures: [
        facture({ id: "f1", party: "Bulle × Zoé", status: "brouillon", created_at: "2026-12-11T10:00:00Z" }),
        facture({ id: "f2", party: "Pixel × Tom", amount: "1 200", date: "2026-11-19" }),
        facture({ id: "f3", party: "Halo × Zoé", amount: "800", date: "2027-01-12" }),
      ],
      relances: { f2: { count: 2 } },
      reversements,
      declarations: [{ titre: "URSSAF du 4e trimestre 2026", ca: 1400, cotisations: 310, dateLimite: "2027-01-31", enRetard: false }],
    });
    expect(messageArgent(p)).toBe([
      "ARGENT : 3 300 € dorment (2 factures à créer, 1 à envoyer, 1 en retard)",
      "Nouveau depuis hier : Orbite × Tom Test est publiée",
      "À facturer : Nova × Zoé Test, 900 € HT, publiée depuis 19 j · Orbite × Tom Test, 600 € HT, publiée hier",
      "À envoyer : Bulle × Zoé, 600 € TTC, en brouillon depuis 12 j",
      "En retard : Pixel × Tom, 1 200 € TTC, 34 j de retard, relancée 2 fois",
      "À encaisser : Halo × Zoé, 800 € TTC, échéance le 12 janv. (dans 20 j)",
      "À reverser : Zoé Test, 960 €, Comète a payé il y a 9 j",
      "À déclarer : URSSAF du 4e trimestre 2026, 310 € de cotisations, avant le 31 janv. (dans 39 j)",
      "Sujet : L'argent",
    ].join("\n"));
  });

  it("à partir de trois lignes, une rubrique passe en liste à puces (jamais de tirets) avec son total", () => {
    const p = point({
      factures: [
        facture({ id: "f1", party: "Bulle × Zoé", amount: "420,50", status: "brouillon", created_at: "2026-12-23T08:00:00Z" }),
        facture({ id: "f2", party: "Pixel × Tom", amount: "660", status: "brouillon", created_at: "2026-12-22T08:00:00Z" }),
        facture({ id: "f3", party: "Halo × Zoé", amount: "480", status: "brouillon", created_at: "2026-10-01T08:00:00Z" }),
      ],
    });
    expect(messageArgent(p)).toBe([
      "ARGENT : 1 560,50 € dorment (3 factures à envoyer)",
      "Rien de nouveau depuis hier.",
      "À envoyer : 3 brouillons, 1 560,50 € TTC",
      "• Pixel × Tom, 660 € TTC, en brouillon depuis hier",
      "• Halo × Zoé, 480 € TTC, en brouillon depuis 83 j",
      "• Bulle × Zoé, 420,50 € TTC, en brouillon depuis aujourd'hui",
      "Sujet : L'argent",
    ].join("\n"));
  });

  it("le lundi, « nouveau » couvre le week-end : retard apparu, paiement reçu", () => {
    const p = pointArgent({
      today: "2026-12-21", collabs: [], etapes: [],
      factures: [
        facture({ id: "f1", party: "Pixel × Tom", amount: "300", date: "2026-12-19" }),
        facture({ id: "f2", party: "Sol × Zoé", amount: "500", status: "payee", paid_at: "2026-12-18T16:00:00Z" }),
      ],
    });
    const lignes = messageArgent(p).split("\n");
    expect(lignes[0]).toBe("ARGENT : 300 € dorment (1 facture en retard)");
    expect(lignes[1]).toBe("Nouveau depuis vendredi : Pixel × Tom est en retard · Sol × Zoé est payée, 500 € TTC");
    expect(lignes[2]).toBe("En retard : Pixel × Tom, 300 € TTC, 2 j de retard, pas encore relancée");
  });

  it("une déclaration en retard se dit en capitales ; sans date ni montant, rien d'inventé", () => {
    const p = point({
      collabs: [collab({ id: "c1", cachet: "affiliation" }), collab({ id: "c2", brand: "Orbite", cachet: "1 000 $" })],
      factures: [facture({ id: "f6", party: "Vieux × Tom", amount: "100", status: "retard", date: "" })],
      declarations: [{ titre: "URSSAF du 3e trimestre 2026", ca: 900, cotisations: 200, dateLimite: "2026-10-31", enRetard: true }],
    });
    expect(messageArgent(p).split("\n")).toEqual([
      "ARGENT : 100 € dorment (1 facture à créer, 1 en retard)",
      "Rien de nouveau depuis hier.",
      "À facturer : Orbite × Zoé Test, 1 000 $ HT, publiée (date inconnue)",
      "Publiées sans montant : Nova × Zoé Test (affiliation)",
      "En retard : Vieux × Tom, 100 € TTC, en retard (sans échéance lisible), pas encore relancée",
      "À déclarer : URSSAF du 3e trimestre 2026, 200 € de cotisations, EN RETARD de 53 j (date limite le 31 oct.)",
      "Sujet : L'argent",
    ]);
  });

  it("une facture notée « en retard » à la main, ou sans échéance : aucun nombre de jours inventé", () => {
    const p = point({
      factures: [
        // Passée « en retard » à la main alors que son échéance n'est pas passée.
        facture({ id: "f1", party: "Pixel × Tom", amount: "300", status: "retard", date: "2027-01-12" }),
        facture({ id: "f2", party: "Halo × Zoé", amount: "800", date: "" }),
      ],
    });
    expect(p.enRetard.map((f) => [f.id, f.jour, f.jours, f.nouveau])).toEqual([["f1", "2027-01-12", null, false]]);
    expect(messageArgent(p).split("\n").slice(2, 4)).toEqual([
      "En retard : Pixel × Tom, 300 € TTC, notée en retard (échéance le 12 janv.), pas encore relancée",
      "À encaisser : Halo × Zoé, 800 € TTC, sans échéance lisible",
    ]);
  });

  it("la commission et l'affiliation se disent dans la ligne", () => {
    const p = point({
      collabs: [collab({ id: "c1", cachet: "1 000 €", step: 9 }), collab({ id: "c2", brand: "Orbite", cachet: "550 € + affiliation" })],
      modes: { c1: "createur" },
    });
    expect(messageArgent(p).split("\n")[2]).toBe("À facturer : Orbite × Zoé Test, 550 € HT + affiliation, publiée (date inconnue) · Nova × Zoé Test, 200 € HT de commission, publiée (date inconnue)");
    // Alfred sait quelle facture préparer : celle de la commission, pas du cachet entier.
    expect(texteArgent(p)).toContain("- Nova × Zoé Test · étape 9 · cachet « 1 000 € » · la marque paie le créateur : facture de commission [collab c1]");
  });

  it("le lundi seulement, la trésorerie de la page Compta ferme le message", () => {
    const tresorerie = { compte: 4200, aCote: 1300.5, dispo: 2899.5 };
    const brouillon = [facture({ id: "f1", party: "Bulle × Zoé", status: "brouillon", created_at: "2026-12-11T10:00:00Z" })];
    const ligne = "Trésorerie : 4 200 € sur le compte pro, dont 1 300,50 € à mettre de côté, 2 899,50 € vraiment disponibles";
    const lundi = messageArgent(pointArgent({ today: "2026-12-21", collabs: [], etapes: [], factures: brouillon, tresorerie })).split("\n");
    expect(lundi.slice(-2)).toEqual([ligne, "Sujet : L'argent"]);
    expect(messageArgent(pointArgent({ today: "2026-12-21", collabs: [], etapes: [], factures: [], tresorerie }))).toBe(`ARGENT : tout est à jour.\n${ligne}\nSujet : L'argent`);
    const mercredi = point({ factures: brouillon, tresorerie });
    expect(messageArgent(mercredi)).not.toContain("Trésorerie");
    // Alfred l'a quand même sous la main, si Marc la demande.
    expect(texteArgent(mercredi)).toContain(`### Trésorerie (page Compta)\n- ${ligne.replace("Trésorerie : ", "")}`);
  });

  it("rien à suivre : une seule ligne", () => {
    expect(messageArgent(point())).toBe("ARGENT : tout est à jour.\nSujet : L'argent");
  });

  it("rien ne dort, mais il reste de l'argent à encaisser : on le dit", () => {
    const p = point({ factures: [facture({ id: "f3", party: "Halo × Zoé", amount: "800", date: "2027-01-12" })] });
    expect(messageArgent(p).split("\n").slice(0, 3)).toEqual(["ARGENT : rien ne dort.", "Rien de nouveau depuis hier.", "À encaisser : Halo × Zoé, 800 € TTC, échéance le 12 janv. (dans 20 j)"]);
  });
});

describe("texteArgent : ce que lit Alfred", () => {
  it("le message à recopier, puis le détail pour agir (ids, client, échéance complète)", () => {
    const p = point({
      collabs: [collab({ id: "c1" })],
      etapes: [{ collab_id: "c1", step: 6, reached_at: "2026-12-04T10:00:00Z" }],
      factures: [
        facture({ id: "f1", ref: "F-11", party: "Bulle × Zoé", status: "brouillon", created_at: "2026-12-11T10:00:00Z" }),
        facture({ id: "f2", ref: "F-12", party: "Pixel × Tom", amount: "1 200", date: "2026-11-19" }),
      ],
      details: { f2: { clientName: "Pixel SAS", clientEmail: "compta@pixel.test" } as never },
      relances: { f2: { count: 1, last: "2026-12-10" } },
    });
    const t = texteArgent(p, { reversements: "# Reversements · reste à verser 0,00 €\nTout est à jour." });
    const [avant, apres] = t.split("## Le détail, pour agir (jamais dans le message)");
    // Le bloc à recopier a des bornes nettes : rien entre le titre et la ligne « ARGENT ».
    expect(avant).toContain(`## Le message « L'argent », à recopier tel quel, de la ligne « ARGENT » à la ligne « Sujet » (ne rien recalculer, retirer ni arrondir)\n\n${messageArgent(p)}\n\n`);
    expect(apres).toContain("- Nova × Zoé Test · étape 6 · cachet « 900 € HT » · publiée le 2026-12-04 [collab c1]");
    expect(apres).toContain("- F-11 · Bulle × Zoé · 600 € TTC · créée le 2026-12-11 [facture f1]");
    expect(apres).toContain("- F-12 · Pixel × Tom · client Pixel SAS <compta@pixel.test> · 1 200 € TTC · échéance 2026-11-19 · relancée 1 fois, dernière le 2026-12-10 [facture f2]");
    expect(apres).toContain("Tout est à jour.");
    expect(t).not.toMatch(/[—–]/);
  });
});

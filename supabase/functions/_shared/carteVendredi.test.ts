import { describe, expect, it } from "vitest";
import {
  CARTE_EN,
  MAX_ITEMS,
  carteVendredi,
  nomsInterdits,
  reformuler,
  rendre,
  semaine,
  texteSensible,
  textePush,
  type CarteIn,
} from "./carteVendredi.ts";

// Vendredi 27 novembre 2026, 17 h à Paris (16 h UTC) : semaine du 23 au 29.
const NOW = new Date("2026-11-27T16:00:00Z");
// Données fictives uniquement.
const MOI = "Zoé Exemple";
const AUTRE = "Nina Fictive";
const ROSTER = [MOI, AUTRE, "Jade Test"];

const base = (p: Partial<CarteIn> = {}): CarteIn => ({
  createur: MOI,
  roster: ROSTER,
  todos: [],
  collabs: [],
  etapes: [],
  briefs: [],
  documents: [],
  now: NOW,
  ...p,
});
const tache = (text: string, p: Record<string, unknown> = {}) => ({
  text,
  creator: MOI,
  creators: [MOI],
  source: "agency",
  visible_createur: true,
  done: true,
  done_at: "2026-11-25T10:00:00Z",
  ...p,
});
const textes = (p: Partial<CarteIn>) => carteVendredi(base(p)).items.map((i) => rendre(i));

describe("semaine de la carte", () => {
  it("lundi → dimanche à Paris, visible du vendredi au dimanche", () => {
    expect(semaine(NOW)).toMatchObject({ du: "2026-11-23", au: "2026-11-29", visible: true });
    expect(semaine(new Date("2026-11-26T10:00:00Z")).visible).toBe(false); // jeudi
    expect(semaine(new Date("2026-11-29T23:30:00Z"))).toMatchObject({ du: "2026-11-30", visible: false }); // lundi 0 h 30 à Paris
    expect(semaine(new Date("2026-11-29T22:30:00Z"))).toMatchObject({ du: "2026-11-23", visible: true }); // dimanche 23 h 30
    expect(semaine(new Date("2026-11-23T00:30:00Z")).du).toBe("2026-11-23"); // lundi 1 h 30 à Paris
  });
});

describe("tâches de l'agence", () => {
  it("garde une tâche visible, faite cette semaine, pour ce créateur (dont celles d'Alfred)", () => {
    expect(textes({ todos: [tache("Préparer le shooting de décembre"), tache("Relancer la marque pour le tournage", { tag: "Claude · Alfred" })] }))
      .toEqual(["Préparer le shooting de décembre", "Relancer la marque pour le tournage"]);
  });

  it("retire une tâche interne (visible_createur false ou absent)", () => {
    expect(textes({ todos: [tache("Rappel interne collab", { visible_createur: false }), tache("Sans case", { visible_createur: undefined })] })).toEqual([]);
  });

  it("retire les tâches du créateur lui-même, pas faites, ou faites hors semaine", () => {
    expect(textes({
      todos: [
        tache("Sa propre tâche", { source: "creator" }),
        tache("Pas encore faite", { done: false }),
        tache("Faite la semaine d'avant", { done_at: "2026-11-20T10:00:00Z" }),
        tache("Faite dimanche soir précédent", { done_at: "2026-11-22T22:30:00Z" }), // 23 h 30 à Paris le 22
        tache("Sans date de fin", { done_at: null }),
      ],
    })).toEqual([]);
  });

  it("retire la tâche d'un autre créateur, garde une tâche partagée avec lui", () => {
    expect(textes({
      todos: [
        tache("Pour quelqu'un d'autre", { creator: "Jade Test", creators: ["Jade Test"] }),
        tache("Tournage commun en studio", { creator: "Jade Test", creators: ["Jade Test", MOI] }),
      ],
    })).toEqual(["Tournage commun en studio"]);
  });

  it("jamais de montant, de taux, d'adresse mail, de lien, de téléphone ni de mot d'argent", () => {
    const sensibles = [
      "Négocier 1 500 € avec la marque",
      "Proposer 2k pour le reel",
      "Commission à 20 % sur la collab",
      "Écrire à contact@marque-fictive.com",
      "Voir www.exemple.fr pour le brief",
      "Appeler le 06 12 34 56 78",
      "Envoyer la facture à la marque",
      "Relancer le paiement de la marque",
      "Vérifier le cachet de la collab",
      "Fixer le tarif du reel",
      "Note interne sur le dossier",
      "Écrire à @compte_fictif",
    ];
    expect(textes({ todos: sensibles.map((s) => tache(s)) })).toEqual([]);
  });

  it("jamais le nom ni le prénom d'un autre créateur", () => {
    expect(textes({ todos: [tache("Caler un shooting avec Nina Fictive"), tache("Comparer avec les stats de nina"), tache("Préparer le call avec la marque")] }))
      .toEqual(["Préparer le call avec la marque"]);
  });

  it("titre reformulé : préfixe d'outil retiré, majuscule, 45 caractères au plus", () => {
    const [it] = carteVendredi(base({ todos: [tache("Claude · préparer la liste des idées de contenus pour le mois prochain avec la marque.")] })).items;
    expect(it.vars.texte.startsWith("Préparer la liste")).toBe(true);
    expect(it.vars.texte.length).toBeLessThanOrEqual(45);
    expect(it.vars.texte.endsWith("…")).toBe(true);
  });
});

describe("collabs, briefs et documents", () => {
  const collabs = [
    { id: "c1", brand: "Marque Alpha", creator: MOI, cachet: "3 000 €" },
    { id: "c2", brand: "Marque Beta", creator: AUTRE },
  ];

  it("étapes franchies de SES collabs seulement, sans le cachet", () => {
    const out = textes({
      collabs,
      etapes: [
        { collab_id: "c1", step: 6, reached_at: "2026-11-24T09:00:00Z" },
        { collab_id: "c1", step: 10, reached_at: "2026-11-26T09:00:00Z" },
        { collab_id: "c2", step: 6, reached_at: "2026-11-24T09:00:00Z" },
        { collab_id: "c1", step: 7, reached_at: "2026-11-10T09:00:00Z" },
      ],
    });
    expect(out).toEqual(["Ta part Marque Alpha est versée", "Publication Marque Alpha notée"]);
    expect(out.join(" ")).not.toMatch(/€|Beta/);
  });

  it("une marque douteuse (adresse, nom d'un autre créateur) retire la ligne", () => {
    expect(textes({
      collabs: [{ id: "c3", brand: "contact@marque.com", creator: MOI }, { id: "c4", brand: "Nina Fictive Shop", creator: MOI }],
      etapes: [{ collab_id: "c3", step: 2, reached_at: "2026-11-24T09:00:00Z" }, { collab_id: "c4", step: 2, reached_at: "2026-11-24T09:00:00Z" }],
    })).toEqual([]);
  });

  it("brief envoyé cette semaine, une seule ligne avec l'étape « Brief transmis »", () => {
    expect(textes({
      collabs,
      etapes: [{ collab_id: "c1", step: 2, reached_at: "2026-11-25T09:00:00Z" }],
      briefs: [
        { brand: "Marque Alpha", creator: MOI, created_at: "2026-11-25T08:00:00Z", budget: "800 €" },
        { brand: "Marque Beta", creator: AUTRE, created_at: "2026-11-25T08:00:00Z" },
      ],
    })).toEqual(["Brief Marque Alpha transmis"]);
  });

  it("documents de l'agence : le type, jamais le nom du fichier ni ses propres dépôts", () => {
    const out = textes({
      documents: [
        { creator: MOI, type: "contract", path: "contrats/x.pdf", name: "Contrat 2 400 euros.pdf", created_at: "2026-11-24T09:00:00Z" },
        { creator: MOI, type: "facture", path: "creator-uploads/u1/facture.pdf", created_at: "2026-11-24T09:00:00Z" },
        { creator: AUTRE, type: "mediakit", path: "docs/y.pdf", created_at: "2026-11-24T09:00:00Z" },
      ],
    });
    expect(out).toEqual(["Contrat ajouté à tes documents"]);
  });
});

describe("la carte entière", () => {
  it("vide sans créateur, et coupée à MAX_ITEMS avec le total", () => {
    expect(carteVendredi(base({ createur: "  ", todos: [tache("Une tâche")] })).items).toEqual([]);
    const beaucoup = Array.from({ length: 12 }, (_, i) => tache(`Préparer le contenu numéro ${String.fromCharCode(65 + i)}`));
    const c = carteVendredi(base({ todos: beaucoup }));
    expect(c.items).toHaveLength(MAX_ITEMS);
    expect(c.total).toBe(12);
  });

  it("aucune ligne ne contient de chiffre d'argent, d'adresse ou de nom d'un autre créateur", () => {
    const c = carteVendredi(base({
      todos: [tache("Préparer le shooting"), tache("Payer Nina 200 €"), tache("Note pour jade@test.fr")],
      collabs: [{ id: "c1", brand: "Marque Alpha", creator: MOI }],
      etapes: [{ collab_id: "c1", step: 9, reached_at: "2026-11-27T09:00:00Z" }],
      documents: [{ creator: MOI, type: "facture", path: "docs/f.pdf", created_at: "2026-11-26T09:00:00Z" }],
    }));
    const tout = [...c.items.map((i) => rendre(i)), ...c.items.map((i) => rendre(i, "en"))].join(" | ");
    expect(tout).not.toMatch(/€|@|\d{3}|nina|jade/i);
    expect(c.items.map((i) => i.type)).toEqual(["etape", "document", "tache"]);
  });

  it("texte du push en français et en anglais", () => {
    const c = carteVendredi(base({
      collabs: [{ id: "c1", brand: "Marque Alpha", creator: MOI }],
      etapes: [{ collab_id: "c1", step: 3, reached_at: "2026-11-27T09:00:00Z" }],
      todos: [tache("Préparer le shooting")],
    }));
    expect(textePush(c)).toBe("2 actions cette semaine · Concept Marque Alpha validé");
    expect(textePush(c, "en")).toBe("2 actions this week · Marque Alpha concept approved");
  });
});

describe("règles de base", () => {
  it("texteSensible laisse passer une phrase banale", () => {
    expect(texteSensible("Préparer le planning des stories")).toBe(false);
    expect(texteSensible("Valider le brief avec la marque")).toBe(false);
    expect(texteSensible("Montant à confirmer")).toBe(true);
  });

  it("nomsInterdits : les autres créateurs et leurs prénoms, jamais les mots de son propre nom", () => {
    const n = nomsInterdits("Zoé Exemple", ["Zoé Exemple", "Nina Exemple", "Al B"]);
    expect(n).toContain("nina exemple");
    expect(n).toContain("nina");
    expect(n).not.toContain("exemple");
    expect(n).not.toContain("al");
  });

  it("reformuler retire les crochets, émojis et tirets longs", () => {
    expect(reformuler("[Alfred] ✅ appeler la marque — point tournage.")).toBe("Appeler la marque · point tournage");
    expect(reformuler("ok")).toBe("");
  });

  it("chaque traduction garde les mêmes variables", () => {
    const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
    expect(Object.entries(CARTE_EN).filter(([fr, en]) => vars(fr) !== vars(en))).toEqual([]);
  });
});

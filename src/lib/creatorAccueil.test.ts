import { describe, expect, it } from "vitest";
import { etapeEnvoieContenu, listeAFaire, partDeCollab, phraseAccueil } from "./creatorAccueil";
import type { NextStep } from "./creatorNextStep";

const collab = (over: Record<string, unknown> = {}) => ({ id: "c1", brand: "Brumea", step: 2, status: "active", cachet: "800 € HT", ...over });
const etape = (id: string, target: NextStep["target"], kind: NextStep["kind"] = "deliverable"): NextStep => ({
  id, kind, title: "x", vars: {}, detail: "y", detailVars: {}, due: null, days: null, bucket: 1, target,
});

describe("ta part d'une collab avant la facture", () => {
  it("collab signée : cachet moins la commission", () => {
    expect(partDeCollab(collab(), [], 20)).toEqual({ montant: 640, devise: "EUR" });
    expect(partDeCollab(collab({ cachet: "500 $ HT" }), [], 20)).toEqual({ montant: 400, devise: "USD" });
  });

  it("rien avant la signature, ni pour une collab perdue ou archivée", () => {
    expect(partDeCollab(collab({ step: 1 }), [], 20)).toBeNull();
    expect(partDeCollab(collab({ status: "perdue" }), [], 20)).toBeNull();
    expect(partDeCollab(collab({ status: "archivee" }), [], 20)).toBeNull();
  });

  it("rien pour un gifting, une affiliation, un cachet vide ou flou", () => {
    for (const cachet of ["gifting", "affiliation", "500 € HT + affiliation", "", null, undefined, "0 €", "500 € ou 800 €", "300 € + produits offerts"]) {
      expect(partDeCollab(collab({ cachet }), [], 20)).toBeNull();
    }
  });

  it("une fois facturée, le montant n'est plus que dans les gains", () => {
    expect(partDeCollab(collab(), [{ party: "Autre", collab_id: "c1" }], 20)).toBeNull();
    expect(partDeCollab(collab(), [{ party: "Brumea x Lina" }], 20)).toBeNull();
    expect(partDeCollab(collab(), [{ party: "Brumea x Lina", collab_id: "c2" }], 20)).not.toBeNull();
    // Facture annulée : elle ne compte pas, le montant reste sur la collab.
    expect(partDeCollab(collab(), [{ party: "Brumea", collab_id: "c1", status: "annulee" }], 20)).not.toBeNull();
  });
});

describe("une seule liste de choses à faire", () => {
  it("l'étape urgente, puis ce qui attend, puis la suite", () => {
    const l = listeAFaire([etape("a", { tab: "missions", briefId: "b1" }), etape("s", { tab: "stats" }, "stats")], [{ kind: "mail", n: 2 }]);
    expect(l.map((x) => x.id)).toEqual(["a", "mail", "s"]);
  });

  it("une tâche ou un brief déjà dans les étapes n'est pas répété", () => {
    const l = listeAFaire(
      [etape("brief-read:b1", { tab: "missions", briefId: "b1" }), etape("todo:t1", { tab: "todo", todoId: "t1" }, "todo")],
      [{ kind: "brief", briefId: "b1", brand: "Brumea" }, { kind: "agence", todoId: "t1", text: "Photos" }, { kind: "agence", todoId: "t2", text: "Vidéo" }],
    );
    expect(l.map((x) => x.id)).toEqual(["brief-read:b1", "agence:t2", "todo:t1"]);
  });

  it("sans étape, la première attente passe en tête ; rien : liste vide", () => {
    expect(listeAFaire([], [{ kind: "mail", n: 1 }])[0].id).toBe("mail");
    expect(listeAFaire([], [])).toEqual([]);
  });
});

describe("phrase et bouton", () => {
  it("la phrase suit ce qu'il y a à dire", () => {
    expect(phraseAccueil(4, 3)).toContain("{a} à faire, {b} en cours");
    expect(phraseAccueil(1, 0)).not.toContain("{b}");
    expect(phraseAccueil(0, 2)).toContain("{b} en cours");
    expect(phraseAccueil(0, 0)).toBe("{salut} {name}. {a}.");
  });

  it("on envoie son contenu depuis la carte seulement une fois le brief lu", () => {
    expect(etapeEnvoieContenu({ id: "brief-soon:b1", kind: "deliverable" }, true)).toBe(true);
    expect(etapeEnvoieContenu({ id: "brief-soon:b1", kind: "deliverable" }, false)).toBe(false);
    expect(etapeEnvoieContenu({ id: "brief-read:b1", kind: "deliverable" }, true)).toBe(false);
    expect(etapeEnvoieContenu({ id: "todo:t", kind: "todo" }, true)).toBe(false);
  });
});

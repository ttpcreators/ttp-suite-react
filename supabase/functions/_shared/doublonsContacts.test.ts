import { describe, expect, it } from "vitest";
import { appelFusion, chercherDoublons, ficheAGarder, memeContact, nomsProches, planFusion, reunirTouches, texteDoublons, type FicheContact } from "./doublonsContacts.ts";

// Noms fictifs uniquement.
const f = (id: string, o: Partial<FicheContact> = {}): FicheContact => ({ id, brand: "Nova Paris", ...o });

describe("nomsProches", () => {
  it("pliés, l'un dans l'autre, une faute de frappe", () => {
    expect(nomsProches("Julie Martin", "julie  MARTIN")).toBe(true);
    expect(nomsProches("Élise Durand", "Elise Durand")).toBe(true);
    expect(nomsProches("Julie", "Julie Martin")).toBe(true);
    expect(nomsProches("Julie Martin", "Julie Martn")).toBe(true);
    expect(nomsProches("Julie Martin", "Paul Leroy")).toBe(false);
    expect(nomsProches("Léo", "Léa")).toBe(false);
    expect(nomsProches("", "Julie")).toBe(false);
  });
});

describe("memeContact", () => {
  it("même adresse ou même LinkedIn : sûr", () => {
    expect(memeContact(f("a", { email: "Julie@nova.fr" }), f("b", { brand: "Autre", email: "julie@nova.fr " }))).toEqual({ raison: "même adresse julie@nova.fr", force: "sure" });
    expect(memeContact(f("a", { linkedin: "https://fr.linkedin.com/in/julie-m/?x=1" }), f("b", { linkedin: "linkedin.com/in/julie-m" }))?.force).toBe("sure");
  });

  it("même société et nom proche, ou même marque et nom proche : probable", () => {
    expect(memeContact(f("a", { brand: "Nova", person: "Julie Martin", email: "julie@nova.fr" }), f("b", { brand: "Nova Group", person: "J. Martin", email: "j.martin@nova.fr" }))?.raison).toBe("même société (nova.fr) et nom proche");
    expect(memeContact(f("a", { person: "Julie Martin" }), f("b", { brand: "nova-paris", person: "Julie Martin" }))?.raison).toBe("même marque et nom proche");
    expect(memeContact(f("a"), f("b", { brand: "NOVA PARIS" }))?.raison).toBe("même marque, deux fiches sans personne");
  });

  it("deux personnes de la même marque : pas un doublon", () => {
    expect(memeContact(f("a", { person: "Julie Martin", email: "julie@nova.fr" }), f("b", { person: "Paul Leroy", email: "paul@nova.fr" }))).toBeNull();
    expect(memeContact(f("a", { email: "contact@nova.fr" }), f("b", { email: "presse@nova.fr" }))).toBeNull();
    // Messagerie grand public : le domaine ne dit rien.
    expect(memeContact(f("a", { brand: "A", person: "Julie Martin", email: "julie@gmail.com" }), f("b", { brand: "B", person: "Julie Martin", email: "jm@gmail.com" }))).toBeNull();
  });

  it("carnet d'un créateur et carnet de l'agence : jamais comparés", () => {
    expect(memeContact(f("a", { email: "julie@nova.fr" }), f("b", { email: "julie@nova.fr", creator: "Zoé Test" }))).toBeNull();
  });
});

describe("chercherDoublons", () => {
  it("regroupe, garde la fiche la plus riche, met les sûrs d'abord", () => {
    const fiches = [
      f("c1", { brand: "Orbe", person: "Paul Leroy" }),
      f("c2", { brand: "Orbe", person: "Paul Leroy", email: "paul@orbe.fr", phone: "x" }),
      f("c3", { person: "Julie Martin", email: "julie@nova.fr" }),
      f("c4", { brand: "Nova", email: "julie@nova.fr", touches: [{ id: "t1", date: "2026-11-02", canal: "email", kind: "contact" }] }),
      f("c5", { person: "Autre Personne", email: "autre@nova.fr" }),
    ];
    const d = chercherDoublons(fiches);
    expect(d.groupes).toHaveLength(2);
    expect(d.groupes[0].garde.id).toBe("c4");
    expect(d.groupes[0].autres.map((a) => [a.fiche.id, a.force])).toEqual([["c3", "sure"]]);
    expect(d.groupes[1].garde.id).toBe("c2");
    expect(d.groupes[1].autres[0].force).toBe("probable");
    expect(d.orthographes).toEqual([]);
  });

  it("une même marque écrite de deux façons est signalée à part", () => {
    const d = chercherDoublons([f("a", { person: "Julie Martin" }), f("b", { brand: "nova-paris", person: "Paul Leroy" })]);
    expect(d.groupes).toEqual([]);
    expect(d.orthographes).toEqual([{ ecritures: ["Nova Paris", "nova-paris"], fiches: 2 }]);
  });

  it("une fiche reliée à des prospects ou des DM pèse plus lourd", () => {
    const a = f("a", { email: "julie@nova.fr", phone: "x" });
    const b = f("b", { email: "julie@nova.fr" });
    expect(ficheAGarder([a, b]).id).toBe("a");
    expect(ficheAGarder([a, b], { b: 2 }).id).toBe("b");
    // À égalité : la plus ancienne.
    expect(ficheAGarder([f("x", { created_at: "2026-10-02" }), f("y", { created_at: "2026-09-01" })]).id).toBe("y");
  });
});

describe("planFusion", () => {
  it("complète les trous, réunit les échanges, reprend la séquence en cours", () => {
    const garde = f("g", { person: "Julie Martin", email: "julie@nova.fr", touches: [{ id: "t1", date: "2026-11-02", canal: "email", kind: "contact" }], last_contacted: "2026-11-02" });
    const autre = f("o", {
      person: "Julie Martin", phone: "06", city: "Lyon", email: "julie@nova.fr",
      touches: [{ id: "t1", date: "2026-11-02", canal: "email", kind: "contact" }, { id: "t2", date: "2026-10-01", canal: "whatsapp", kind: "contact" }],
      sequence: { statut: "en_cours", etape: "J+3" }, last_contacted: "2026-11-20",
    });
    const p = planFusion(garde, autre);
    if ("erreur" in p) throw new Error(p.erreur);
    expect(p.patch).toEqual({
      phone: "06", city: "Lyon",
      touches: [{ id: "t2", date: "2026-10-01", canal: "whatsapp", kind: "contact" }, { id: "t1", date: "2026-11-02", canal: "email", kind: "contact" }],
      sequence: { statut: "en_cours", etape: "J+3" }, last_contacted: "2026-11-20",
    });
    expect(p.avertissements).toEqual([]);
    expect(p.renommer).toBeNull();
  });

  it("adresse différente et deux séquences : dit ce qui ne suit pas", () => {
    const p = planFusion(f("g", { person: "Julie Martin", email: "julie@nova.fr", sequence: { statut: "en_cours" } }), f("o", { person: "J. Martin", email: "jm@nova.fr", sequence: { statut: "en_cours" } }));
    if ("erreur" in p) throw new Error(p.erreur);
    expect(p.patch).toEqual({});
    expect(p.avertissements).toHaveLength(2);
    expect(p.renommer).toEqual({ de: "J. Martin", vers: "Julie Martin" });
  });

  it("reprend l'adresse et son état quand la fiche gardée n'en a pas", () => {
    const p = planFusion(f("g"), f("o", { email: "Julie@Nova.fr", email_check: { statut: "ok" } }));
    if ("erreur" in p) throw new Error(p.erreur);
    expect(p.patch).toEqual({ email: "julie@nova.fr", email_check: { statut: "ok" } });
  });

  it("refuse la même fiche et deux carnets différents", () => {
    expect(planFusion(f("g"), f("g"))).toEqual({ erreur: "c'est la même fiche" });
    expect("erreur" in planFusion(f("g"), f("o", { creator: "Zoé Test" }))).toBe(true);
  });
});

describe("textes", () => {
  it("réunirTouches retire un échange noté deux fois sans id", () => {
    expect(reunirTouches([{ date: "2026-11-02T10:00", canal: "email", kind: "contact" }], [{ date: "2026-11-02", canal: "email", kind: "contact" }])).toHaveLength(1);
  });

  it("chaque doublon donne l'appel exact à proposer", () => {
    const d = chercherDoublons([f("a", { email: "julie@nova.fr", phone: "x" }), f("b", { email: "julie@nova.fr" })]);
    const t = texteDoublons(d);
    expect(t).toContain("1 groupe(s), 1 fiche(s) à fusionner");
    expect(t).toContain(JSON.stringify(appelFusion(d.groupes[0].garde, d.groupes[0].autres[0].fiche)));
    expect(t).toContain('"garder":"a","supprimer":"b"');
    expect(texteDoublons(chercherDoublons([]))).toContain("Aucun doublon.");
  });
});

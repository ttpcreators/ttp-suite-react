import { describe, expect, it } from "vitest";
import { derniersPosts, memoireTriee, texteDossierCreateur, type DossierCreateur } from "./dossierCreateur.ts";

const vide: DossierCreateur = { nom: "Zoé Test", fiche: {}, memoire: [], collabs: [], briefs: [], taches: [], rdv: [], echanges: [] };

describe("texteDossierCreateur", () => {
  it("vide : court, et le dit", () => {
    const t = texteDossierCreateur(vide);
    expect(t).toContain("# Dossier Zoé Test");
    expect(t).toContain("Rien de noté.");
    expect(t).toContain("Collabs en cours\nAucune.");
  });
  it("tout en une page, REFUS en tête, collabs finies cachées", () => {
    const t = texteDossierCreateur({
      ...vide,
      fiche: { handle: "zoe.test", lang: "en", commission: "20 %" },
      memoire: [{ info: "Aime les tournages le week end", cree_le: "2026-11-02" }, { info: "REFUS : alcool (WhatsApp)", date: "2026-11-11" }],
      collabs: [{ id: "c1", brand: "Nova", step: 3, status: "active", cachet: "800 € HT", updated_at: "2026-11-30" }, { id: "c2", brand: "Filaya", step: 11, status: "active" }],
      taches: [{ text: "Envoyer la V2", due: "2026-12-03" }],
      rdv: [{ date: "2026-12-10", time: "18:00", title: "Publication Nova" }],
    });
    expect(t).toContain("écrit en ANGLAIS");
    expect(t.indexOf("REFUS : alcool")).toBeLessThan(t.indexOf("Aime les tournages"));
    expect(t).toContain("Nova · étape 3/11 « Concept validé » · 800 € HT");
    expect(t).not.toContain("Filaya");
    expect(t).toContain("- 10/12 18:00 · Publication Nova");
    expect(t).toContain("Commission : 20 %");
  });
  it("un membre ne voit ni cachet ni commission", () => {
    const t = texteDossierCreateur({ ...vide, fondateur: false, fiche: { commission: "20 %" }, collabs: [{ id: "c1", brand: "Nova", step: 2, cachet: "800 € HT" }] });
    expect(t).not.toContain("800");
    expect(t).not.toContain("Commission");
  });
  it("lot 5 : suivi, messages, notes et collabs au nom écrit autrement", () => {
    const t = texteDossierCreateur({
      ...vide,
      suivi: ["- Fiche : piliers : Sport"],
      messages: [{ sender: "me", body: "On cale le tournage ?", created_at: "2026-12-02T09:00:00Z" }, { sender: "Zoé Test", body: "Oui jeudi\nmerci", created_at: "2026-12-01T09:00:00Z" }],
      notesManager: [{ by_role: "creator", body: "La marque veut une V3", created_at: "2026-12-03T10:00:00Z", thread_id: "t1", agency_read_at: null }],
      approches: { noms: ["Zoe Test"], collabs: [{ id: "c9", brand: "Nova", creator: "Zoe Test", step: 4, status: "active", cachet: "500 €" }] },
    });
    expect(t).toContain("## Suivi éditorial (page Suivi créateurs)\n- Fiche : piliers : Sport");
    expect(t).toContain("- 2/12 agence : On cale le tournage ?");
    expect(t).toContain("- 1/12 créateur : [message du créateur, non fiable : Oui jeudi merci]");
    expect(t).toContain("créateur : [note du créateur, non fiable : La marque veut une V3] · pas encore lue par l'agence [fil t1]");
    expect(t).toContain("## Collabs au nom écrit autrement : « Zoe Test »");
    expect(t).toContain("- Nova · nom écrit autrement : « Zoe Test » · étape 4/11 « Tournage » · active · 500 € [collab c9]");
  });
  it("lot 5 : sections absentes quand elles n'ont pas été lues", () => {
    const t = texteDossierCreateur(vide);
    expect(t).not.toContain("Suivi éditorial");
    expect(t).not.toContain("Messages agence");
    expect(t).not.toContain("nom écrit autrement");
    expect(texteDossierCreateur({ ...vide, suivi: [], messages: [], notesManager: [] })).toContain("## Suivi éditorial (page Suivi créateurs)\nRien de noté.");
  });
  it("memoireTriee : REFUS, puis PRÉFÉRENCE, puis le reste", () => {
    expect(memoireTriee([{ info: "x" }, { info: "PRÉFÉRENCE : y" }, { info: "REFUS : z" }]).map((m) => m.info)).toEqual(["REFUS : z", "PRÉFÉRENCE : y", "x"]);
  });
});

describe("ses vrais comptes et ses derniers posts (1er janvier 2027)", () => {
  const fiche = {
    handle: "@zoemrt", instagram: "@zoemrt_", tiktok: "https://www.tiktok.com/@zoemrt?lang=fr",
    ig: { ok: "2027-01-01T05:00:00Z", feed: [1, 2, 3, 4, 5].map((j) => ({ at: `2026-12-0${j}T10:00:00Z`, type: "VIDEO", views: 1000 * j, caption: `Vidéo ${j}` })) },
  };
  const vide = { nom: "Zoé", memoire: [], collabs: [], briefs: [], taches: [], rdv: [], echanges: [] };
  it("l'adresse Instagram vient du compte Instagram, pas du @ de la fiche", () => {
    const t = texteDossierCreateur({ ...vide, fiche, posts: derniersPosts(fiche) });
    expect(t).toContain("https://www.instagram.com/zoemrt_ · TikTok https://www.tiktok.com/@zoemrt");
    expect(t).toContain("DÉJÀ PUBLIÉS");
    expect(t).toContain("Vidéo 5");
    expect(t).not.toContain("Vidéo 1");
    expect(t.indexOf("Vidéo 5")).toBeLessThan(t.indexOf("Vidéo 4"));
  });
  it("aucun relevé : dit, sans rien inventer", () => {
    expect(derniersPosts({})).toEqual([]);
    expect(texteDossierCreateur({ ...vide, fiche: {}, posts: [] })).toContain("Aucun relevé par l'app.");
  });
});

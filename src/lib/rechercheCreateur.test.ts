import { describe, expect, it } from "vitest";
import { correspond, rechercheCreateur, type SourcesRecherche } from "./rechercheCreateur";

const s: SourcesRecherche = {
  collabs: [
    { id: "1", brand: "Maison Alba", title: "Reel de rentrée", deliverables: "1 Reel", done: true, objet: "b1" },
    { id: "2", brand: "Maison Alba", title: null, deliverables: "3 stories", done: false, objet: "c2" },
  ],
  taches: [{ id: "t1", text: "Filmer la séance Alba", due: "2027-01-04", done: false }],
  rdvs: [{ id: "e1", title: "Point Maison Alba", date: "2027-01-03", time: "11:00" }],
  documents: [{ id: "d1", name: "Contrat Maison Alba", created_at: "2026-12-01T10:00:00Z" }],
  factures: [{ ref: "TTP-038", party: "Maison Alba", date: "2026-12-02" }],
  idees: [{ id: "i1", text: "Un vlog d'échauffement" }],
  cadeaux: [{ id: "g1", brand: "Orizon", product: "Gourde" }],
};

describe("rechercheCreateur", () => {
  it("range par sorte, ce qui est en cours d'abord", () => {
    const r = rechercheCreateur("alba", s);
    expect(r.map((x) => x.sorte)).toEqual(["collab", "collab", "tache", "rdv", "document", "facture"]);
    expect(r[0].id).toBe("2");
  });
  it("chaque ligne ouvre l'objet lui-même", () => {
    const r = rechercheCreateur("alba", s);
    expect(r[0].lien).toBe("/?open=cs-tab&tab=missions&item=c2");
    expect(r.find((x) => x.sorte === "tache")?.lien).toBe("/?open=cs-tab&tab=todo&item=t1");
    expect(r.find((x) => x.sorte === "facture")?.lien).toBe("/?open=cs-tab&tab=gains");
  });
  it("ignore accents et majuscules, et demande tous les mots", () => {
    expect(rechercheCreateur("ECHAUFFEMENT", s)[0]?.id).toBe("i1");
    expect(correspond("alba contrat", "Contrat Maison Alba")).toBe(true);
    expect(correspond("alba devis", "Contrat Maison Alba")).toBe(false);
  });
  it("rien avant deux lettres, au plus cinq lignes par sorte", () => {
    expect(rechercheCreateur("a", s)).toEqual([]);
    const taches = Array.from({ length: 9 }, (_, i) => ({ id: `t${i}`, text: `Filmer ${i}`, done: false }));
    expect(rechercheCreateur("filmer", { ...s, taches })).toHaveLength(5);
  });
});

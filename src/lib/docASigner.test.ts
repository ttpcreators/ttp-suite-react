import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { accueillirDocuments, prendreASigner, type Demande, dejaSigne } from "./docASigner";

/** Un champ « fichier » et une page réduits à ce que `prendreASigner` utilise. */
type Champ = { type: string; accept: string; hidden: boolean; files: File[]; dansLaPageAuClic: boolean; onchange?: () => void; oncancel?: () => void; click: () => void; remove: () => void };
let page: Champ[] = [];
let champs: Champ[] = [];
let demandes: Demande[] = [];
let partir = () => {};

beforeEach(() => {
  page = [];
  champs = [];
  demandes = [];
  vi.stubGlobal("document", {
    createElement: () => {
      const c: Champ = {
        type: "", accept: "", hidden: false, files: [], dansLaPageAuClic: false,
        click: () => { c.dansLaPageAuClic = page.includes(c); },
        remove: () => { page = page.filter((x) => x !== c); },
      };
      champs.push(c);
      return c;
    },
    body: { append: (c: Champ) => void page.push(c) },
  });
  partir = accueillirDocuments((d) => void demandes.push(d));
});
afterEach(() => {
  partir();
  vi.unstubAllGlobals();
});

describe("prendreASigner", () => {
  it("garde le champ dans la page pendant le choix, sinon l'iPhone perd le fichier", () => {
    prendreASigner("application/pdf");
    expect(champs[0]).toMatchObject({ type: "file", accept: "application/pdf", hidden: true, dansLaPageAuClic: true });
    expect(page).toHaveLength(1);
  });

  it("ouvre la signature avec le fichier choisi, puis enlève le champ", async () => {
    prendreASigner("application/pdf");
    const fichier = new File(["%PDF"], "Contrat.pdf", { type: "application/pdf" });
    champs[0].files = [fichier];
    champs[0].onchange?.();
    expect(demandes).toHaveLength(1);
    const d = demandes[0];
    expect(d.quoi === "signer" && d.doc.nom).toBe("Contrat.pdf");
    expect(d.quoi === "signer" && (await d.doc.lire())).toBe(fichier);
    expect(page).toHaveLength(0);
  });

  it("ne laisse rien dans la page quand on annule ou qu'on recommence", () => {
    prendreASigner("image/*");
    champs[0].oncancel?.();
    expect(page).toHaveLength(0);
    prendreASigner("image/*");
    prendreASigner("application/pdf");
    expect(page).toEqual([champs[2]]);
    expect(demandes).toHaveLength(0);
  });
});

describe("dejaSigne", () => {
  const contrat = { name: "Contrat TTP-2026-001 - Maison Alba x Léna", path: "1798656697595-contrat.pdf", created_at: "2026-12-30T18:47:49Z" };
  const signe = { name: "Contrat TTP-2026-001 - Maison Alba x Léna (signé)", path: "creator-uploads/u1/1798656802928-contrat-signe-.pdf", created_at: "2026-12-30T18:53:23Z" };
  it("ne propose plus « Signer » quand la version signée est là", () => {
    expect(dejaSigne(contrat, [contrat])).toBe(false);
    expect(dejaSigne(contrat, [signe, contrat])).toBe(true);
    expect(dejaSigne({ ...contrat, name: "Autre contrat" }, [signe])).toBe(false);
  });
  it("le propose de nouveau quand le contrat a changé depuis", () => {
    expect(dejaSigne({ ...contrat, path: "contracts/lena-1798656900000.html" }, [signe])).toBe(false);
  });
  it("ne confond pas deux contrats du même nom : la copie signée dit d'où elle vient", () => {
    const [un, deux] = ["11111111-aaaa-4bbb-8ccc-000000000001", "22222222-aaaa-4bbb-8ccc-000000000002"];
    const copie = { ...signe, path: `creator-uploads/u1/1798656802928-de-${un}-contrat-signe-.pdf` };
    expect(dejaSigne({ ...contrat, id: un }, [copie])).toBe(true);
    expect(dejaSigne({ ...contrat, id: deux }, [copie])).toBe(false);
  });
  it("se rabat sur la date d'ajout sans heure dans le nom du fichier", () => {
    expect(dejaSigne({ ...contrat, path: "contrat.pdf" }, [{ ...signe, path: null }])).toBe(true);
    expect(dejaSigne({ ...contrat, path: "contrat.pdf", created_at: "2026-12-31T08:00:00Z" }, [{ ...signe, path: null }])).toBe(false);
  });
});

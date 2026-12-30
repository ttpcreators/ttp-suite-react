import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { accueillirDocuments, prendreASigner, type Demande } from "./docASigner";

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

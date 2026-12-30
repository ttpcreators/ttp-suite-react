import { describe, expect, it } from "vitest";
import { contenusRecus, genreDe, lireTransmis, nomLisible, type DocDepot } from "./contenusRecus";

const doc = (o: Partial<DocDepot>): DocDepot => ({ id: "d", type: "contenu", name: "Contenu Nova · video.mp4", path: "creator-uploads/lea/video.mp4", creator: "Léa Martin", collab_id: null, created_at: "2026-12-10T10:00:00Z", ...o });
const collab = { id: "c1", brand: "Nova", creator: "Léa Martin", step: 4 };

describe("contenusRecus", () => {
  it("garde les dépôts du créateur pour cette collab, sans les factures", () => {
    const r = contenusRecus(
      [
        doc({ id: "1" }),
        doc({ id: "2", collab_id: "c1", name: "Stats · capture.png", type: "stats", path: "creator-uploads/lea/capture.png" }),
        doc({ id: "3", collab_id: "autre" }),
        doc({ id: "4", name: "Contenu Kiwi · v.mp4" }),
        doc({ id: "5", type: "facture", collab_id: "c1" }),
        doc({ id: "6", creator: "Sam" }),
        doc({ id: "7", path: "agence/v.mp4", collab_id: "c1" }),
      ],
      collab,
    );
    expect(r.map((x) => x.id).sort()).toEqual(["1", "2"]);
  });

  it("état : noté dans le blob, ou déduit de l'étape 5 pour un contenu plus ancien", () => {
    const docs = [doc({ id: "1", created_at: "2026-12-01T10:00:00Z" }), doc({ id: "2", created_at: "2026-12-12T10:00:00Z" }), doc({ id: "3", created_at: "2026-12-13T10:00:00Z" })];
    const r = contenusRecus(docs, { ...collab, step: 5 }, { "3": { at: "2026-12-14T09:00:00Z", par: "Marc" } }, "2026-12-05T10:00:00Z");
    const par = Object.fromEntries(r.map((x) => [x.id, x.transmis]));
    expect(par["1"]).toMatchObject({ etape: true });
    expect(par["2"]).toBeNull();
    expect(par["3"]).toEqual({ at: "2026-12-14T09:00:00Z", par: "Marc" });
  });
});

describe("genreDe et nomLisible", () => {
  it("vidéo, stats, document ; lien et mail", () => {
    expect(genreDe(doc({}))).toBe("video");
    expect(genreDe(doc({ type: "stats", name: "Stats" }))).toBe("stats");
    expect(genreDe(doc({ name: "Contrat.pdf", path: "creator-uploads/lea/c.pdf", type: "autre" }))).toBe("document");
    expect(nomLisible(doc({}))).toBe("video.mp4");
    expect(nomLisible(doc({ path: "creator-uploads/lea/contenu-lien-1.txt" }))).toBe("Lien envoyé");
  });
});

describe("lireTransmis", () => {
  it("ignore ce qui est illisible", () => {
    expect(lireTransmis({ a: { at: "x", par: "Marc" }, b: 3, c: { par: "x" } })).toEqual({ a: { at: "x", par: "Marc" } });
    expect(lireTransmis(null)).toEqual({});
  });
});

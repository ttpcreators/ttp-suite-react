import { describe, expect, it } from "vitest";
import { ACTION_KIT, capturable, capturesALire, detailKit, part, remplirKit, tranche, type Lecture } from "./capturesStats.ts";
import { placeCapture, poserCapture } from "./alfredPont.ts";
import { enBase64 } from "./piecesJointes.ts";

const KIT = {
  bio: "Coach à Lyon", rates: [{ label: "Reel", price: "800" }], brands: [{ name: "Nova" }],
  audience: { gender: { femmes: "60", hommes: "40" }, pays: [{ label: "France", pct: "50" }], formats: [{ label: "Réels", pct: "80" }] },
  platforms: [{ key: "instagram", followers: "40000", avgViews: "9000" }, { key: "tiktok", followers: "12000" }],
};
const lire = (o: Partial<Lecture>) => remplirKit(KIT, { date: "2026-12-26", aujourdhui: "2026-12-27", reseaux: [], ...o });
const bon = (o: Partial<Lecture>) => { const r = lire(o); if ("erreurs" in r) throw new Error(r.erreurs.join(" | ")); return r; };
const faux = (o: Partial<Lecture>) => { const r = lire(o); return "erreurs" in r ? r.erreurs.join(" | ") : "accepté"; };
const IG = { plateforme: "instagram", periode_jours: 30, abonnes: "42,5k", vues_30j: "1,2M", comptes_touches_30j: "310 000", likes_30j: "50 000", commentaires_30j: "1 000", partages_30j: 5000, enregistrements_30j: "4000" };

describe("remplir le media kit d'après des captures", () => {
  it("range chaque chiffre dans sa case, calcule l'engagement, et ne touche à rien d'autre", () => {
    const r = bon({ reseaux: [IG] });
    const [ig, tt] = r.mediakit.platforms as Record<string, unknown>[];
    expect(ig).toEqual({ key: "instagram", followers: "42500", avgViews: "9000", views30j: "1200000", impressions30j: "310000", er: "5,00%" });
    expect(tt).toEqual(KIT.platforms[1]);
    expect([r.mediakit.bio, r.mediakit.rates, r.mediakit.brands, r.mediakit.audience]).toEqual([KIT.bio, KIT.rates, KIT.brands, KIT.audience]);
    expect(r.mesures).toEqual([{ reseau: "instagram", er: 5, abonnes: 42500 }]);
    expect(r.changements[0]).toBe("Instagram, abonnés : 40000 → 42500");
    expect(KIT.platforms[0].followers).toBe("40000");
    // Relancé avec le kit rempli : plus rien ne change.
    const encore = remplirKit(r.mediakit, { date: "2026-12-26", aujourdhui: "2026-12-27", reseaux: [IG] });
    expect("erreurs" in encore ? encore.erreurs : encore.changements).toEqual([]);
  });
  it("ajoute un réseau absent du kit, avec ses propres cases", () => {
    const r = bon({ reseaux: [{ plateforme: "snapchat", periode_jours: 28, abonnes: 900, vues_30j: 5000, comptes_touches_30j: 700 }] });
    expect((r.mediakit.platforms as unknown[])[2]).toEqual({ key: "snapchat", followers: "900", views30j: "5000", reach: "700" });
  });
  it("remplit l'audience du réseau principal, au format du kit", () => {
    const r = bon({
      estPrincipal: (x) => x === "instagram",
      audience: { plateforme: "instagram", femmes: "72,8 %", hommes: "27.2", ages: [{ nom: "25 – 34 ans", pct: "42,2" }, { nom: "18-24", pct: "35,2%" }], pays: [{ nom: "Belgique", pct: 4 }, { nom: "France", pct: "72,5" }], villes: ["a", "b", "c", "d", "e", "f"].map((nom, i) => ({ nom, pct: 6 - i })) },
    });
    const a = r.mediakit.audience as Record<string, unknown>;
    expect(a.gender).toEqual({ femmes: "72,8", hommes: "27,2" });
    expect(a.age).toEqual([{ label: "18-24", pct: "35,2" }, { label: "25-34", pct: "42,2" }]);
    expect(a.pays).toEqual([{ name: "France", pct: "72,5" }, { name: "Belgique", pct: "4" }]);
    expect(a.villes).toHaveLength(5);
    expect(a.formats).toEqual(KIT.audience.formats);
    expect((r.mediakit.platforms as Record<string, unknown>[])[0].ageBracket).toBe("25-34");
  });
  it("un seul chiffre douteux : rien n'est rangé, et la raison est dite", () => {
    expect(faux({ reseaux: [{ ...IG, periode_jours: 7 }] })).toMatch(/7 jours/);
    expect(faux({ reseaux: [{ plateforme: "instagram", vues_30j: 10 }] })).toMatch(/periode_jours/);
    expect(faux({ reseaux: [{ plateforme: "instagram", abonnes: "beaucoup" }] })).toMatch(/illisible/);
    expect(faux({ reseaux: [{ plateforme: "instagram", likes_total: 10 }] })).toMatch(/pas de case/);
    expect(faux({ reseaux: [{ plateforme: "instagram", periode_jours: 30, likes_30j: 10 }] })).toMatch(/vues_30j/);
    expect(faux({ reseaux: [{ plateforme: "instagram", periode_jours: 30, vues_30j: 100, likes_30j: 90 }] })).toMatch(/impossible/);
    expect(faux({ reseaux: [{ plateforme: "constructor", abonnes: 1 }] })).toMatch(/Réseau inconnu/);
    expect(faux({ reseaux: [IG, IG] })).toMatch(/deux fois/);
    expect(faux({})).toMatch(/Rien à ranger/);
    const a = (o: object) => faux({ audience: { plateforme: "instagram", ...o } });
    expect(a({ femmes: 70, hommes: 60 })).toMatch(/100 %/);
    expect(a({ femmes: 70 })).toMatch(/100 %/);
    expect(a({ ages: [{ nom: "jeunes", pct: 10 }] })).toMatch(/illisible/);
    expect(a({ pays: [{ nom: "France", pct: 80 }, { nom: "Italie", pct: 40 }] })).toMatch(/120 %/);
    expect(a({ pays: [{ nom: "France", pct: 40 }, { nom: "france", pct: 40 }] })).toMatch(/deux fois/);
  });
  it("la capture d'un autre compte est repérée ; Marc peut confirmer un vrai bond", () => {
    const o = { reseaux: [{ plateforme: "instagram", abonnes: 5900 }], abonnesReels: { instagram: 40100 } };
    expect(faux(o)).toMatch(/quelqu'un d'autre/);
    expect(bon({ ...o, confirme: true }).changements).toEqual(["Instagram, abonnés : 40000 → 5900"]);
  });
  it("l'audience d'un réseau secondaire ne remplace pas celle du kit", () => {
    expect(faux({ audience: { plateforme: "tiktok", femmes: 50, hommes: 50 }, estPrincipal: (x) => x === "instagram" })).toMatch(/réseau principal/);
  });
  it("une capture trop vieille, future ou sans date est refusée", () => {
    for (const date of ["2026-10-01", "2026-12-29", "hier", ""]) expect(faux({ date, reseaux: [IG] })).not.toBe("accepté");
  });
  it("lit les pourcentages et les tranches d'âge", () => {
    expect([part("14,7 %"), part(4), part("120"), part("x"), part("")]).toEqual([14.7, 4, null, null, null]);
    expect([tranche("65+"), tranche("35 - 44 ans"), tranche("adultes")]).toEqual(["65+", "35-44", null]);
  });
});

describe("les captures déposées dans l'app", () => {
  const T = Date.parse("2026-12-27T12:00:00Z");
  const doc = (o: object = {}) => ({ id: "d1", creator: "LÉA EXEMPLE", name: "Stats · Léa Exemple · 20 déc.", path: "creator-uploads/u1/stats-1-0.png", created_at: "2026-12-20T10:00:00Z", collab_id: null, ...o });
  const trace = (cree_le: string, action = ACTION_KIT) => ({ action, detail: detailKit("Léa Exemple", "Instagram", "20/12", "app"), cree_le });
  it("attendent jusqu'à ce que le kit soit rempli ou la capture écartée", () => {
    expect(capturesALire([doc()], [], T).get("lea exemple")).toHaveLength(1);
    expect(capturesALire([doc()], [trace("2026-12-21T10:00:00Z")], T).size).toBe(0);
    expect(capturesALire([doc()], [trace("2026-12-21T10:00:00Z", "captures_ecartees")], T).size).toBe(0);
    expect(capturesALire([doc()], [trace("2026-12-19T10:00:00Z")], T).size).toBe(1);
    expect(capturesALire([doc()], [trace("2026-12-21T10:00:00Z", "deal_ouvert")], T).size).toBe(1);
  });
  it("sans celles d'un post, d'une collab, trop vieilles ou rangées par l'agence", () => {
    expect(capturesALire([doc({ collab_id: "c1" }), doc({ name: "Stats Nova · 20 déc." }), doc({ created_at: "2026-10-01T10:00:00Z" }), doc({ path: "alfred/x.png" })], [], T).size).toBe(0);
  });
  it("le pont ne donne que ces fichiers là", () => {
    expect(capturable("creator-uploads/u1/stats-1-0.png")).toBe(true);
    for (const p of ["creator-uploads/u1/facture-1.pdf", "creator-uploads/u1/../x/stats-1.png", "contracts/stats-1.pdf", null]) expect(capturable(p)).toBe(false);
  });
  it("les captures affichées sur la page se remplacent à leur place", () => {
    expect([placeCapture("capture-1"), placeCapture("capture-7"), placeCapture("hero")]).toEqual([0, null, null]);
    expect(poserCapture(["a", "b"], 1, "n")).toEqual({ liste: ["a", "n"], avant: "b" });
    expect(poserCapture(null, 4, "n")).toEqual({ liste: ["n"], avant: null });
    expect(poserCapture(["a", "b"], 0, null)).toEqual({ liste: ["b"], avant: "a" });
  });
  it("un fichier de plusieurs tranches passe en base64", () => {
    const o = Uint8Array.from({ length: 20_000 }, (_, i) => i % 256);
    expect(Buffer.from(enBase64(o.buffer), "base64").equals(Buffer.from(o))).toBe(true);
  });
});

import { publicDeCapture } from "./capturesStats.ts";

describe("le public d'une capture, pour les pages de vente", () => {
  it("garde les tranches et les villes d'une capture Instagram", () => {
    const p = publicDeCapture({ plateforme: "instagram", ages: [{ nom: "18-24", pct: 40 }, { nom: "25-34", pct: 35 }], villes: [{ nom: "Paris", pct: 12 }], femmes: 70, hommes: 30 });
    expect(p?.ages.length).toBe(2);
    expect(p).toMatchObject({ femmes: 70, hommes: 30 });
  });
  it("rien pour un autre réseau, ni sans âge ni ville", () => {
    expect(publicDeCapture({ plateforme: "tiktok", ages: [{ nom: "18-24", pct: 40 }] })).toBeNull();
    expect(publicDeCapture({ plateforme: "instagram", femmes: 70 })).toBeNull();
  });
});

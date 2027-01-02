import { describe, expect, it } from "vitest";
import { archivesAEffacer, archiveSure, autreMac, joursAEffacer, lireMemoire, machineSure, memoireMaigre, nomSur, type EtatSauvegarde } from "./sauvegardeAgent.ts";

const MAC = "1f2e3d4c-aaaa", AUTRE = "9a8b7c6d-bbbb";
const paquet = (o: Record<string, unknown> = {}) => JSON.stringify({
  v: 1, le: "2027-01-02T20:10:00Z", machine: MAC, mac: "iMac", reglages: ["ALFRED_CHROME", "pas un réglage"],
  fichiers: [{ nom: "etat/memoire.md", modifie: 1_700_000_000_000, contenu: "- Nova : en négociation" }], ...o,
});

describe("ce qui entre dans la sauvegarde", () => {
  it("la mémoire d'Alfred seulement, jamais un chemin qui sort ni les clés", () => {
    for (const n of ["REDACTION.md", "etat/memoire.md", "etat/whatsapp/léa-martin.md", "etat/cartes/nova.md", "etat/examen/pieges.md", "etat/reglages.json", "etat/scores.log", "etat/dernier-passage", "etat/derniere-revue-tarifs"]) expect(nomSur(n), n).toBe(true);
    for (const n of ["config.env", "etat/../config.env", "../etat/memoire.md", "/etat/memoire.md", "etat/.secret.md", "etat/a\\b.md", "etat/photo.png", "etat/a/b/c/d.md", "CLAUDE.md", "", null, "etat/a\nb.md"]) expect(nomSur(n), String(n)).toBe(false);
  });
  it("un paquet se contrôle avant d'être rangé", () => {
    const bon = lireMemoire(paquet());
    expect("memoire" in bon && bon.memoire.fichiers[0].nom).toBe("etat/memoire.md");
    // Des noms de réglages seulement, jamais autre chose.
    expect("memoire" in bon && bon.memoire.reglages).toEqual(["ALFRED_CHROME"]);
    expect(lireMemoire("pas du json")).toEqual({ erreur: "paquet illisible" });
    for (const mauvais of [{ machine: "x" }, { le: "hier" }, { v: 2 }, { fichiers: [] }, { fichiers: [{ nom: "config.env", modifie: 1, contenu: "x" }] }, { fichiers: [{ nom: "etat/a.md", modifie: 0, contenu: "x" }] }]) expect("erreur" in lireMemoire(paquet(mauvais)), JSON.stringify(mauvais)).toBe(true);
    const f = { nom: "etat/a.md", modifie: 1, contenu: "x" };
    expect("erreur" in lireMemoire(paquet({ fichiers: [f, f] }))).toBe(true);
  });
  it("les archives : une conversation ou un suivi, par mois", () => {
    expect(archiveSure("conversation-2027-01.md")).toBe(true);
    for (const n of ["../x.md", "conversation.md", "memoire-2027-01.md", "conversation-2027-01.md.gz"]) expect(archiveSure(n)).toBe(false);
    expect(machineSure(MAC)).toBe(true);
    expect(machineSure("../../x")).toBe(false);
  });
});

describe("deux Mac ne s'effacent pas l'un l'autre", () => {
  const etat: EtatSauvegarde = { le: "2027-01-02T20:00:00Z", machine: AUTRE, mac: "MacBook", fichiers: 80, octets: 1 };
  it("un Mac neuf, ou revenu après un relais, reprend d'abord la dernière mémoire", () => {
    expect(autreMac(etat, MAC, null)).toBe(true);
    expect(autreMac(etat, MAC, "2027-01-01T08:00:00Z")).toBe(true);
  });
  it("le même Mac, ou celui qui l'a déjà reprise, sauvegarde normalement", () => {
    expect(autreMac(etat, AUTRE, null)).toBe(false);
    expect(autreMac(etat, MAC, "2027-01-02T20:00:00Z")).toBe(false);
    expect(autreMac(null, MAC, null)).toBe(false);
  });
  it("un dossier vidé par accident ne remplace pas une vraie mémoire", () => {
    expect(memoireMaigre(etat, 12)).toBe(true);
    expect(memoireMaigre(etat, 60)).toBe(false);
    expect(memoireMaigre({ ...etat, fichiers: 6 }, 2)).toBe(false);
    expect(memoireMaigre(null, 1)).toBe(false);
  });
});

describe("les copies gardées", () => {
  it("30 jours, puis la première de chaque mois pendant un an", () => {
    const jours = ["2025-11-01", "2026-03-04", "2026-03-20", "2026-11-02", "2026-11-28", "2026-12-20", "2027-01-02", "x"];
    expect(joursAEffacer(jours, "2027-01-02")).toEqual(["2025-11-01", "2026-03-20", "2026-11-28"]);
  });
  it("les vieilles conversations, un an", () => {
    expect(archivesAEffacer(["conversation-2025-12.md.gz", "suivi-2026-01.md.gz", "conversation-2027-01.md.gz", "autre.gz"], "2027-01-02")).toEqual(["conversation-2025-12.md.gz"]);
  });
});

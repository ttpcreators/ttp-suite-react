import { describe, expect, it } from "vitest";
import {
  CLE_ENVOI_INTERROMPU,
  GARDE_REPRISE_MS,
  SILENCE_MS,
  adresseSure,
  decisionReprise,
  ecrireEnvoiInterrompu,
  garderEnvoi,
  lireEnvoiInterrompu,
  lireGarde,
  memeFichier,
  oublierEnvoi,
  placerReprise,
  type Appareil,
  type EnvoiInterrompu,
} from "./envoiInterrompu";

const ENDPOINT = "https://projet-test.supabase.co/storage/v1/upload/resumable";
const T0 = 1_800_000_000_000;
const rec = (over: Partial<EnvoiInterrompu> = {}): EnvoiInterrompu => ({
  v: 1,
  uid: "u1",
  marque: "Marque Test",
  collab: "c1",
  nom: "IMG_0001.MOV",
  taille: 20_000_000,
  modifie: 1_700_000_000_000,
  chemin: "creator-uploads/u1/contenu-1-0.mov",
  url: `${ENDPOINT}/abc`,
  debut: T0,
  vu: T0,
  onglet: "ancien",
  ...over,
});
const ctx = (over: Partial<Parameters<typeof decisionReprise>[1]> = {}) => ({ uid: "u1", maintenant: T0 + 60_000, onglet: "nouveau", endpoint: ENDPOINT, ...over });

function fauxAppareil(): Appareil & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

describe("lireEnvoiInterrompu / ecrireEnvoiInterrompu", () => {
  it("relit ce qui a été gardé, et seulement les champs connus", () => {
    const e = rec();
    const brut = ecrireEnvoiInterrompu({ ...e, jeton: "secret" } as EnvoiInterrompu);
    expect(brut).not.toContain("secret");
    expect(lireEnvoiInterrompu(brut)).toEqual(e);
  });

  it("rien d'abîmé n'est deviné", () => {
    expect(lireEnvoiInterrompu(null)).toBeNull();
    expect(lireEnvoiInterrompu("pas du json")).toBeNull();
    expect(lireEnvoiInterrompu("42")).toBeNull();
    expect(lireEnvoiInterrompu(JSON.stringify({ ...rec(), v: 2 }))).toBeNull();
    expect(lireEnvoiInterrompu(JSON.stringify({ ...rec(), taille: "20" }))).toBeNull();
    expect(lireEnvoiInterrompu(JSON.stringify({ ...rec(), url: "" }))).toBeNull();
    expect(lireEnvoiInterrompu(JSON.stringify({ ...rec(), collab: 3 }))).toBeNull();
    expect(lireEnvoiInterrompu(JSON.stringify({ ...rec(), collab: null }))?.collab).toBeNull();
  });
});

describe("adresseSure (le jeton part vers cette adresse)", () => {
  it("https vers le stockage du projet", () => {
    expect(adresseSure(`${ENDPOINT}/abc`, ENDPOINT)).toBe(true);
    expect(adresseSure("https://projet-test.storage.supabase.co/storage/v1/upload/resumable/abc", ENDPOINT)).toBe(true);
  });
  it("jamais en http, ailleurs, ou avec des identifiants dans l'adresse", () => {
    expect(adresseSure("http://projet-test.supabase.co/storage/v1/upload/resumable/abc", ENDPOINT)).toBe(false);
    expect(adresseSure("https://exemple.test/abc", ENDPOINT)).toBe(false);
    expect(adresseSure("https://supabase.co.exemple.test/abc", ENDPOINT)).toBe(false);
    expect(adresseSure("https://a:b@projet-test.supabase.co/abc", ENDPOINT)).toBe(false);
    expect(adresseSure("pas une adresse", ENDPOINT)).toBe(false);
  });
});

describe("decisionReprise", () => {
  it("app rouverte : propose de reprendre", () => {
    expect(decisionReprise(rec(), ctx())).toEqual({ action: "montrer" });
  });

  it("rien tant que la session n'est pas connue, ni sans envoi gardé", () => {
    expect(decisionReprise(rec(), ctx({ uid: null }))).toEqual({ action: "rien" });
    expect(decisionReprise(null, ctx())).toEqual({ action: "rien" });
  });

  it("efface : autre compte, chemin hors de son dossier, adresse douteuse", () => {
    expect(decisionReprise(rec(), ctx({ uid: "u2" }))).toEqual({ action: "effacer" });
    expect(decisionReprise(rec({ chemin: "creator-uploads/u2/x.mov" }), ctx())).toEqual({ action: "effacer" });
    expect(decisionReprise(rec({ url: "https://exemple.test/abc" }), ctx())).toEqual({ action: "effacer" });
  });

  it("efface au bout de 24 h (Supabase ne garde plus l'envoi), ou si l'horloge est incohérente", () => {
    expect(decisionReprise(rec(), ctx({ maintenant: T0 + GARDE_REPRISE_MS - 1 }))).toEqual({ action: "montrer" });
    expect(decisionReprise(rec(), ctx({ maintenant: T0 + GARDE_REPRISE_MS }))).toEqual({ action: "effacer" });
    expect(decisionReprise(rec(), ctx({ maintenant: T0 - GARDE_REPRISE_MS - 1 }))).toEqual({ action: "effacer" });
  });

  it("l'envoi de cet onglet n'est pas « interrompu »", () => {
    expect(decisionReprise(rec({ onglet: "nouveau" }), ctx())).toEqual({ action: "rien" });
  });

  it("un autre onglet envoie encore (signe de vie récent) : on attend avant de le dire interrompu", () => {
    expect(decisionReprise(rec({ vu: T0 + 55_000 }), ctx())).toEqual({ action: "attendre", ms: SILENCE_MS - 5_000 });
    expect(decisionReprise(rec({ vu: T0 + 60_000 - SILENCE_MS }), ctx())).toEqual({ action: "montrer" });
  });
});

describe("memeFichier et placerReprise", () => {
  const f = (name: string, size = 20_000_000, lastModified = 1_700_000_000_000) => ({ name, size, lastModified });

  it("même nom, même taille, même date de modification", () => {
    expect(memeFichier(rec(), f("IMG_0001.MOV"))).toBe(true);
    expect(memeFichier(rec(), f("IMG_0002.MOV"))).toBe(false);
    expect(memeFichier(rec(), f("IMG_0001.MOV", 20_000_001))).toBe(false);
    expect(memeFichier(rec(), f("IMG_0001.MOV", 20_000_000, 1_700_000_000_001))).toBe(false);
  });

  it("le fichier interrompu passe en tête, les autres suivent dans leur ordre", () => {
    const r = placerReprise([f("a.mov"), f("IMG_0001.MOV"), f("b.mov")], rec());
    expect(r.repris).toBe(true);
    expect(r.files.map((x) => x.name)).toEqual(["IMG_0001.MOV", "a.mov", "b.mov"]);
  });

  it("autre fichier : tout repart du début, dans l'ordre choisi", () => {
    const r = placerReprise([f("a.mov"), f("b.mov")], rec());
    expect(r.repris).toBe(false);
    expect(r.files.map((x) => x.name)).toEqual(["a.mov", "b.mov"]);
  });
});

describe("appareil", () => {
  it("garde, relit puis oublie, sous une seule clé", () => {
    const st = fauxAppareil();
    garderEnvoi(rec(), st);
    expect([...st.data.keys()]).toEqual([CLE_ENVOI_INTERROMPU]);
    expect(lireGarde(st)).toEqual(rec());
    oublierEnvoi(st);
    expect(lireGarde(st)).toBeNull();
  });

  it("stockage bloqué : rien ne plante", () => {
    const casse: Appareil = {
      getItem: () => {
        throw new Error("bloqué");
      },
      setItem: () => {
        throw new Error("plein");
      },
      removeItem: () => {
        throw new Error("bloqué");
      },
    };
    expect(() => garderEnvoi(rec(), casse)).not.toThrow();
    expect(lireGarde(casse)).toBeNull();
    expect(() => oublierEnvoi(casse)).not.toThrow();
    expect(lireGarde(null)).toBeNull();
  });
});

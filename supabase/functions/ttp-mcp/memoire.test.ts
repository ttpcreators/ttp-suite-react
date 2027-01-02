// La mémoire d'Alfred, lue depuis l'appli Claude d'un téléphone : pour Marc seul, sans son Mac.
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { MEMOIRE_TOOLS } from "./memoire.ts";

const FICHIERS = [
  { nom: "etat/memoire.md", modifie: 1, contenu: "- Nova : en négociation\n- Kora : budget en mars" },
  { nom: "etat/marques/nova.md", modifie: 1, contenu: "# Nova\npaie à 30 jours" },
  { nom: "etat/suivi.json", modifie: 1, contenu: '{"kora":1}' },
];
const paquet = (fichiers: unknown) => new Uint8Array(gzipSync(JSON.stringify({ v: 1, le: "2027-01-04T10:00:00Z", machine: "aaaaaaaaaaaaaaaaaaaaaaaa", mac: "iMac", reglages: [], fichiers })));
function monter(nom = "Marc Exemple", vide = false) {
  const coffre: Record<string, Uint8Array> = vide ? {} : {
    "alfred/memoire/derniere.json.gz": paquet(FICHIERS),
    "alfred/memoire/jours/2027-01-02.json.gz": paquet([{ nom: "etat/memoire.md", modifie: 1, contenu: "- Nova : premier mail" }]),
    "alfred/memoire/archives/conversation-2026-12.md.gz": new Uint8Array(gzipSync("### Marc\nKora, c'est la cousine de Nora\n")),
  };
  const lus: string[] = [];
  const sb = {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { display_name: nom } }) }) }) }),
    storage: { from: () => ({
      download: async (c: string) => (lus.push(c), coffre[c] ? { data: new Blob([coffre[c] as BlobPart]), error: null } : { data: null, error: { message: "Object not found" } }),
      list: async (d: string) => ({ data: Object.keys(coffre).filter((k) => k.startsWith(`${d}/`)).map((k) => ({ name: k.slice(d.length + 1) })), error: null }),
    }) },
  } as never;
  return { lus, lire: (a: Record<string, unknown> = {}) => MEMOIRE_TOOLS[0].run(sb, { founder: true, userId: "u1" } as never, a) };
}

describe("lire_sauvegarde", () => {
  it("un autre compte que celui de Marc : refusé, sans rien lire", async () => {
    const m = monter("Gianni Exemple");
    expect((await m.lire()).isError).toBe(true);
    expect(m.lus).toEqual([]);
  });
  it("la liste, une fiche par son nom court, la version d'un autre jour", async () => {
    const m = monter();
    const liste = (await m.lire()).text;
    expect(liste).toContain("depuis iMac : 3 fiches");
    expect(liste).toContain("- etat/marques/nova.md");
    expect(liste).toContain("Autres jours : 2027-01-02.");
    expect(liste).toContain("conversation-2026-12.md");
    expect((await m.lire({ nom: "Nova" })).text).toBe("# Nova\npaie à 30 jours");
    expect((await m.lire({ nom: "etat/memoire.md", jour: "2027-01-02" })).text).toBe("- Nova : premier mail");
    expect((await m.lire({ nom: "conversation-2026-12.md" })).text).toContain("la cousine de Nora");
  });
  it("cherche partout, même dans les vieilles conversations, sans les réglages techniques", async () => {
    const t = (await monter().lire({ cherche: "kora" })).text;
    expect(t.split("\n")).toEqual(["- etat/memoire.md : - Kora : budget en mars", "- conversation-2026-12.md : Kora, c'est la cousine de Nora"]);
    expect((await monter().lire({ cherche: "négociation nova" })).text).toBe("- etat/memoire.md : - Nova : en négociation");
    expect((await monter().lire({ cherche: "filaya" })).text).toContain("Rien sur « filaya »");
  });
  it("ce qui n'existe pas se dit ; un chemin inventé n'ouvre rien d'autre", async () => {
    const m = monter();
    for (const a of [{ jour: "hier" }, { jour: "2026-01-01" }, { nom: "../../config.env" }, { nom: "conversation-2020-01.md" }]) expect((await m.lire(a)).isError, JSON.stringify(a)).toBe(true);
    expect(m.lus.every((c) => c.startsWith("alfred/memoire/"))).toBe(true);
    expect((await monter("Marc", true).lire()).text).toContain("Aucune sauvegarde");
  });
});

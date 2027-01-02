import { describe, expect, it } from "vitest";
import { blocDm, compteIg, jourValide, ligneRegle, plier, preparerDms, regleActive, reglesPour, texteEntier, trierDms, type Dm, type Regle } from "./memoireAgence.ts";

// Données fictives (dépôt public : aucune vraie personne ni vraie marque cliente).
const regle = (o: Partial<Regle>): Regle => ({
  id: "00000000-aaaa-bbbb-cccc-000000000001", portee: "agence", cible: null, sujet: "Sujet", regle: "Texte",
  debut: null, fin: null, decide_par: "Gianni", decide_le: "2026-12-16", source: null, close_le: null, ...o,
});

describe("règles de l'agence", () => {
  it("plie les noms : accents, majuscules, @, espaces", () => {
    expect(plier("  Léna ")).toBe("lena");
    expect(plier("@Zoe.Test")).toBe("zoe.test");
    expect(plier(null)).toBe("");
  });

  it("une règle s'applique entre son début et sa fin, jamais une fois close", () => {
    expect(regleActive({ debut: null, fin: "2027-02-16", close_le: null }, "2026-12-17")).toBe(true);
    expect(regleActive({ debut: null, fin: "2027-02-16", close_le: null }, "2027-02-16")).toBe(true);
    expect(regleActive({ debut: null, fin: "2027-02-16", close_le: null }, "2027-02-17")).toBe(false);
    expect(regleActive({ debut: "2027-01-01", fin: null, close_le: null }, "2026-12-31")).toBe(false);
    expect(regleActive({ debut: null, fin: null, close_le: "2026-12-20" }, "2026-12-17")).toBe(false);
  });

  it("pour une marque : les règles de l'agence plus celles de cette marque, même écrites autrement", () => {
    const rows = [
      regle({ id: "1", sujet: "Volume", decide_le: "2026-12-15" }),
      regle({ id: "2", portee: "marque", cible: "Marque Alpha", fin: "2027-02-16", decide_le: "2026-12-16" }),
      regle({ id: "3", portee: "marque", cible: "Marque Beta" }),
      regle({ id: "4", portee: "marque", cible: "Marque Alpha", fin: "2026-12-01" }),
    ];
    expect(reglesPour(rows, { cible: "marque alpha", jour: "2026-12-17" }).map((r) => r.id)).toEqual(["2", "1"]);
    expect(reglesPour(rows, { cible: "marquealpha.fr", jour: "2026-12-17" }).map((r) => r.id)).toEqual(["1"]);
    expect(reglesPour(rows, { cible: "Marque Alpha France", jour: "2026-12-17" }).map((r) => r.id)).toEqual(["2", "1"]);
    expect(reglesPour(rows, { jour: "2026-12-17" }).map((r) => r.id).sort()).toEqual(["1", "2", "3"]);
    expect(reglesPour(rows, { cible: "Marque Alpha", jour: "2026-12-17", toutes: true }).map((r) => r.id).sort()).toEqual(["1", "2", "4"]);
    expect(reglesPour(rows, { portee: "createur", jour: "2026-12-17" }).map((r) => r.id)).toEqual(["1"]);
  });

  it("ligne lisible avec la fin, qui l'a décidée et l'état", () => {
    const r = regle({ portee: "marque", cible: "Marque Alpha", sujet: "Pause", regle: "Aucun mail", fin: "2027-02-16" });
    const l = ligneRegle(r, "2026-12-17");
    expect(l).toContain("[marque · Marque Alpha] Pause : Aucun mail");
    expect(l).toContain("jusqu'au 16 févr. 2027");
    expect(l).toContain("Gianni");
    expect(l).toContain("id 00000000");
    expect(ligneRegle({ ...r, close_le: "2026-12-20" }, "2026-12-21")).toContain("CLOSE");
    expect(ligneRegle(r, "2027-03-01")).toContain("plus en vigueur");
  });

  it("dates : seulement AAAA-MM-JJ réelles", () => {
    expect(jourValide("2027-02-16")).toBe("2027-02-16");
    expect(jourValide("16/02/2027")).toBeNull();
    expect(jourValide("2027-13-40")).toBeNull();
  });
});

describe("DM à envoyer", () => {
  const texte = "Hello Zoé ! J'ai adoré ta vidéo sur ton sapin, je me suis dit qu'il fallait que je t'écrive.";

  it("lit un @ sous toutes ses formes", () => {
    expect(compteIg("@Zoe.Test")).toBe("zoe.test");
    expect(compteIg("https://www.instagram.com/zoe.test/")).toBe("zoe.test");
    expect(compteIg("zoe test")).toBe("");
  });

  it("garde les bons DM, refuse doublons, tiret long, texte trop court et DM déjà parti", () => {
    const r = preparerDms(
      [
        { compte: "@zoe.test", nom: "Zoé", texte, priorite: 0, source: "Muse 17/12" },
        { compte: "zoe.test", texte },
        { compte: "@leo.test", texte: "trop court" },
        { compte: "@max.test", texte: `${texte} — avec un tiret` },
        { compte: "@deja.envoye", texte },
        { compte: "@en.attente", texte },
        { compte: "pas un compte !", texte },
        { compte: "@ana.test", texte, priorite: 42 },
      ],
      [{ compte: "deja.envoye", statut: "envoye" }, { compte: "en.attente", statut: "a_envoyer" }],
    );
    expect(r.garder.map((d) => d.compte)).toEqual(["zoe.test", "ana.test"]);
    expect(r.garder[0]).toMatchObject({ nom: "Zoé", priorite: 0, source: "Muse 17/12" });
    expect(r.garder[1].priorite).toBe(9);
    expect(r.refus).toHaveLength(6);
    expect(r.refus.join(" | ")).toContain("@deja.envoye : DM déjà envoyé");
    expect(r.refus.join(" | ")).toContain("tiret long");
  });

  it("trie par priorité puis par ancienneté, et rend un bloc prêt à copier", () => {
    const dm = (id: string, priorite: number, propose_le: string): Dm => ({ id, compte: `c${id}`, nom: null, texte, priorite, source: null, note: null, statut: "a_envoyer", propose_le, traite_le: null });
    expect(trierDms([dm("a", 5, "2026-12-10T10:00:00Z"), dm("b", 0, "2026-12-17T10:00:00Z"), dm("c", 5, "2026-12-01T10:00:00Z")]).map((d) => d.id)).toEqual(["b", "c", "a"]);
    const b = blocDm({ ...dm("z", 0, "2026-12-17T10:00:00Z"), compte: "zoe.test", nom: "Zoé", note: "émergent validé" }, 1);
    expect(b.split("\n")[0]).toBe("1. @zoe.test (Zoé) · proposé le 17 déc. 2026");
    expect(b).toContain("À savoir : émergent validé");
    expect(b.endsWith(texte)).toBe(true);
  });
});

describe("une règle est notée entière, ou pas du tout", () => {
  it("à la limite, elle passe ; au delà, elle est refusée avec sa longueur", () => {
    expect(texteEntier(`  ${"a".repeat(4000)}  `, 4000, "Règle")).toEqual({ texte: "a".repeat(4000) });
    expect(texteEntier("a".repeat(4001), 4000, "Règle")).toEqual({ erreur: expect.stringMatching(/^Règle trop longue : 4001 signes, 4000 au plus\. Rien n'est noté/) });
    expect(texteEntier(undefined, 4000, "Règle")).toEqual({ texte: "" });
  });
});

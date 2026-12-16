import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error module JavaScript sans types
import { bilanTri, gesteDe, noterEnvoi, noterGeste, score, sorteDe } from "../tri.mjs";

const JOUR = 86_400_000;
const T = Date.parse("2026-12-30T12:00:00Z");
const toucher = (data: string, text = "Envoyer", message = 1) => ({ toucher: { data, message, clavier: [[{ text, callback_data: data }]] } });

describe("le grand tri", () => {
  it("range un fichier par sorte", () => {
    expect(sorteDe("03-relance-nova.txt")).toBe("relance");
    expect(sorteDe("07a-lea-whatsapp.txt")).toBe("whatsapp");
    expect(sorteDe("02-idees.document.json")).toBe("document");
    expect(sorteDe("")).toBe("message");
  });

  it("lit le geste de Marc, et oublie un toucher annulé", () => {
    expect(gesteDe(toucher("oui Nova"))).toBe("utilise");
    expect(gesteDe(toucher("modifier:Nova", "Modifier"))).toBe("corrige");
    expect(gesteDe(toucher("x", "Ne pas répondre"))).toBe("ecarte");
    expect(gesteDe(toucher("non:ab12cd", "Annuler"))).toBeNull();
    expect(gesteDe(toucher("deja-envoye"))).toBeNull();
    expect(gesteDe({ replyToId: 4, text: "ok" })).toBe("repondu");
    expect(gesteDe({ text: "salut" })).toBeNull();
  });

  it("écrit le journal sans un mot du message, puis en tire le bilan", () => {
    const here = mkdtempSync(join(tmpdir(), "tri-"));
    mkdirSync(join(here, "etat"));
    for (let i = 1; i <= 10; i++) {
      noterEnvoi(here, { mode: "la veille", nom: `0${i}-pubs.txt`, id: i, mots: 80, quand: new Date(T - 15 * JOUR + i * JOUR) });
      noterEnvoi(here, { mode: "le point du soir", nom: `0${i}-mail.txt`, id: 100 + i, boutons: true, mots: 20, quand: new Date(T - 15 * JOUR + i * JOUR) });
      noterGeste(here, i % 2 ? toucher("oui Nova", "Envoyer", 100 + i) : toucher("modifier:Nova", "Modifier", 100 + i));
    }
    const log = readFileSync(join(here, "etat/tri.log"), "utf8");
    expect(log).not.toContain("Nova");
    const b = bilanTri(log, { jours: 14, maintenant: T });
    expect(b).toContain("la veille · pubs : 10 envoyé(s), 80 mots en moyenne, 0 % suivis d'un geste");
    expect(b).toContain("SANS GESTE : à demander à Marc");
    expect(b).toContain("le point du soir · mail : 10 envoyé(s), 20 mots en moyenne, 100 % suivis d'un geste, 5 corrigé(s)");
    expect(b).toContain("SOUVENT CORRIGÉ OU ÉCARTÉ");
    expect(b).not.toContain("Attention : mesuré");
    expect(bilanTri(log, { jours: 14, maintenant: T - 10 * JOUR })).toContain("Pas de conclusion avant 14 jours");
    expect(bilanTri("")).toContain("Aucun message mesuré");
  });
});

describe("le score d'Alfred", () => {
  const quand = new Date("2026-12-18T18:00:00");
  it("compte les textes bons du premier coup et compare à la dernière semaine", () => {
    const s = score({ valides: 18, corriges: 3, ecartes: 2, argent: 1800 }, "2026-12-07\t10\t4\t2\t0\t50", quand);
    expect(s.texte).toBe("Mon score : 75 % de mes textes bons du premier coup, 50 % la dernière fois (15 sans retouche, 3 corrigés, 2 écartés). 1 800 € encaissés après mes relances.");
    expect(s.ligne).toBe("2026-12-14\t18\t3\t2\t1800\t75");
  });
  it("ne se compare pas à la semaine en cours ni à une semaine vide", () => {
    expect(score({ valides: 10, corriges: 0, ecartes: 0, argent: 0 }, "2026-12-07\t0\t0\t0\t0\t\n2026-12-14\t9\t9\t0\t0\t0", quand).texte).not.toContain("dernière fois");
  });
  it("refuse un chiffre manquant et prévient quand la semaine est trop petite", () => {
    expect(() => score({ valides: 3, corriges: 0, ecartes: 0, argent: NaN }, "", quand)).toThrow("--argent");
    expect(score({ valides: 2, corriges: 0, ecartes: 0, argent: 0 }, "", quand).texte).toContain("Petite semaine");
    expect(score({ valides: 0, corriges: 0, ecartes: 0, argent: 0 }, "", quand).texte).toContain("rien à valider");
  });
});

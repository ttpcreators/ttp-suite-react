import { strFromU8, strToU8, unzipSync, Zip, ZipDeflate } from "fflate";
import { describe, expect, it } from "vitest";
import { Archive, type OutilsZip } from "./archive.ts";

const outils = { Zip, ZipDeflate } as unknown as OutilsZip;
/** Comparer deux gros fichiers sans les dérouler octet par octet dans le rapport de test. */
const memes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((o, i) => o === b[i]);

describe("archive écrite fichier par fichier", () => {
  it("rend les mêmes fichiers, accents, dossiers et gros fichier compris", () => {
    const gros = new Uint8Array(700_000).map((_, i) => (i * 31) % 251);
    const juste = new Uint8Array(256 * 1024).fill(7); // pile deux morceaux
    const a = new Archive(outils);
    a.ajouter("donnees/contacts.csv", strToU8("nom;ville\r\nLéa;Besançon\r\n"));
    a.ajouter("donnees/agent/lecons.csv", new Uint8Array());
    a.ajouter("gros.bin", gros);
    a.ajouter("juste.bin", juste);
    a.ajouter("LISEZMOI.txt", strToU8("fin"));
    const relu = unzipSync(a.finir());
    expect(Object.keys(relu)).toEqual(a.noms);
    expect(strFromU8(relu["donnees/contacts.csv"])).toContain("Besançon");
    expect(relu["donnees/agent/lecons.csv"]).toHaveLength(0);
    expect(memes(relu["gros.bin"], gros)).toBe(true);
    expect(memes(relu["juste.bin"], juste)).toBe(true);
    expect(strFromU8(relu["LISEZMOI.txt"])).toBe("fin");
  });

  it("une erreur de compression sort à la fin, jamais une archive abîmée", () => {
    class Casse {
      #sortie: (e: unknown, o: Uint8Array, f: boolean) => void;
      constructor(sortie: (e: unknown, o: Uint8Array, f: boolean) => void) {
        this.#sortie = sortie;
      }
      add() {
        this.#sortie(new Error("fichier refusé"), new Uint8Array(), false);
      }
      end() {}
    }
    const a = new Archive({ Zip: Casse, ZipDeflate: class { push() {} } } as unknown as OutilsZip);
    a.ajouter("x", new Uint8Array(3));
    expect(() => a.finir()).toThrow("fichier refusé");
  });
});

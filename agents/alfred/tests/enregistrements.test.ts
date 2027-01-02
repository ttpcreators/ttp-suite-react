import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error fichier .mjs sans types
import { creerTranscripteur, deposerSon, RATE, transcrireAppel } from "../enregistrements.mjs";

let dossier = "";
beforeEach(() => void (dossier = mkdtempSync(join(tmpdir(), "sons-"))));
afterEach(() => rmSync(dossier, { recursive: true, force: true }));

const deposer = (nom: string, o: object = {}) => {
  const dir = join(dossier, nom);
  mkdirSync(dir);
  writeFileSync(join(dir, "source.m4a"), "son");
  deposerSon(dir, join(dir, "source.m4a"), { id: 7, at: "2027-01-05T10:00:00.000Z", text: "l'appel avec Nova", media: { name: "appel.m4a", duree: 1260 }, ...o });
  return dir;
};

describe("un appel enregistré, partagé sur Telegram", () => {
  it("transcrit à côté, un à la fois, puis rangé comme un message ; le son est effacé", async () => {
    const dir = deposer("a");
    deposer("b", { text: "" });
    const prets: string[] = [];
    let ensemble = 0;
    const avancer = creerTranscripteur({
      dossier,
      faire: async () => {
        expect(++ensemble).toBe(1);
        // Un second appel pendant la transcription ne la relance pas.
        expect(await avancer()).toBe(0);
        ensemble--;
        return "enregistrement audio de 21 min, transcrit dans etat/x/appel.txt";
      },
      pret: async (t: { id: number }, texte: string) => void prets.push(`${t.id} ${texte}`),
    });
    expect(await avancer()).toBe(2);
    expect(prets[0]).toBe("7 (pièce jointe : appel.m4a · enregistrement audio de 21 min, transcrit dans etat/x/appel.txt)\nl'appel avec Nova");
    expect(prets[1]).not.toContain("\n");
    expect(existsSync(join(dir, "source.m4a"))).toBe(false);
    expect(await avancer()).toBe(0);
  });

  it("une coupure au milieu : il repart ; deux fois de suite : Alfred demande un débrief, sans boucler", async () => {
    const dir = deposer("a");
    const coupe = creerTranscripteur({ dossier, faire: async () => { throw new Error("coupé"); }, pret: async () => {} });
    await expect(coupe()).rejects.toThrow();
    await expect(coupe()).rejects.toThrow();
    expect(JSON.parse(readFileSync(join(dir, "a-transcrire.json"), "utf8")).essais).toBe(2);
    const prets: string[] = [];
    await creerTranscripteur({ dossier, faire: async () => "jamais", pret: async (_t: object, x: string) => void prets.push(x) })();
    expect(prets).toEqual([expect.stringContaining(RATE)]);
    expect(existsSync(join(dir, "source.m4a"))).toBe(false);
  });

  it("un programme figé s'arrête tout seul : le son est effacé, Marc a sa réponse", async () => {
    const bin = join(dossier, "bin"), avant = process.env.PATH;
    mkdirSync(bin);
    writeFileSync(join(bin, "ffmpeg"), "#!/bin/sh\nexec sleep 30\n");
    chmodSync(join(bin, "ffmpeg"), 0o755);
    writeFileSync(join(dossier, "source.m4a"), "son");
    process.env.PATH = `${bin}:${avant}`;
    try {
      expect(await transcrireAppel(join(dossier, "source.m4a"), dossier, "modele", "", 0, { son: 200, texte: 200 })).toBe(RATE);
    } finally {
      process.env.PATH = avant;
    }
    expect(existsSync(join(dossier, "source.m4a"))).toBe(false);
  });

  it("une fiche illisible ne bloque pas les autres", async () => {
    mkdirSync(join(dossier, "0"));
    writeFileSync(join(dossier, "0", "a-transcrire.json"), "{coupé");
    deposer("a");
    const prets: string[] = [];
    await creerTranscripteur({ dossier, faire: async () => "ok", pret: async (_t: object, x: string) => void prets.push(x) })();
    expect(prets).toHaveLength(1);
  });
});

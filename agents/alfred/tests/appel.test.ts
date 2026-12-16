import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error module JavaScript sans types
import * as appel from "../appel.mjs";

describe("le copilote d'appel", () => {
  it("comprend /appel, /appel test et /raccroche, et rien d'autre", () => {
    expect(appel.demandeAppel("/appel Nova")).toEqual({ action: "preparer", qui: "Nova" });
    expect(appel.demandeAppel("/appel")).toEqual({ action: "preparer", qui: "" });
    expect(appel.demandeAppel("/appel test")).toEqual({ action: "verifier" });
    expect(appel.demandeAppel("/raccroche")).toEqual({ action: "finir" });
    expect(appel.demandeAppel("/appel stop")).toEqual({ action: "finir" });
    expect(appel.demandeAppel("j'appelle Nova")).toBeNull();
    expect(appel.demandeAppel("/appeler")).toBeNull();
  });

  it("demande l'accord avant d'écouter, avec un bouton que Telegram accepte", () => {
    const m = appel.messageAccord("Éléonore et l'équipe très très longue de Nova Cosmétiques");
    expect(m.text).toContain("Je n'écoute pas encore");
    expect(m.text).toContain(appel.ANNONCE);
    const data = m.boutons[0][0].callback_data;
    expect(Buffer.byteLength(data)).toBeLessThanOrEqual(64);
    expect(appel.boutonAppel(data)?.action).toBe("ok");
  });

  it("refuse un bouton « ranger » qui viserait un autre fichier", () => {
    expect(appel.boutonAppel("appel:ranger:2026-12-16-1430")).toEqual({ action: "ranger", valeur: "2026-12-16-1430" });
    expect(appel.boutonAppel("appel:ranger:../config.env")).toBeNull();
    expect(appel.boutonAppel("oui Nova")).toBeNull();
  });

  it("jette les phrases inventées par Whisper dans les blancs", () => {
    expect(appel.nettoyerDit(" Sous-titres réalisés par la communauté d'Amara.org")).toBe("");
    expect(appel.nettoyerDit("...")).toBe("");
    expect(appel.nettoyerDit("[Musique]")).toBe("");
    expect(appel.nettoyerDit(" Notre budget est de 800 euros.\n")).toBe("Notre budget est de 800 euros.");
  });

  it("reconnaît l'écho des autres dans le micro", () => {
    expect(appel.echo("notre budget est de 800 euros", ["Notre budget est de 800 euros, tout compris."])).toBe(true);
    expect(appel.echo("je reviens vers vous vendredi", ["Notre budget est de 800 euros."])).toBe(false);
    expect(appel.echo("oui", ["oui"])).toBe(false);
  });

  it("espace les aides, sauf une ligne rouge", () => {
    const base = { maintenant: 100_000, derniereLecture: 0, derniereAide: 0, motsNouveaux: 20, enCours: false };
    expect(appel.doitLire(base)).toBe(true);
    expect(appel.doitLire({ ...base, derniereAide: 90_000 })).toBe(false);
    expect(appel.doitLire({ ...base, motsNouveaux: 3 })).toBe(false);
    expect(appel.doitLire({ ...base, enCours: true })).toBe(false);
    expect(appel.lireAide('{"aide":"Demande la zone des droits","rouge":false}', [], 30_000)).toBeNull();
    expect(appel.lireAide('{"aide":"Attention : 800 €, sous ton plancher","rouge":true}', [], 30_000)).toBe("Attention : 800 €, sous ton plancher");
  });

  it("lit l'aide de Claude et jette le reste", () => {
    expect(appel.lireAide('```json\n{"aide":"Demande : HT ou TTC ?"}\n```')).toBe("Demande : HT ou TTC ?");
    expect(appel.lireAide('{"aide":null}')).toBeNull();
    expect(appel.lireAide("Je ne sais pas")).toBeNull();
    expect(appel.lireAide(JSON.stringify({ aide: "mot ".repeat(40) }))).toBeNull();
    expect(appel.lireAide('{"aide":"Demande la zone des droits"}', ["Demande la zone des droits"])).toBeNull();
  });

  it("repart de zéro à chaque appel et ne croit pas un vieil appel encore en cours", () => {
    const here = mkdtempSync(join(tmpdir(), "appel-"));
    appel.viderAppel(here);
    expect(appel.appelEnCours(here)).toBe(false);
    writeFileSync(join(here, "etat/appel/pid"), String(process.pid));
    writeFileSync(join(here, "etat/appel/transcription.txt"), "x");
    expect(appel.appelEnCours(here)).toBe(true);
    appel.viderAppel(here);
    expect(existsSync(join(here, "etat/appel/transcription.txt"))).toBe(false);
  });

  it("donne l'appel à Claude sans aucun outil, et Alfred ne peut pas le lancer lui même", () => {
    const code = readFileSync(join(__dirname, "../appel.mjs"), "utf8");
    expect(code).toContain('"--tools", "", "--strict-mcp-config", "--setting-sources", "", "--no-session-persistence"');
    const sh = readFileSync(join(__dirname, "../alfred.sh"), "utf8");
    expect(sh).toContain('denied+=("Bash(node appel.mjs:*)")');
  });
});

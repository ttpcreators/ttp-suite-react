import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
// @ts-expect-error module .mjs sans types
import { passageDesNouvelles } from "../telegram.mjs";

let dir = "";
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), "alfred-nouvelles-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it("le passage des nouvelles rend la main tout de suite, un seul à la fois, et rien ne se perd", async () => {
  const [fichierEv, lu] = [join(dir, "ev.txt"), join(dir, "lu.txt")];
  const fins: ((code: number) => void)[] = [];
  let heure = 0;
  let pause = false;
  const nouvelles = passageDesNouvelles({ fichierEv, lu, lancer: () => new Promise<number>((r) => fins.push(r)), enPause: () => pause, maintenant: () => heure });
  expect(nouvelles()).toBeNull(); // rien à lire
  writeFileSync(fichierEv, "a\n");
  const premier = nouvelles();
  expect(premier).not.toBeNull();
  expect(existsSync(fichierEv)).toBe(false);
  // Une nouvelle arrive pendant le passage : elle attend, le fichier en cours de lecture ne bouge pas.
  writeFileSync(fichierEv, "b\n");
  expect(nouvelles()).toBeNull();
  expect(readFileSync(lu, "utf8")).toBe("a\n");
  fins[0](1); // raté : « a » revient dans la file
  await premier;
  expect(readFileSync(fichierEv, "utf8")).toBe("b\na\n");
  // Pas de nouvel essai dans la seconde, ni tant que Claude est déconnecté.
  expect(nouvelles()).toBeNull();
  heure = 5 * 60_000;
  pause = true;
  expect(nouvelles()).toBeNull();
  pause = false;
  const second = nouvelles();
  expect(readFileSync(lu, "utf8")).toBe("b\na\n");
  fins[1](0);
  await second;
  expect(existsSync(fichierEv)).toBe(false);
  expect(fins).toHaveLength(2);
});

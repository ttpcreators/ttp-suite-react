import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
// @ts-expect-error module .mjs sans types
import { GROUPER_MS, ligneEvenement, passageDesNouvelles, presse } from "../telegram.mjs";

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

// 1er janvier 2027 : une centaine de passages par jour, un par mail reçu ou par fiche ajoutée par Gianni.
const ligne = (type: string) => `${ligneEvenement({ type, cible: "Nova", detail: "détail · validé dans la page Agents", auteur: "Gianni", cree_le: "2027-01-01T09:00:00Z" })}\n`;

it("dit ce qui peut attendre et ce qui presse, d'après les vraies lignes", () => {
  for (const t of ["mail_recu", "action_equipe", "proposition_ecartee", "texte_modifie"]) expect(presse(ligne(t)), t).toBe(false);
  for (const t of ["valide_dans_app", "facture_payee", "dm_recu", "page_vente", "tache_cochee", "piece_deposee", "createur_ajoute", "Demande du site"]) expect(presse(ligne(t)), t).toBe(true);
  expect(presse(ligne("mail_recu") + ligne("valide_dans_app"))).toBe(true);
  expect(presse("une ligne d'un type inconnu")).toBe(true); // dans le doute, tout de suite
});

it("les mails attendent 20 minutes au plus et partent ensemble ; ce qui presse emmène tout", async () => {
  const [fichierEv, lu] = [join(dir, "ev.txt"), join(dir, "lu.txt")];
  let heure = Date.now();
  let code = 0;
  let lances = 0;
  const neuf = () => passageDesNouvelles({ fichierEv, lu, lancer: async () => (lances++, code), maintenant: () => heure, grouper: GROUPER_MS });
  let nouvelles = neuf();
  writeFileSync(fichierEv, ligne("mail_recu"));
  expect(nouvelles()).toBeNull();
  heure += 10 * 60_000;
  writeFileSync(fichierEv, ligne("action_equipe"), { flag: "a" });
  nouvelles = neuf(); // l'écoute redémarre : le temps déjà attendu compte
  expect(nouvelles()).toBeNull();
  heure += 11 * 60_000;
  code = 1;
  await nouvelles();
  expect(lances).toBe(1);
  expect(readFileSync(lu, "utf8").trim().split("\n")).toHaveLength(2);
  // Raté : nouvel essai 5 minutes après, sans attendre 20 minutes de plus.
  code = 0;
  heure += 5 * 60_000 + 1;
  await nouvelles();
  expect(lances).toBe(2);
  expect(existsSync(fichierEv)).toBe(false);
  // Un mail attend, une validation arrive : les deux partent.
  heure = Date.now();
  writeFileSync(fichierEv, ligne("mail_recu"));
  expect(nouvelles()).toBeNull();
  writeFileSync(fichierEv, ligne("valide_dans_app"), { flag: "a" });
  await nouvelles();
  expect(lances).toBe(3);
  expect(readFileSync(lu, "utf8").trim().split("\n")).toHaveLength(2);
});

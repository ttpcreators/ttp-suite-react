import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error module .mjs sans types
import { alarmesDues, boutonAlarme, boutonVisio, creerAlarmes, demandeRetard, fusionRdv, messageAlarme, messageVisios, noterFait, parisMaintenant, rdvDuFichier, visiosDuSoir } from "../alarmes.mjs";
// @ts-expect-error module .mjs sans types
import { dueReminders, remettreRappel } from "../telegram.mjs";

const JOUR = "2026-12-29";
const visio = { heure: "15:00", titre: "Visio Marque Exemple", lien: "https://meet.google.com/abc-defg-hij" };
const a = (heure: string, faits = {}, rdvs: { heure: string; titre: string }[] = [visio]) => alarmesDues(rdvs, faits, { jour: JOUR, heure });

describe("l'alarme avant un rendez-vous", () => {
  it("sonne 10 minutes avant, une seule fois", () => {
    expect(a("14:49")).toEqual([]);
    expect(a("14:50")).toMatchObject([{ etape: "avant", dans: 10 }]);
    expect(a("14:55", { [`${JOUR} 15:00`]: { avant: 1 } })).toEqual([]);
  });
  it("un rendez-vous découvert tard sonne tout de suite", () => {
    expect(a("14:57")).toMatchObject([{ etape: "avant", dans: 3 }]);
    expect(a("15:00")).toMatchObject([{ etape: "avant", dans: 0 }]);
  });
  it("sonne une 2e fois si Marc n'a pas touché « J'y suis », plus rien après 6 minutes", () => {
    const vu = { [`${JOUR} 15:00`]: { avant: 1 } };
    expect(a("15:01", vu)).toMatchObject([{ etape: "retard" }]);
    expect(a("15:01", { [`${JOUR} 15:00`]: { avant: 1, la: 2 } })).toEqual([]);
    expect(a("15:02", { [`${JOUR} 15:00`]: { avant: 1, retard: 2 } })).toEqual([]);
    expect(a("15:07", vu)).toEqual([]);
  });
  it("deux rendez-vous à la même heure : un seul message", () => {
    const r = a("14:50", {}, [visio, { heure: "15:00", titre: "Call Autre" }]);
    expect(r).toHaveLength(1);
    expect(messageAlarme(r[0]).text).toContain("Visio Marque Exemple et Call Autre");
  });
});

describe("les rendez-vous de l'app et du fichier", () => {
  it("l'app a raison quand un rendez-vous est décalé, le fichier complète", () => {
    const fichier = rdvDuFichier(`${JOUR} 14:00 · Visio Marque Exemple\n${JOUR} 9:30 · Appel ajouté\n2026-12-28 10:00 · Hier`, JOUR);
    expect(fusionRdv([visio], fichier)).toEqual([visio, { heure: "09:30", titre: "Appel ajouté" }]);
    expect(fusionRdv(undefined, fichier)).toHaveLength(2);
  });
  it("lit l'heure de Paris", () => {
    expect(parisMaintenant(new Date("2026-12-29T13:50:00Z"))).toEqual({ jour: JOUR, heure: "14:50" });
  });
});

describe("le message et ses boutons", () => {
  it("donne le lien, et des boutons sous la limite de Telegram", () => {
    const m = messageAlarme(a("14:50")[0]);
    expect(m.text).toBe("⏰ Dans 10 min (15:00) : Visio Marque Exemple");
    expect(m.boutons[0][0].url).toBe(visio.lien);
    for (const b of m.boutons.flat()) if (b.callback_data) expect(Buffer.byteLength(b.callback_data)).toBeLessThanOrEqual(64);
    expect(boutonAlarme(m.boutons[1][0].callback_data)).toEqual({ cle: `${JOUR} 15:00`, tard: false });
    expect(boutonAlarme(m.boutons[1][1].callback_data)).toEqual({ cle: `${JOUR} 15:00`, tard: true });
    expect(boutonAlarme("rdv-la:autre")).toBeNull();
    expect(demandeRetard(`${JOUR} 15:00`)).toContain("15:00");
  });
});

describe("le tour d'alarme", () => {
  let here = "";
  beforeEach(() => {
    here = mkdtempSync(join(tmpdir(), "alarmes-"));
    mkdirSync(join(here, "etat"));
  });
  afterEach(() => rmSync(here, { recursive: true, force: true }));
  const at = (h: string) => new Date(`2026-12-29T${h}:00Z`);

  it("sonne, attend « J'y suis », puis se tait", async () => {
    const partis: string[] = [];
    const tour = creerAlarmes({ here, lireApp: async () => ({ jour: JOUR, rdv: [visio] }), envoyer: async (m: { text: string }) => void partis.push(m.text) });
    await tour(at("13:50"));
    await tour(at("13:51"));
    expect(partis).toHaveLength(1);
    noterFait(here, `${JOUR} 15:00`, "la");
    await tour(at("14:01"));
    expect(partis).toHaveLength(1);
  });
  it("sans l'app, le fichier de l'iMac suffit ; un envoi raté sera retenté", async () => {
    writeFileSync(join(here, "etat/rdv-du-jour.txt"), `${JOUR} 15:00 · Visio Marque Exemple\n`);
    let panne = true;
    const partis: string[] = [];
    const tour = creerAlarmes({
      here, lireApp: async () => null,
      envoyer: async (m: { text: string }) => {
        if (panne) throw new Error("Telegram coupé");
        partis.push(m.text);
      },
    });
    expect(await tour(at("13:50"))).toEqual([]);
    panne = false;
    await tour(at("13:51"));
    expect(partis).toEqual(["⏰ Dans 9 min (15:00) : Visio Marque Exemple"]);
  });
});

describe("la question du soir : une visio finie sans résultat", () => {
  const ID = "00000000-0000-4000-8000-000000000001";
  const v = { id: ID, jour: JOUR, heure: "15:00", titre: "Visio <Marque> & Co" };
  it("à 19 h, une fois par soir, plus après 20 h", () => {
    const q = (heure: string, faits = {}) => visiosDuSoir([v], faits, { jour: JOUR, heure }).length;
    expect([q("18:59"), q("19:00"), q("19:40"), q("20:00")]).toEqual([0, 1, 1, 0]);
    expect(q("19:05", { [`${JOUR} visios`]: { demande: 1 } })).toBe(0);
    expect(visiosDuSoir(undefined, {}, { jour: JOUR, heure: "19:00" })).toEqual([]);
  });
  it("le message se lit d'un coup d'œil, le titre de l'invitation est échappé, les boutons tiennent dans Telegram", () => {
    const m = messageVisios([v], JOUR);
    expect(m.text).toContain("<b>TA VISIO, ELLE A DONNÉ QUOI ?</b>\nVisio &lt;Marque&gt; &amp; Co (aujourd'hui à 15:00)");
    expect(m.plain).toContain("Visio <Marque> & Co");
    expect(m.boutons).toEqual([[{ text: "Pas eu lieu", callback_data: `visio-non:${ID}` }, { text: "Rien à suivre", callback_data: `visio-rien:${ID}` }]]);
    const deux = messageVisios([v, { ...v, jour: "2026-12-28", titre: "Call une agence au nom très long" }], JOUR);
    expect(deux.plain).toMatch(/TES 2 VISIOS[\s\S]*le 28\/12 à 15:00/);
    for (const b of deux.boutons.flat()) expect(Buffer.byteLength(b.callback_data)).toBeLessThanOrEqual(64);
  });
  it("les boutons disent à Alfred quoi noter", () => {
    expect(boutonVisio(`visio-non:${ID}`)).toMatch(new RegExp(`rdv ${ID}.*pas_eu_lieu`));
    expect(boutonVisio(`visio-rien:${ID}`)).toMatch(/interne/);
    expect(boutonVisio("rdv-la:2026-12-29 15:00")).toBeNull();
  });
  it("part une fois, revient si l'envoi rate, et se tait en vacances", async () => {
    const here = mkdtempSync(join(tmpdir(), "visios-"));
    mkdirSync(join(here, "etat"));
    const soir = (h: string) => new Date(`2026-12-29T${h}:00Z`); // Paris : une heure de plus
    const partis: string[] = [];
    let panne = true;
    const base = { here, lireApp: async () => ({ jour: JOUR, rdv: [], aDebriefer: [v] }), envoyer: async (m: { plain: string }) => { if (panne) throw new Error("coupé"); partis.push(m.plain); } };
    await creerAlarmes({ ...base, absent: () => true })(soir("18:01"));
    const tour = creerAlarmes(base);
    await tour(soir("18:02"));
    panne = false;
    await tour(soir("18:03"));
    await tour(soir("18:04"));
    expect(partis).toHaveLength(1);
    rmSync(here, { recursive: true, force: true });
  });
});

describe("les rappels à la minute", () => {
  it("un rappel de 15 h 45 est dû à 15 h 45, pas à 16 h, et revient si l'envoi rate", () => {
    const t = `- [ ] ${JOUR} 15:45 · Valider le mail à l'agence avant 16 h\n- [ ] ${JOUR} 18:00 · Autre`;
    expect(dueReminders(t, new Date("2026-12-29T14:44:00Z")).due).toEqual([]);
    const r = dueReminders(t, new Date("2026-12-29T14:45:00Z"));
    expect(r.due).toEqual(["Valider le mail à l'agence avant 16 h"]);
    expect(remettreRappel(r.text, r.due[0])).toBe(t);
  });
});

describe("l'installation sur l'iMac", () => {
  it("chaque programme importé par telegram.mjs est copié, et gardé au rangement", () => {
    const lire = (f: string) => readFileSync(fileURLToPath(new URL(f, import.meta.url)), "utf8");
    const importes = [...lire("../telegram.mjs").matchAll(/^import .* from "\.\/([a-z-]+\.mjs)";$/gm)].map((m) => m[1]);
    expect(importes).toContain("alarmes.mjs");
    const inst = lire("../installer.sh");
    const garde = /garde=\(([\s\S]*?)\)/.exec(inst)?.[1].split(/\s+/) ?? [];
    for (const f of importes) {
      expect(inst, f).toContain(`"$SRC/${f}"`);
      expect(garde, f).toContain(f);
    }
  });
});

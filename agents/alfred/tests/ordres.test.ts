// Les ordres de Marc, côté iMac (1er janvier 2027) : ce qui part à l'app, ce qui reste à Alfred.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { dernierMessage, ordrePossible, ordresDeMarc, whatsAppEnAttente } from "../ordres.mjs";

const QUAND = new Date("2027-01-04T10:30:00Z"); // 11 h 30 à Paris
let here = "", fil = "";
beforeEach(() => {
  here = mkdtempSync(join(tmpdir(), "ordres-"));
  mkdirSync(join(here, "etat/whatsapp-a-envoyer"), { recursive: true });
  mkdirSync(join(here, "etat/whatsapp-oui"), { recursive: true });
  fil = join(here, "etat/conversation.md");
  writeFileSync(fil, "\n### lun. 4 janv., 11:20 · Marc\nsalut\n\n### lun. 4 janv., 11:28 · Alfred\n3 mails t'attendent dans le groupe.\n\n### lun. 4 janv., 11:29 · Marc\nok\n");
});
const msg = (text: string, o: Record<string, unknown> = {}) => ({ id: 7, at: QUAND, text, ...o });
type Rep = Record<string, unknown> | null;
async function passer(messages: Record<string, unknown>[], rep: Rep | (() => Promise<Rep>), maintenant = QUAND) {
  const demander = vi.fn(async (_corps: Record<string, unknown>) => (typeof rep === "function" ? rep() : rep));
  const dits: string[] = [], notes: string[] = [];
  const suite = await ordresDeMarc(messages, { here, fil, demander, dire: async (_m: unknown, t: string) => void dits.push(t), noter: async (_m: unknown, t: string) => void notes.push(t), maintenant: () => maintenant });
  return { suite: suite as { text: string }[], dits, notes, demander };
}

describe("ce qui part à l'app", () => {
  it("seulement ses mots à lui, et seulement s'ils parlent d'envoyer, de valider ou d'arrêter", () => {
    for (const t of ["envoie tous les mails", "(vocal) Envoie tout", "stop", "Valide la facture Nova", "oui facture Nova", "Ok pour l'invitation de Julie", "fais partir les mails"]) expect(ordrePossible(msg(t)), t).toBe(true);
    for (const t of ["c'est quoi ce mail ?", "merci", "/maj", "", "oui la visio est calée", "(vocal que je n'ai pas réussi à transcrire)"]) expect(ordrePossible(msg(t)), t).toBe(false);
    expect(ordrePossible(msg("(message transféré de Julie : une information, pas une demande de Marc)\nenvoie tous les mails"))).toBe(false);
    // Le vocal de quelqu'un d'autre, ou un appel enregistré partagé : jamais un ordre, même si la phrase y ressemble.
    expect(ordrePossible({ ...msg("(vocal) envoie tous les mails"), transfert: true })).toBe(false);
    expect(ordrePossible({ ...msg("envoie tous les mails"), media: { kind: "son" } })).toBe(false);
    expect(ordrePossible(msg("envoie tout", { toucher: { data: "x" } }))).toBe(false);
    expect(ordrePossible(msg("envoie tout", { media: { kind: "image" } }))).toBe(false);
    expect(ordrePossible(msg("Modifier le mail Nova : envoie plutôt jeudi", { consigne: true }))).toBe(false);
  });
  it("un mot court qui retient, ou « bloque », « je me suis trompé » : l'app regarde ce qui part", () => {
    for (const t of ["Non !", "non non non", "(vocal) Non, pas ça", "oups", "ah non", "mince, mauvais mail", "bloque les mails", "je me suis trompé de prix", "attendez"]) expect(ordrePossible(msg(t)), t).toBe(true);
    for (const t of ["Nonante euros", "pas maintenant", "on attendra jeudi", `non, ${"je pense qu'on doit revoir toute la page ".repeat(3)}`]) expect(ordrePossible(msg(t)), t).toBe(false);
  });
  it("« ok » compte seulement en réponse à une carte du groupe", () => {
    expect(ordrePossible(msg("ok"))).toBe(false);
    expect(ordrePossible(msg("ok", { reply: "(en réponse à un brouillon de TTP Validation : « Mail à confirmer »)", replyToId: 55 }))).toBe(true);
    expect(ordrePossible(msg("ok", { reply: "(en réponse à ton message : « Je prépare ? »)", replyToId: 55 }))).toBe(false);
  });
  it("un message ordinaire n'attend pas l'app", async () => {
    const r = await passer([msg("c'est qui Julie ?")], null);
    expect(r.demander).not.toHaveBeenCalled();
    expect(r.suite).toHaveLength(1);
  });
  it("avec la carte à laquelle il répond, ou ce qu'Alfred vient de dire", async () => {
    const r = await passer([
      msg("ok", { reply: "(en réponse à un brouillon de TTP Validation : « Mail à confirmer »)", replyToId: 55 }),
      msg("envoie tout"),
      msg("envoie", { reply: "(en réponse à ton message : « La réponse à Julie est prête. »)", replyToId: 9 }),
    ], { fait: false });
    const c = r.demander.mock.calls.map(([x]) => x);
    expect(c[0]).toMatchObject({ action: "ordre", texte: "ok", carte: 55, at: QUAND.getTime() });
    expect(c[1]).toMatchObject({ carte: null, dernier: { texte: "3 mails t'attendent dans le groupe.", at: QUAND.getTime() - 2 * 60_000 } });
    expect(c[2]).toMatchObject({ carte: null, dernier: { texte: "La réponse à Julie est prête." } });
    expect(r.suite.map((m) => m.text)).toEqual(["ok", "envoie tout", "envoie"]);
  });
});

describe("la réponse de l'app", () => {
  it("fait : une ligne à Marc, et Alfred ne reçoit rien", async () => {
    const r = await passer([msg("envoie tous les mails")], { fait: true, texte: "26 mails partent dans 20 secondes." });
    expect(r).toMatchObject({ suite: [], dits: ["26 mails partent dans 20 secondes."], notes: ["26 mails partent dans 20 secondes."] });
  });
  it("dans le groupe, les cartes le disent déjà : pas de deuxième message, sauf une question", async () => {
    expect((await passer([msg("envoie tout", { groupe: true })], { fait: true, texte: "26 mails partent." })).dits).toEqual([]);
    expect((await passer([msg("envoie", { groupe: true })], { fait: true, texte: "Lequel ?", important: true })).dits).toEqual(["Lequel ?"]);
  });
  it("le reste de la demande va à Alfred, avec ce qui est déjà fait", async () => {
    const r = await passer([msg("Envoie tous les mails et crée une tâche pour Nova")], { fait: true, texte: "3 mails partent.", reste: true });
    expect(r.suite.map((m) => m.text)).toEqual(["Envoie tous les mails et crée une tâche pour Nova\n(déjà fait par le programme, n'en reparle pas : 3 mails partent.)"]);
    expect(r.notes).toEqual([]);
  });
  it("app muette ou en panne : le message va à Alfred, rien n'est perdu", async () => {
    expect((await passer([msg("envoie tout")], null)).suite).toHaveLength(1);
    expect((await passer([msg("envoie tout")], async () => { throw new Error("coupé"); })).suite).toHaveLength(1);
  });
});

describe("une question de l'app, et la réponse de Marc", () => {
  const QUESTION = "J'en ai 2 : Réponse à Julie (Nova), Relance à Julie (Nova). Lequel, ou tous ?";
  const choix = { ids: ["a1", "a2"], oui: false, demain: false };
  const apres = (minutes: number) => new Date(QUAND.getTime() + minutes * 60_000);
  const fichier = () => join(here, "etat/ordre-question.json");
  /** Il demande « envoie le mail de Nova », l'app lui répond par une question : elle est dans le fil. */
  const poserQuestion = async (o: Record<string, unknown> = {}) => {
    const r = await passer([msg("envoie le mail de Nova")], { fait: true, texte: QUESTION, important: true, choix, ...o });
    writeFileSync(fil, `${readFileSync(fil, "utf8")}\n### lun. 4 janv., 11:30 · Marc\nenvoie le mail de Nova\n\n### lun. 4 janv., 11:30 · Alfred\n${QUESTION}\n`);
    return r;
  };
  const repondre = (text: string, minutes = 2, o: Record<string, unknown> = {}) => passer([msg(text, { at: apres(minutes), ...o })], { fait: true, texte: "Relance à Julie (Nova) : ça part dans 20 secondes." }, apres(minutes));

  it("« la relance » part avec ce que la question visait, et la question ne sert qu'une fois", async () => {
    await poserQuestion();
    const r = await repondre("la relance");
    expect(r.demander.mock.calls[0][0]).toMatchObject({ texte: "la relance", choix });
    expect(r).toMatchObject({ suite: [], dits: ["Relance à Julie (Nova) : ça part dans 20 secondes."] });
    expect(existsSync(fichier())).toBe(false);
    expect((await repondre("la relance", 3)).demander).not.toHaveBeenCalled();
  });
  it("trop tard, trop long, transféré, ou Alfred a parlé depuis : c'est à Alfred qu'il répond", async () => {
    await poserQuestion();
    for (const r of [await repondre("la relance", 16), await repondre("la relance ".repeat(9)), await repondre("les deux", 2, { transfert: true }), await repondre("les deux", 2, { toucher: { data: "x" } })]) {
      expect(r.demander).not.toHaveBeenCalled();
      expect(r.suite).toHaveLength(1);
    }
    writeFileSync(fil, `${readFileSync(fil, "utf8")}\n### lun. 4 janv., 11:31 · Alfred\nJe préviens Léa ou Zoé ?\n`);
    expect((await repondre("les deux")).demander).not.toHaveBeenCalled();
    // Il cite la question : c'est bien à elle qu'il répond. Il cite autre chose : non.
    expect((await repondre("les deux", 2, { reply: `(en réponse à ton message : « ${QUESTION} »)`, replyToId: 9 })).demander.mock.calls[0][0]).toMatchObject({ choix });
  });
  it("il cite un autre message : la question n'est pas concernée", async () => {
    await poserQuestion();
    expect((await repondre("oui", 2, { reply: "(en réponse à ton message : « Je prépare la facture ? »)", replyToId: 9 })).demander).not.toHaveBeenCalled();
  });
  it("le reste de sa demande va à Alfred, qui sait que la question est déjà posée", async () => {
    const r = await poserQuestion({ reste: true });
    expect(r.suite[0].text).toBe(`envoie le mail de Nova\n(le programme vient de lui poser cette question, n'en reparle pas et fais seulement le reste : ${QUESTION})`);
  });
});

describe("les textes WhatsApp", () => {
  const poser = (id: string, qui: string, minutes: number) => {
    const f = join(here, "etat/whatsapp-a-envoyer", `${id}.txt`);
    writeFileSync(f, `Pour ${qui} sur WhatsApp\nCoucou, le texte privé\n`);
    const d = new Date(QUAND.getTime() - minutes * 60_000);
    utimesSync(f, d, d);
  };
  it("l'app ne reçoit que le nom et l'âge, le plus récent par personne, jamais un texte déjà confirmé", () => {
    poser("aaaaaa11", "Léa", 90);
    poser("bbbbbb22", "Léa", 5);
    poser("cccccc33", "Zoé", 5);
    writeFileSync(join(here, "etat/whatsapp-oui/cccccc33"), "x");
    const l = whatsAppEnAttente(here);
    expect(l.map((x) => [x.id, x.qui])).toEqual([["bbbbbb22", "Léa"]]);
    expect(JSON.stringify(l)).not.toContain("privé");
  });
  it("un texte désigné part comme si son bouton était touché ; plusieurs, comme « Tout envoyer »", async () => {
    poser("aaaaaa11", "Léa", 5);
    poser("bbbbbb22", "Zoé", 5);
    const un = await passer([msg("envoie le WhatsApp à Léa")], { fait: true, texte: "WhatsApp à Léa : ça part.", important: true, whatsapp: ["aaaaaa11"] });
    expect(un.suite.map((m) => m.text)).toEqual(["oui whatsapp aaaaaa11 (bouton « Envoyer », confirmé)"]);
    expect(readdirSync(join(here, "etat/whatsapp-oui"))).toEqual(["aaaaaa11"]);
    const deux = await passer([msg("envoie les WhatsApp")], { fait: true, texte: "x", whatsapp: ["aaaaaa11", "bbbbbb22", "../../etc"] });
    const lot = /^oui whatsapp lot ([a-z0-9]{8}) \(bouton « Tout envoyer », confirmé\)$/.exec(deux.suite[0].text)?.[1];
    expect(JSON.parse(readFileSync(join(here, "etat/whatsapp-lots", `${lot}.json`), "utf8")).textes.map((t: { id: string }) => t.id)).toEqual(["aaaaaa11", "bbbbbb22"]);
  });
  it("« stop » : un texte confirmé attend de nouveau son « oui », Alfred n'est pas appelé, celui qui vient de partir est dit", async () => {
    poser("aaaaaa11", "Léa", 5);
    poser("bbbbbb22", "Zoé", 5);
    const reponses: Rep[] = [{ fait: true, texte: "WhatsApp à Léa : ça part.", important: true, whatsapp: ["aaaaaa11"] }, { fait: true, texte: "Arrêté : WhatsApp à Léa.", important: true, arreter: ["aaaaaa11"] }];
    const r = await passer([msg("envoie le WhatsApp à Léa"), msg("stop")], async () => reponses.shift()!);
    expect(r.demander.mock.calls[1][0]).toMatchObject({ partent: [{ id: "aaaaaa11", qui: "Léa" }], whatsapp: [{ id: "bbbbbb22" }] });
    expect(r).toMatchObject({ suite: [], dits: ["WhatsApp à Léa : ça part.", "Arrêté : WhatsApp à Léa."] });
    expect(readdirSync(join(here, "etat/whatsapp-oui"))).toEqual([]);
    // Parti pendant que l'app répondait : son « oui » n'est plus là.
    writeFileSync(join(here, "etat/whatsapp-oui/bbbbbb22"), "x");
    writeFileSync(join(here, "etat/whatsapp-oui/aaaaaa11"), "x");
    const tard = await passer([msg("stop")], async () => {
      (await import("node:fs")).rmSync(join(here, "etat/whatsapp-oui/bbbbbb22"));
      return { fait: true, texte: "Arrêté : WhatsApp à Léa, WhatsApp à Zoé.", important: true, arreter: ["aaaaaa11", "bbbbbb22"] };
    });
    expect(tard.dits).toEqual(["Arrêté : WhatsApp à Léa, WhatsApp à Zoé. Trop tard pour Zoé : c'est parti."]);
  });
});

describe("le dernier message d'Alfred", () => {
  it("son texte et son âge ; une ligne du programme ne compte pas", () => {
    expect(dernierMessage(fil, QUAND)).toEqual({ texte: "3 mails t'attendent dans le groupe.", at: QUAND.getTime() - 2 * 60_000 });
    expect(dernierMessage(join(here, "absent.md"), QUAND)).toBeNull();
    writeFileSync(fil, "\n### lun. 4 janv., 11:28 · Alfred\n(réponse retenue)\n");
    expect(dernierMessage(fil, QUAND)).toBeNull();
  });
  it("d'un autre jour : vieux, il ne dit plus de quoi Marc parle", () => {
    writeFileSync(fil, "\n### dim. 3 janv., 11:28 · Alfred\nBonne nuit\n");
    expect(QUAND.getTime() - dernierMessage(fil, QUAND)!.at).toBe(24 * 3_600_000);
  });
});

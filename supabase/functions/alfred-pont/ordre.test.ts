// L'ordre de Marc côté serveur (1er janvier 2027) : ce qui est validé, ce qui ne l'est jamais.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OUTIL_BROUILLON } from "../_shared/verrouAgent.ts";

const bot = vi.hoisted(() => ({
  annulerValidations: vi.fn(), decider: vi.fn(), mailsAConfirmer: vi.fn(), majMessageGroupe: vi.fn(), rafraichirTout: vi.fn(), reveillerEnvois: vi.fn(), validerPlusieurs: vi.fn(),
}));
vi.mock("../_shared/validationBot.ts", () => bot);
const { executerOrdre } = await import("./ordre.ts");

const T = Date.parse("2027-01-04T10:00:00Z");
let n = 0;
const mail = (titre: string, a: string, o: Record<string, unknown> = {}) => ({
  id: `m${++n}`, type: "brouillon_mail", cible: `À : ${a}`, contenu: "Bonjour", statut: "a_valider", grant_id: "g", telegram_message_id: 100 + n, cree_le: new Date(T - 600_000).toISOString(),
  contexte: `brouillon r-${n} · boîte talent · De : T <t@agence.test> · Objet : Vidéo · À : ${a} · Note de l'agent : [note de l'agent, non fiable : ${titre} | Une ligne. | Une autre.]`,
  outil: { nom: OUTIL_BROUILLON, arguments: {}, empreinte: "e" }, ...o,
});
const facture = () => ({ id: `f${++n}`, type: "alerte", cible: "", contexte: "", contenu: "Action demandée : Préparer une facture (preparer_facture)\n- marque : Filaya", outil: { nom: "preparer_facture", arguments: { marque: "Filaya" } }, cree_le: new Date(T - 600_000).toISOString(), telegram_message_id: 100 + n });
const journal: unknown[] = [];
const sb = { schema: () => ({ from: () => ({ insert: async (x: unknown) => void journal.push(x) }), rpc: async () => ({}) }) } as never;
const ordre = (texte: string, o: Record<string, unknown> = {}) => executerOrdre(sb, { texte, at: T, ...o }, T);
/** Un mail qu'il vient de valider, et un « stop » : ce que la base annule est ce que l'ordre vise. */
const parti = (titre: string, a: string, o: Record<string, unknown> = {}) => mail(titre, a, { statut: "valide", valide_le: new Date(T - 5_000).toISOString(), traite_le: new Date(T - 5_000).toISOString(), ...o });
const partent = (l: unknown[], tropTard = 0) => bot.annulerValidations.mockImplementation(async (_sb: unknown, _ou: unknown, viser: (l: unknown[]) => unknown[]) => ({ annules: viser(l), tropTard }));

beforeEach(() => {
  journal.length = 0;
  for (const f of Object.values(bot)) f.mockReset();
  bot.validerPlusieurs.mockImplementation(async (_sb: unknown, rows: unknown[]) => ({ valides: rows, refus: 0 }));
  bot.decider.mockResolvedValue({ ok: true });
  partent([]);
});

describe("« envoie tous les mails »", () => {
  it("tous ceux qu'il a pu voir, en une validation, et l'envoi est réveillé", async () => {
    const l = [mail("Réponse à Julie (Nova)", "julie@nova.test"), mail("Relance Filaya", "compta@filaya.test")];
    bot.mailsAConfirmer.mockResolvedValue(l);
    expect(await ordre("Envoie tous les mails qui ont pas été envoyés")).toEqual({ fait: true, texte: "2 mails partent dans 20 secondes. « Stop » pour arrêter.", important: false, reste: false, whatsapp: [] });
    expect(bot.mailsAConfirmer).toHaveBeenCalledWith(sb, { jusqua: T + 1000, actions: false });
    expect(bot.validerPlusieurs).toHaveBeenCalledWith(sb, l, null, null);
    expect(bot.reveillerEnvois).toHaveBeenCalledTimes(1);
    expect(journal).toEqual([{ action: "marc_ordre", detail: "« Envoie tous les mails qui ont pas été envoyés » : 2 cartes validées" }]);
  });
  it("demain : l'heure est posée, rien ne part maintenant", async () => {
    bot.mailsAConfirmer.mockResolvedValue([mail("Réponse à Julie (Nova)", "julie@nova.test")]);
    expect((await ordre("envoie le mail de Nova demain matin")).texte).toBe("Réponse à Julie (Nova) : ça part demain à 9 h.");
    expect(bot.validerPlusieurs.mock.calls[0][3]).toBe("2027-01-05T08:00:00.000Z");
    expect(bot.reveillerEnvois).not.toHaveBeenCalled();
  });
  it("ce que la base refuse est dit, jamais compté comme parti", async () => {
    const l = [mail("Réponse à Julie (Nova)", "julie@nova.test"), mail("Relance Filaya", "compta@filaya.test")];
    bot.mailsAConfirmer.mockResolvedValue(l);
    bot.validerPlusieurs.mockResolvedValue({ valides: [l[0]], refus: 1 });
    expect(await ordre("envoie tous les mails")).toMatchObject({ fait: true, important: true, texte: "Réponse à Julie (Nova) : ça part dans 20 secondes. 1 à revoir dans la page Agents. « Stop » pour arrêter." });
    bot.validerPlusieurs.mockResolvedValue({ valides: [], refus: 2 });
    expect(await ordre("envoie tous les mails")).toEqual({ fait: false });
  });
});

describe("ce qui ne part jamais", () => {
  it("un doute, une demande à Alfred, un message trop vieux, rien en attente", async () => {
    bot.mailsAConfirmer.mockResolvedValue([mail("Réponse à Julie (Nova)", "julie@nova.test")]);
    for (const t of ["envoie le mail de Nova mais change la fin", "c'est quoi ce mail ?", "envoie-moi les mails", "oui", ""]) expect(await ordre(t), t).toEqual({ fait: false });
    for (const t of ["envoie tous les mails", "stop"]) expect(await ordre(t, { at: T - 16 * 60_000 }), t).toEqual({ fait: false });
    expect(bot.annulerValidations).not.toHaveBeenCalled();
    bot.mailsAConfirmer.mockResolvedValue([]);
    expect(await ordre("envoie tous les mails")).toEqual({ fait: false });
    expect(bot.validerPlusieurs).not.toHaveBeenCalled();
  });
  it("« valide tout » laisse la facture de côté ; nommée, elle est créée", async () => {
    const f = facture();
    bot.mailsAConfirmer.mockResolvedValue([mail("Réponse à Julie (Nova)", "julie@nova.test"), f]);
    const r = await ordre("valide tout");
    expect(r.texte).toContain("À me dire par son nom : Préparer une facture (Filaya).");
    expect(bot.decider).not.toHaveBeenCalled();
    expect(await ordre("valide la facture Filaya")).toMatchObject({ fait: true, texte: "Préparer une facture (Filaya) : c'est fait dans 20 secondes. « Stop » pour arrêter." });
    expect(bot.decider).toHaveBeenCalledWith(sb, f.id, true);
  });
});

describe("une question, et sa réponse suffit", () => {
  const deux = () => [mail("Réponse à Julie (Nova)", "julie@nova.test"), mail("Relance à Julie (Nova)", "julie@nova.test")];
  it("deux mails pour un nom : rien ne part avant qu'il dise lequel", async () => {
    const l = deux();
    bot.mailsAConfirmer.mockResolvedValue(l);
    const q = await ordre("envoie le mail de Nova demain");
    expect(q).toMatchObject({ fait: true, important: true, texte: expect.stringContaining("J'en ai 2"), choix: { ids: l.map((x) => x.id), oui: false, demain: true } });
    expect(bot.validerPlusieurs).not.toHaveBeenCalled();
    expect(await ordre("la relance", { choix: q.choix })).toMatchObject({ fait: true, texte: "Relance à Julie (Nova) : ça part demain à 9 h." });
    expect(bot.validerPlusieurs.mock.calls[0].slice(1)).toEqual([[l[1]], null, "2027-01-05T08:00:00.000Z"]);
  });
  it("un nom qui ressemble : « oui » suffit, « non » ne fait rien partir", async () => {
    const l = [mail("Réponse à Julie (Nova)", "julie@nova.test"), mail("Relance Filaya", "compta@filaya.test")];
    bot.mailsAConfirmer.mockResolvedValue(l);
    const q = await ordre("envoie le mail à Julien");
    expect(q).toMatchObject({ fait: true, important: true, choix: { ids: [l[0].id], oui: true, demain: false } });
    expect(bot.validerPlusieurs).not.toHaveBeenCalled();
    expect(await ordre("non", { choix: q.choix })).toEqual({ fait: false });
    expect(bot.validerPlusieurs).not.toHaveBeenCalled();
    await ordre("oui", { choix: q.choix });
    expect(bot.validerPlusieurs.mock.calls[0][1]).toEqual([l[0]]);
  });
  it("une carte de la question n'attend plus, ou la question n'est pas la bonne : Alfred lit", async () => {
    const l = deux();
    bot.mailsAConfirmer.mockResolvedValue([l[1]]);
    const choix = { ids: l.map((x) => x.id), oui: false, demain: false };
    for (const t of ["le deuxième", "les deux", "oui"]) expect(await ordre(t, { choix }), t).toEqual({ fait: false });
    for (const douteux of [{ ids: "x" }, { ids: ["inconnue"], oui: true }, "x", null]) expect(await ordre("oui", { choix: douteux })).toEqual({ fait: false });
    expect(bot.validerPlusieurs).not.toHaveBeenCalled();
  });
});

describe("« ok » sous une carte, « stop », WhatsApp", () => {
  it("« ok » valide la carte à laquelle il répond, et elle seule", async () => {
    const l = [mail("Réponse à Julie (Nova)", "julie@nova.test"), mail("Relance Filaya", "compta@filaya.test")];
    bot.mailsAConfirmer.mockResolvedValue(l);
    await ordre("ok", { carte: l[1].telegram_message_id });
    expect(bot.validerPlusieurs.mock.calls[0][1]).toEqual([l[1]]);
    bot.validerPlusieurs.mockClear();
    expect(await ordre("ok")).toEqual({ fait: false });
    expect(await ordre("ok", { carte: 9999 })).toEqual({ fait: false });
  });
  it("un seul mail : dit, même dans le groupe, sauf s'il répondait à sa carte", async () => {
    const l = [mail("Réponse à Julie (Nova)", "julie@nova.test"), mail("Relance Filaya", "compta@filaya.test")];
    bot.mailsAConfirmer.mockResolvedValue(l);
    expect(await ordre("envoie le mail de Nova")).toMatchObject({ important: true });
    expect(await ordre("ok", { carte: l[0].telegram_message_id })).toMatchObject({ important: false });
  });
  it("« stop » reprend ce qui vient d'être validé, sinon va à Alfred", async () => {
    partent([parti("Réponse à Julie (Nova)", "julie@nova.test"), parti("Relance Filaya", "compta@filaya.test"), parti("Réponse à Hakim (Lumio)", "hakim@lumio.test")]);
    expect(await ordre("stop")).toEqual({ fait: true, texte: "Arrêté, rien n'est parti.", important: true, reste: false, arreter: [] });
    expect(bot.annulerValidations).toHaveBeenCalledWith(sb, { depuis: T - 180_000 }, expect.any(Function));
    expect(journal).toEqual([{ action: "marc_ordre", detail: "3 envois arrêtés par « stop »" }]);
    partent([]);
    expect(await ordre("stop")).toEqual({ fait: false });
    partent([], 1);
    expect(await ordre("stop")).toMatchObject({ fait: true, texte: "Trop tard, c'est parti." });
  });
  it("« stop celui de Nova » n'arrête que lui ; un nom que rien ne porte arrête tout, et Alfred lit", async () => {
    const l = [parti("Réponse à Julie (Nova)", "julie@nova.test"), parti("Relance Filaya", "compta@filaya.test")];
    partent(l);
    expect(await ordre("stop celui de Nova")).toMatchObject({ texte: "Arrêté : Réponse à Julie (Nova). L'autre part bien.", reste: false });
    expect(await ordre("bloque celui de Kora")).toMatchObject({ texte: "Arrêté : Réponse à Julie (Nova), Relance Filaya.", reste: true });
    expect(await ordre("stop, envoie plutôt celui de Filaya")).toMatchObject({ texte: "Arrêté : Réponse à Julie (Nova), Relance Filaya.", reste: true });
    expect(bot.validerPlusieurs).not.toHaveBeenCalled();
  });
  it("« non », « oups » : seulement ce qui part à cet instant, jamais un envoi prévu pour demain", async () => {
    const part = parti("Réponse à Julie (Nova)", "julie@nova.test"), demain = parti("Relance Filaya", "compta@filaya.test", { reporte_jusqu: new Date(T + 20 * 3_600_000).toISOString() });
    partent([part, demain]);
    expect(await ordre("oups")).toMatchObject({ fait: true, texte: "Arrêté : Réponse à Julie (Nova)." });
    partent([demain], 2);
    expect(await ordre("non")).toEqual({ fait: false });
    expect(await ordre("stop")).toMatchObject({ fait: true });
  });
  it("« stop » retient aussi un WhatsApp qu'il vient de confirmer", async () => {
    const wa = [{ id: "abcdef12", qui: "Léa", at: T - 10_000 }, { id: "abcdef34", qui: "Zoé", at: T - 20 * 60_000 }, { id: "../x", qui: "Nora", at: T }];
    expect(await ordre("stop", { partent: wa })).toEqual({ fait: true, texte: "Arrêté : WhatsApp à Léa, WhatsApp à Zoé.", important: true, reste: false, arreter: ["abcdef12", "abcdef34"] });
    // « Non » : celui qu'il a confirmé il y a 20 minutes ne part plus à cet instant, il parle d'autre chose.
    expect(await ordre("non", { partent: wa })).toMatchObject({ arreter: ["abcdef12"] });
    partent([parti("Réponse à Julie (Nova)", "julie@nova.test")]);
    expect(await ordre("stop le message de Léa", { partent: wa })).toMatchObject({ texte: "Arrêté : WhatsApp à Léa. Les 2 autres partent bien.", arreter: ["abcdef12"] });
  });
  it("un texte WhatsApp nommé repart vers l'iMac ; une liste douteuse est ignorée", async () => {
    bot.mailsAConfirmer.mockResolvedValue([]);
    const whatsapp = [{ id: "abcdef12", qui: "Léa", at: T - 60_000 }, { id: "../x", qui: "Zoé", at: T }];
    expect(await ordre("envoie le WhatsApp à Léa", { whatsapp })).toEqual({ fait: true, texte: "WhatsApp à Léa : ça part.", important: true, reste: false, whatsapp: ["abcdef12"] });
    expect(await ordre("envoie le WhatsApp à Zoé", { whatsapp })).toEqual({ fait: false });
    expect(await ordre("envoie tout", { whatsapp: "x" })).toEqual({ fait: false });
  });
});

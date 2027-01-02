import { describe, expect, it } from "vitest";
// @ts-expect-error fichier .mjs sans types
import { avecSources, chercherSources, expediteur, extraireSources, quand, visible } from "../sources.mjs";
// @ts-expect-error fichier .mjs sans types
import { chunks, escapeHtml, messagesFor } from "../telegram.mjs";

const T = Date.parse("2027-01-01T18:00:00Z");
const OPTIONS = { limite: 4000, decouper: chunks, echapper: escapeHtml };
const MAIL = {
  ok: true, de: "\"Zoé Test\" <zoe.test@gmail.com>", a: "talent@agence.test", ts: Date.parse("2026-12-30T20:29:00Z"), objet: "Fwd: Demande de collab", rang: 1, total: 3, boite: "talent",
  pieces: ["brief.pdf"], url: "https://sparkmailapp.com/dpl/bl?token=abc", texte: "Salut Marc, tu en penses quoi ?\n\n[mail transféré, recopié ici en entier : c'est souvent lui le sujet]\nDe : Ines <ines@vardon.test>\n\nBonjour Zoé, on cherche <3 créateurs & un budget.",
};
const lire = (d: { fil: string }) => Promise.resolve(d.fil === "1a2b3c4d5e6f7a8b" ? MAIL : { error: "fil introuvable" });
const whatsapp = (nom: string) => (nom === "Léa" ? { nom: "Léa Test", lignes: ["2026-12-30 15:48 · Léa : coucou", "2026-12-30 15:50 · Marc : hello"] } : null);

describe("la vraie source sous la réponse d'Alfred", () => {
  it("la ligne « Mail : » sort du message, avec ou sans habillage", () => {
    for (const l of ["Mail : 1a2b3c4d5e6f7a8b · talent", "Mail : fil 1a2b3c4d5e6f7a8b · boîte talent@", "- Mail : [fil 1a2b3c4d5e6f7a8b · boîte talent]", "**Mail** : 1a2b3c4d5e6f7a8b, talent@ttpcreators.pro"]) {
      expect(extraireSources(`Zoé te demande un avis.\n\n${l}`), l).toEqual({ texte: "Zoé te demande un avis.", demandes: [{ sorte: "mail", fil: "1a2b3c4d5e6f7a8b", boite: "talent", rang: 0 }] });
    }
    expect(extraireSources("Mail : 1a2b3c4d5e6f7a8b · zoe@exemple.test · message 2").demandes[0]).toMatchObject({ boite: "zoe@exemple.test", rang: 2 });
    expect(extraireSources("Discussion WhatsApp : Léa").demandes).toEqual([{ sorte: "whatsapp", nom: "Léa" }]);
  });

  it("le compte rendu d'un appel : un bouton vers la page Appels, jamais son texte ici", async () => {
    const id = "00000000-0000-4000-8000-000000000001";
    for (const l of [id, `[appel ${id}]`, `appel ${id.toUpperCase()}`]) expect(extraireSources(`Compte rendu : ${l}`).demandes, l).toEqual([{ sorte: "appel", id }]);
    expect(extraireSources("Compte rendu : envoyé à Nova hier").demandes).toEqual([]);
    const montrer = async (t: string) => { const { texte, demandes } = extraireSources(t); return avecSources(messagesFor("01-reponse.txt", texte), await chercherSources(demandes, { mail: lire, whatsapp, maintenant: T }), OPTIONS); };
    const bouton = { text: "Lire le compte rendu", url: `https://app.ttpcreators.pro/?open=view&view=appels&item=${id}` };
    const [m, ...rien] = await montrer(`Nova voulait 2 Reels pour février.\nCompte rendu : ${id}`);
    expect(rien).toEqual([]);
    expect(m.text).toBe("Nova voulait 2 Reels pour février.");
    expect(m.boutons).toEqual([[bouton]]);
    expect(m.journal).toContain(`[appel ${id}]`);
    expect((await montrer(`Compte rendu : ${id}`))[0].text).toBe("Le compte rendu est dans l'app.");
    expect((await montrer(`Voilà.\nMail : 1a2b3c4d5e6f7a8b · talent\nCompte rendu : ${id}`)).at(-1).boutons).toEqual([[{ text: "Ouvrir : Zoé Test", url: MAIL.url }], [bouton]]);
  });

  it("un message normal ne bouge pas", () => {
    for (const t of ["Mail : envoyé à Julie hier.", "Mail à Nova : prêt.", "WhatsApp : 3 messages à relire", "Le mail de Julie\nMail : julie@nova.test"]) expect(extraireSources(t)).toEqual({ texte: t, demandes: [] });
  });

  it("trois sources au plus, jamais deux fois la même", () => {
    const ids = ["1a2b3c4d5e6f7a81", "1a2b3c4d5e6f7a81", "1a2b3c4d5e6f7a82", "1a2b3c4d5e6f7a83", "1a2b3c4d5e6f7a84"];
    expect(extraireSources(ids.map((i) => `Mail : ${i} · talent`).join("\n")).demandes.map((d: { fil: string }) => d.fil)).toEqual([ids[0], ids[2], ids[3]]);
  });

  it("le mail en entier, replié, avec son bouton ; dans la conversation d'Alfred, seulement où il est", async () => {
    const { texte, demandes } = extraireSources("Zoé te transfère une demande de Vardon.\nElle attend ton avis avant lundi.\nBouton : Ça m'intéresse = vardon : ça m'intéresse\nMail : 1a2b3c4d5e6f7a8b · talent");
    const m = avecSources(messagesFor("01-reponse.txt", texte), await chercherSources(demandes, { mail: lire, whatsapp, maintenant: T }), OPTIONS);
    expect(m).toHaveLength(1);
    expect(m[0].text).toContain("✉️ <b>LE MAIL</b> · Zoé Test, mercredi 30 décembre à 21 h 29\n<i>« Fwd: Demande de collab » · message 1 sur 3 · pièce jointe : brief.pdf</i>\n<blockquote expandable>Salut Marc");
    expect(m[0].text).toContain("on cherche &lt;3 créateurs &amp; un budget.</blockquote>");
    expect(m[0].boutons[0]).toEqual([{ text: "Ouvrir le mail", url: MAIL.url }]);
    expect(JSON.stringify(m[0].boutons)).toContain("vardon : ça m'intéresse");
    expect(m[0].journal).toContain("[fil 1a2b3c4d5e6f7a8b · boîte talent]");
    expect(m[0].journal).toContain("Elle attend ton avis avant lundi.");
    expect(m[0].journal).not.toContain("on cherche");
  });

  it("un mail trop long continue dans deux messages au plus, tous sous la limite de Telegram", async () => {
    const long = Array.from({ length: 400 }, (_, i) => `Ligne ${i} du brief, avec le détail des livrables & des <dates> à respecter.`).join("\n");
    const s = await chercherSources([{ sorte: "mail", fil: "1a2b3c4d5e6f7a8b", boite: "talent", rang: 0 }], { mail: async () => ({ ...MAIL, texte: long }), whatsapp, maintenant: T });
    const m = avecSources(messagesFor("01-reponse.txt", "Le brief de Vardon, en entier."), s, OPTIONS);
    expect(m).toHaveLength(3);
    for (const x of m) expect(visible(x.text)).toBeLessThanOrEqual(4096);
    expect(m[0].text).toContain("Ligne 0 du brief");
    expect(m[2].text).toContain("[la fin est dans le mail]</blockquote>");
    expect(m[2].boutons[0][0].text).toBe("Ouvrir le mail");
    expect(m[0].boutons).toBeUndefined();
  });

  it("le message d'Alfred déjà long : le mail a le sien", async () => {
    const s = await chercherSources([{ sorte: "mail", fil: "1a2b3c4d5e6f7a8b", boite: "talent", rang: 0 }], { mail: async () => ({ ...MAIL, texte: "x".repeat(50) + "\n" + "Bonjour ".repeat(200) }), whatsapp, maintenant: T });
    const m = avecSources(messagesFor("01-reponse.txt", Array.from({ length: 45 }, (_, i) => `Un point numéro ${i} qui prend une ligne entière du message envoyé.`).join("\n")), s, OPTIONS);
    expect(m.length).toBe(2);
    expect(m[1].text).toMatch(/^✉️ <b>LE MAIL<\/b>/);
  });

  it("rien que la source : elle part quand même", async () => {
    const m = avecSources(messagesFor("01-reponse.txt", ""), await chercherSources([{ sorte: "whatsapp", nom: "Léa" }], { mail: lire, whatsapp, maintenant: T }), OPTIONS);
    expect(m[0].text).toBe("💬 <b>LES DERNIERS MESSAGES</b> · Léa Test, WhatsApp\n<blockquote expandable>2026-12-30 15:48 · Léa : coucou\n\n2026-12-30 15:50 · Marc : hello</blockquote>");
  });

  it("introuvable, ou pont en panne : Marc le sait en une ligne, Alfred sait pourquoi", async () => {
    const s = await chercherSources([{ sorte: "mail", fil: "ffffffffffff", boite: "talent", rang: 0 }, { sorte: "whatsapp", nom: "Inconnu" }, { sorte: "mail", fil: "1a2b3c4d5e6f", boite: "", rang: 0 }], { mail: async (d: { fil: string }) => { if (d.fil === "1a2b3c4d5e6f") throw new Error("coupé"); return { error: "fil introuvable" }; }, whatsapp, maintenant: T });
    const m = avecSources(messagesFor("01-reponse.txt", "Voilà."), s, OPTIONS);
    expect(m).toHaveLength(1);
    expect(m[0].text).toContain("<i>Le mail ne s'affiche pas ici, il est dans la boîte talent@.</i>");
    expect(m[0].text).not.toContain("introuvable");
    expect(m[0].journal).toContain("fil ffffffffffff, fil introuvable");
    expect(avecSources([{ text: "a", html: true, plain: "a" }], [], OPTIONS)).toEqual([{ text: "a", html: true, plain: "a" }]);
  });

  it("qui et quand, comme on le dit", () => {
    expect(expediteur("Julie Martin <julie@nova.test>")).toBe("Julie Martin, nova.test");
    expect(expediteur("julie@nova.test")).toBe("julie@nova.test");
    expect(expediteur("Zoé <zoe@gmail.com>")).toBe("Zoé");
    expect(quand(T - 3_600_000, T)).toBe("aujourd'hui à 18 h 00");
    expect(quand(T - 24 * 3_600_000, T)).toBe("hier à 19 h 00");
    expect(quand(0, T)).toBe("");
  });
});

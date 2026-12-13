import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
// @ts-expect-error : module JavaScript d'Alfred, sans types.
import { apresPoulsWa, envoyerFichiers, lireSuivisWa, marquerFaitWa, noterSuiviWa, refProposition, suiviPourPouls, SUIVI_WA } from "../telegram.mjs";

// Idée 9 (lot 6 des 20 idées du 13 décembre 2026) : une seule file de validation entre Telegram,
// WhatsApp et l'app, pour les textes WhatsApp reliés à leur proposition (« -p<ref>-whatsapp.txt »).

const dossier = () => mkdtempSync(join(tmpdir(), "alfred-file-wa-"));

describe("le texte WhatsApp relié à sa proposition", () => {
  it("lit la référence dans le nom du fichier, et seulement là", () => {
    expect(refProposition("07-p1a2b3c4d-whatsapp.txt")).toBe("1a2b3c4d");
    expect(refProposition("07a-p1a2b3c4d-whatsapp.txt")).toBe("1a2b3c4d");
    expect(refProposition("07-whatsapp.txt")).toBeNull();
    expect(refProposition("07-p1A2B3C4D-whatsapp.txt")).toBeNull();
    expect(refProposition("07-p1a2b3c4d-copier.txt")).toBeNull();
    expect(refProposition("07-p1a2b3c-whatsapp.txt")).toBeNull();
  });

  it("note le message, retrouve le toucher, et oublie un suivi trop vieux ou illisible", () => {
    const here = dossier();
    noterSuiviWa(here, "1a2b3c4d", { chat: 123, message: 41, wa: "abc12345" }, 1_000);
    noterSuiviWa(here, "5e6f7a8b", { chat: 123, message: 42 }, 1_000);
    noterSuiviWa(here, "PASUNID", { chat: 123, message: 43 });
    writeFileSync(join(here, SUIVI_WA, "9c0d1e2f.json"), "{ illisible");
    const lus = lireSuivisWa(here, 2_000);
    expect(lus.map((e: { ref: string }) => e.ref).sort()).toEqual(["1a2b3c4d", "5e6f7a8b"]);
    expect(lus.find((e: { ref: string }) => e.ref === "1a2b3c4d")).toMatchObject({ chat: "123", message: 41, wa: "abc12345" });
    expect(existsSync(join(here, SUIVI_WA, "9c0d1e2f.json"))).toBe(false);
    // 9 jours plus tard : oublié (le pont refuse déjà un texte de plus de 7 jours).
    expect(lireSuivisWa(here, 1_000 + 9 * 86_400_000)).toEqual([]);
    rmSync(here, { recursive: true, force: true });
  });

  it("« J'ai envoyé » ou Modifier : le fait est gardé pour le pouls, une seule fois", () => {
    const here = dossier();
    noterSuiviWa(here, "1a2b3c4d", { chat: "123", message: 41 });
    expect(marquerFaitWa(here, { chat: 123, message: 99 }, "envoye")).toBeNull();
    expect(marquerFaitWa(here, { chat: 123, message: 41 }, "envoye")).toBe("1a2b3c4d");
    expect(marquerFaitWa(here, { chat: 123, message: 41 }, "ecarte")).toBeNull();
    expect(JSON.parse(readFileSync(join(here, SUIVI_WA, "1a2b3c4d.json"), "utf8"))).toMatchObject({ fait: "envoye", message: 41 });
    rmSync(here, { recursive: true, force: true });
  });
});

describe("le pouls de la file WhatsApp", () => {
  const entrees = [
    { ref: "1a2b3c4d", chat: "123", message: 41, wa: null, fait: "envoye" },
    { ref: "2b3c4d5e", chat: "123", message: 42, wa: "abc12345" },
    { ref: "3c4d5e6f", chat: "123", message: 43, wa: "def67890" },
    { ref: "4d5e6f7a", chat: "123", message: 44, wa: null, fait: "ecarte" },
  ];

  it("donne à l'app ce que Marc a fait ici ou ce que le pont a envoyé, et demande le reste", () => {
    const r = suiviPourPouls(entrees, (wa: string) => wa === "abc12345");
    expect(r.faits).toEqual([
      { ref: "1a2b3c4d", statut: "envoye" },
      { ref: "2b3c4d5e", statut: "envoye" },
      { ref: "4d5e6f7a", statut: "ecarte" },
    ]);
    expect(r.suivis).toEqual(["3c4d5e6f"]);
  });

  it("oublie ce que l'app a pris, change les boutons de ce qu'elle a traité, garde le reste", () => {
    const suivis = [
      ...entrees,
      { ref: "5e6f7a8b", chat: "123", message: 45, wa: null },
      { ref: "6f7a8b9c", chat: "123", message: 46, wa: null },
      { ref: "7a8b9c0d", chat: "123", message: 47, wa: null },
    ];
    const r = apresPoulsWa(suivis, {
      faits_ok: ["1a2b3c4d", "2b3c4d5e"],
      etats: { "3c4d5e6f": "envoye", "5e6f7a8b": "ecarte", "6f7a8b9c": "reporte", "7a8b9c0d": "a_valider", "4d5e6f7a": "envoye" },
    });
    // 4d5e6f7a : son fait n'est pas encore pris (pouls raté), il repart au pouls suivant.
    expect(r.oublier.sort()).toEqual(["1a2b3c4d", "2b3c4d5e", "3c4d5e6f", "5e6f7a8b", "6f7a8b9c"]);
    expect(r.editions).toEqual([
      { chat: "123", message: 43, wa: "def67890", texte: "✅ Envoyé" },
      { chat: "123", message: 45, wa: null, texte: "❌ Écarté" },
      { chat: "123", message: 46, wa: null, texte: "⏰ Remis à plus tard" },
    ]);
  });

  it("une proposition que l'app ne connaît plus est oubliée sans toucher au message", () => {
    expect(apresPoulsWa([{ ref: "1a2b3c4d", chat: "123", message: 41 }], { etats: { "1a2b3c4d": "absente" } })).toEqual({ oublier: ["1a2b3c4d"], editions: [] });
    expect(apresPoulsWa([{ ref: "1a2b3c4d", chat: "123", message: 41 }], null)).toEqual({ oublier: [], editions: [] });
  });
});

describe("l'envoi à Marc d'un texte relié", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("suit le message envoyé avec ses boutons, pas un texte sans référence", async () => {
    for (const k of ["ALFRED_MODE", "ALFRED_SOIR_A_VENIR", "ALFRED_H_SOIR", "ALFRED_RECU", "ALFRED_RECU_IDS"]) delete process.env[k];
    const here = dossier();
    const dir = join(here, "etat/envoi");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "07-p1a2b3c4d-whatsapp.txt"), "Pour Zoé sur WhatsApp\nLe brief arrive demain matin, je te l'envoie dès réception.");
    writeFileSync(join(dir, "08-whatsapp.txt"), "Pour Léo sur WhatsApp\nTon colis part ce soir.");
    const fil = join(here, "etat/conversation.md");
    writeFileSync(fil, "");
    let n = 0;
    vi.stubGlobal("fetch", vi.fn(async () => ({ json: async () => ({ ok: true, result: { message_id: 100 + ++n } }) })));
    await envoyerFichiers({ token: "jeton", chatId: "123", here, dir, names: ["07-p1a2b3c4d-whatsapp.txt", "08-whatsapp.txt"], fil, supprimer: true });
    const lus = lireSuivisWa(here);
    expect(lus).toHaveLength(1);
    expect(lus[0]).toMatchObject({ ref: "1a2b3c4d", chat: "123", message: 101 });
    rmSync(here, { recursive: true, force: true });
  });
});

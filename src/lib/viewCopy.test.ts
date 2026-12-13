import { describe, expect, it } from "vitest";
import { CLES_A_PART } from "../../supabase/functions/_shared/clesAPart.ts";
import {
  COPY_KEYS,
  COPY_MAX_AGE_MS,
  MAIL_LIST_MAX,
  PAGE_COPY_KEYS,
  PROFILE_KEY,
  copyAgeLabel,
  copyRecordId,
  isCopyKey,
  isNetworkFailure,
  makeCopyRecord,
  mustWipe,
  pageCopyAt,
  profileForCopy,
  readCopyRecord,
  readProfileCopy,
} from "./viewCopy";

const NOW = new Date(2026, 10, 30, 14, 32).getTime();
const DAY = 24 * 3600_000;

describe("liste blanche des écrans", () => {
  it("garde les écrans du matin", () => {
    for (const k of ["todos", "aujourdhui:events", "aujourdhui:briefs", "events", "collabs", "mails:list:inbox", "mails:list:sent", "roster", "prospects", "briefs"]) {
      expect(isCopyKey(k)).toBe(true);
    }
  });

  it("ne garde jamais l'argent réservé aux fondateurs, ni les brouillons de mails", () => {
    for (const k of ["invoices", "relanceInvoices", "revInvoices", "comptaInvoices", "comptaCollabs", "rosterCA3", "statsData", "mails:drafts", "contacts", "constructor", "toString"]) {
      expect(isCopyKey(k)).toBe(false);
      expect(makeCopyRecord("u1", k, [{ id: 1 }], NOW)).toBeNull();
    }
    // Le rôle retenu a sa clé interne : une page ne peut pas l'écrire par le cache.
    expect(isCopyKey(PROFILE_KEY)).toBe(false);
  });

  it("Créateurs : jamais leur chiffre d'affaires sur l'appareil", () => {
    const rec = makeCopyRecord("u1", "roster", [{ id: "c1", name: "Zoé Test", ca: "1 234 €", niche: "Sport" }, null], NOW);
    expect(JSON.parse(rec!.json)).toEqual([{ id: "c1", name: "Zoé Test", ca: "—", niche: "Sport" }]);
    expect(rec!.json).not.toContain("1 234");
    expect(makeCopyRecord("u1", "roster", { ca: "1 234 €" }, NOW)).toBeNull();
  });

  it("chaque page qui affiche « À jour à … » ne lit que des clés gardées", () => {
    for (const keys of Object.values(PAGE_COPY_KEYS)) for (const k of keys) expect(k in COPY_KEYS).toBe(true);
    expect(PAGE_COPY_KEYS.facturation).toBeUndefined();
    expect(PAGE_COPY_KEYS.compta).toBeUndefined();
    expect(PAGE_COPY_KEYS.reversements).toBeUndefined();
  });
});

describe("makeCopyRecord", () => {
  it("range la copie par compte, avec sa version et sa date", () => {
    const rec = makeCopyRecord("compte-a", "todos", [{ id: "t1", text: "Relancer la marque" }], NOW);
    expect(rec).toMatchObject({ id: "compte-a|todos", uid: "compte-a", key: "todos", v: "1.1", at: NOW });
    expect(JSON.parse(rec!.json)).toEqual([{ id: "t1", text: "Relancer la marque" }]);
    expect(copyRecordId("compte-b", "todos")).not.toBe(rec!.id);
  });

  it("ne garde rien sans compte, sans valeur, ou trop lourd", () => {
    expect(makeCopyRecord("", "todos", [], NOW)).toBeNull();
    expect(makeCopyRecord("u1", "todos", null, NOW)).toBeNull();
    expect(makeCopyRecord("u1", "todos", undefined, NOW)).toBeNull();
    expect(makeCopyRecord("u1", "todos", [{ text: "x".repeat(200) }], NOW, 100)).toBeNull();
  });

  it("refuse des données qui ne se figent pas en JSON", () => {
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    expect(makeCopyRecord("u1", "todos", loop, NOW)).toBeNull();
  });

  it("liste des mails : sans le texte, première page seulement", () => {
    const threads = Array.from({ length: MAIL_LIST_MAX + 15 }, (_, i) => ({ threadId: `t${i}`, subject: `Objet ${i}`, name: "Marque Fictive", snippet: "Bonjour, voici le budget", ts: 1000 - i }));
    const rec = makeCopyRecord("u1", "mails:list:inbox", { threads, next: { partnerships: "jeton" }, partial: false, failedBoxes: [], pages: 3, v2: true }, NOW);
    const out = JSON.parse(rec!.json);
    expect(out.threads).toHaveLength(MAIL_LIST_MAX);
    expect(out.threads[0]).toMatchObject({ threadId: "t0", subject: "Objet 0", name: "Marque Fictive" });
    expect(rec!.json).not.toContain("budget");
    expect(out.next).toBeNull();
    expect(out.pages).toBe(1);
    expect(out.v2).toBe(true);
    expect(makeCopyRecord("u1", "mails:list:sent", { nope: true }, NOW)).toBeNull();
  });
});

describe("readCopyRecord", () => {
  const rec = makeCopyRecord("compte-a", "events", [{ id: "e1", title: "Tournage" }], NOW)!;

  it("rend la copie du bon compte", () => {
    expect(readCopyRecord(rec, "compte-a", NOW + 1000)).toEqual({ key: "events", value: [{ id: "e1", title: "Tournage" }], at: NOW });
  });

  it("jamais la copie d'un autre compte", () => {
    expect(readCopyRecord(rec, "compte-b", NOW)).toBeNull();
    expect(readCopyRecord({ ...rec, uid: "compte-b" }, "compte-b", NOW)).toBeNull();
    expect(readCopyRecord(rec, "", NOW)).toBeNull();
  });

  it("expire après 7 jours, ignore une date du futur", () => {
    expect(readCopyRecord(rec, "compte-a", NOW + 6 * DAY)).not.toBeNull();
    expect(readCopyRecord(rec, "compte-a", NOW + COPY_MAX_AGE_MS + 1)).toBeNull();
    expect(readCopyRecord(rec, "compte-a", NOW - 3600_000)).toBeNull();
  });

  it("ignore une autre version de format, une clé sortie de la liste ou un contenu abîmé", () => {
    expect(readCopyRecord({ ...rec, v: "0.1" }, "compte-a", NOW)).toBeNull();
    expect(readCopyRecord({ ...rec, key: "invoices", id: "compte-a|invoices" }, "compte-a", NOW)).toBeNull();
    expect(readCopyRecord({ ...rec, json: "{abîmé" }, "compte-a", NOW)).toBeNull();
    expect(readCopyRecord({ ...rec, at: "hier" }, "compte-a", NOW)).toBeNull();
    expect(readCopyRecord(null, "compte-a", NOW)).toBeNull();
    expect(readCopyRecord("texte", "compte-a", NOW)).toBeNull();
  });
});

describe("compte et rôle", () => {
  it("efface tout si l'appareil a servi à un autre compte ou si personne n'est noté", () => {
    expect(mustWipe(null, "a")).toBe(true);
    expect(mustWipe("b", "a")).toBe(true);
    expect(mustWipe("a", "a")).toBe(false);
  });

  it("ne retient que le rôle agence", () => {
    expect(profileForCopy({ role: "agency", agency_role: "founder" })).toEqual({ role: "agency", agency_role: "founder" });
    expect(profileForCopy({ role: "agency", agency_role: null })).toEqual({ role: "agency", agency_role: "member" });
    expect(profileForCopy({ role: "agency", agency_role: "admin" })).toEqual({ role: "agency", agency_role: "member" });
    expect(profileForCopy({ role: "creator", agency_role: "founder" })).toBeNull();
    expect(profileForCopy({ role: "none" })).toBeNull();
    expect(profileForCopy(null)).toBeNull();
  });

  it("relit un rôle retenu seulement s'il est bien formé", () => {
    expect(readProfileCopy({ role: "agency", agency_role: "member" })).toEqual({ role: "agency", agency_role: "member" });
    expect(readProfileCopy({ role: "creator", agency_role: "member" })).toBeNull();
    expect(readProfileCopy({ role: "agency", agency_role: "admin" })).toBeNull();
    expect(readProfileCopy("agency")).toBeNull();
    const rec = makeCopyRecord("u1", PROFILE_KEY, { role: "agency", agency_role: "founder" }, NOW)!;
    expect(readCopyRecord(rec, "u1", NOW)?.value).toEqual({ role: "agency", agency_role: "founder" });
  });
});

describe("pageCopyAt", () => {
  const copies = new Map([
    ["todos", { at: NOW - 3600_000 }],
    ["aujourdhui:events", { at: NOW - 7200_000 }],
  ]);

  it("donne la plus ancienne copie lue par la page", () => {
    const read = new Set(["todos", "aujourdhui:events"]);
    expect(pageCopyAt(["todos", "aujourdhui:events", "aujourdhui:briefs"], { copies, read, isFresh: () => false })).toBe(NOW - 7200_000);
  });

  it("ignore une copie qu'aucune page n'a lue", () => {
    expect(pageCopyAt(["todos", "aujourdhui:events"], { copies, read: new Set(["todos"]), isFresh: () => false })).toBe(NOW - 3600_000);
    expect(pageCopyAt(["events"], { copies, read: new Set(["events"]), isFresh: () => false })).toBeNull();
  });

  it("se tait dès que le réseau a répondu pour la page", () => {
    const read = new Set(["todos", "aujourdhui:events"]);
    expect(pageCopyAt(["todos", "aujourdhui:events", "aujourdhui:briefs"], { copies, read, isFresh: (k) => k === "aujourdhui:briefs" })).toBeNull();
    expect(pageCopyAt([], { copies, read, isFresh: () => false })).toBeNull();
  });
});

describe("copyAgeLabel", () => {
  const now = new Date(2026, 10, 30, 16, 0);
  it("dit l'heure de la copie", () => {
    expect(copyAgeLabel(new Date(2026, 10, 30, 14, 32).getTime(), now)).toBe("À jour à 14:32");
    expect(copyAgeLabel(new Date(2026, 10, 29, 9, 5).getTime(), now)).toBe("À jour hier à 09:05");
    expect(copyAgeLabel(new Date(2026, 10, 27, 18, 0).getTime(), now)).toBe("À jour le 27 nov. à 18:00");
  });
});

describe("isNetworkFailure", () => {
  it("reconnaît une panne de réseau, pas une réponse du serveur", () => {
    expect(isNetworkFailure("TypeError: Failed to fetch")).toBe(true);
    expect(isNetworkFailure("TypeError: Load failed")).toBe(true);
    expect(isNetworkFailure("NetworkError when attempting to fetch resource.")).toBe(true);
    expect(isNetworkFailure("permission denied for table profiles", false)).toBe(true);
    expect(isNetworkFailure("permission denied for table profiles", true)).toBe(false);
    expect(isNetworkFailure(undefined)).toBe(false);
  });
});

describe("clés rangées à part (idée 2 du 13/12)", () => {
  it("aucune n'est gardée sur l'appareil, le coffre des mots de passe compris", () => {
    for (const k of CLES_A_PART) {
      expect(isCopyKey(k)).toBe(false);
      expect(Object.keys(COPY_KEYS)).not.toContain(k);
    }
  });
});

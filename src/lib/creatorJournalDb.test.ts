import { beforeEach, describe, expect, it, vi } from "vitest";
import type { JournalEntry } from "./creatorTracking";

const mergeAppStateKey = vi.fn();
const refreshNow = vi.fn();
vi.mock("./appState", () => ({ mergeAppStateKey: (...a: unknown[]) => mergeAppStateKey(...a) }));
vi.mock("./useLive", () => ({ refreshNow: () => refreshNow() }));

import { enregistrerJournal } from "./creatorJournalDb";

// Fausses données : aucun vrai créateur.
const journal: JournalEntry[] = [{ id: "j1", date: "2026-12-23", type: "appel", resume: "Point de fin d'année.", decisions: "", actions: "", prochainPoint: "2027-01-15" }];

describe("enregistrerJournal : le journal d'accompagnement d'un créateur", () => {
  beforeEach(() => {
    mergeAppStateKey.mockReset();
    refreshNow.mockReset();
  });

  it("n'écrit que le journal de ce créateur, puis fait relire la fiche une fois l'écriture finie", async () => {
    let finir: (ok: boolean) => void = () => {};
    mergeAppStateKey.mockReturnValue(new Promise<boolean>((r) => { finir = r; }));
    const fait = enregistrerJournal("créatrice a", journal);
    expect(mergeAppStateKey.mock.calls).toEqual([["creatorJournal", { "créatrice a": journal }]]);
    // Tant que la base n'a pas répondu, rien n'est relu : la relecture rendrait l'ancien journal.
    await Promise.resolve();
    expect(refreshNow).not.toHaveBeenCalled();
    finir(true);
    expect(await fait).toBe(true);
    expect(refreshNow).toHaveBeenCalledTimes(1);
  });

  it("écriture refusée : rien n'est relu, et l'échec est rendu", async () => {
    mergeAppStateKey.mockResolvedValue(false);
    expect(await enregistrerJournal("créatrice a", journal)).toBe(false);
    expect(refreshNow).not.toHaveBeenCalled();
  });

  it("écriture en erreur : l'erreur remonte, rien n'est relu", async () => {
    mergeAppStateKey.mockRejectedValue(new Error("réseau"));
    await expect(enregistrerJournal("créatrice a", journal)).rejects.toThrow("réseau");
    expect(refreshNow).not.toHaveBeenCalled();
  });
});

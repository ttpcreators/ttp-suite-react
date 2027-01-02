import { beforeEach, describe, expect, it, vi } from "vitest";
import type { JournalEntry } from "./creatorTracking";

const mergeAppStateKey = vi.fn();
const getAppStateKey = vi.fn();
const refreshNow = vi.fn();
vi.mock("./appState", () => ({ mergeAppStateKey: (...a: unknown[]) => mergeAppStateKey(...a), getAppStateKey: (...a: unknown[]) => getAppStateKey(...a) }));
vi.mock("./useLive", () => ({ refreshNow: () => refreshNow() }));

import { enregistrerJournal, fusionnerJournal } from "./creatorJournalDb";

// Fausses données : aucun vrai créateur.
const e = (id: string, resume: string, prochainPoint = ""): JournalEntry => ({ id, date: "2026-12-23", type: "appel", resume, decisions: "", actions: "", prochainPoint });
const journal: JournalEntry[] = [e("j1", "Point de fin d'année.", "2027-01-15")];

describe("enregistrerJournal : le journal d'accompagnement d'un créateur", () => {
  beforeEach(() => {
    mergeAppStateKey.mockReset();
    refreshNow.mockReset();
    getAppStateKey.mockReset().mockResolvedValue({});
  });

  it("n'écrit que le journal de ce créateur, puis fait relire la fiche une fois l'écriture finie", async () => {
    let finir: (ok: boolean) => void = () => {};
    mergeAppStateKey.mockReturnValue(new Promise<boolean>((r) => { finir = r; }));
    const fait = enregistrerJournal("créatrice a", journal, []);
    await vi.waitFor(() => expect(mergeAppStateKey).toHaveBeenCalled());
    expect(getAppStateKey).toHaveBeenCalledWith("creatorJournal", true);
    expect(mergeAppStateKey.mock.calls).toEqual([["creatorJournal", { "créatrice a": journal }]]);
    // Tant que la base n'a pas répondu, rien n'est relu : la relecture rendrait l'ancien journal.
    await Promise.resolve();
    expect(refreshNow).not.toHaveBeenCalled();
    finir(true);
    expect(await fait).toEqual(journal);
    expect(refreshNow).toHaveBeenCalledTimes(1);
  });

  it("un point noté par Alfred pendant que la fiche était ouverte reste, avec ce que Marc vient de changer", async () => {
    mergeAppStateKey.mockResolvedValue(true);
    const alfred = e("rdv-1", "Point fait.", "2027-02-02");
    getAppStateKey.mockResolvedValue({ "créatrice a": [alfred, ...journal], autre: [e("x", "à quelqu'un d'autre")] });
    const corrige = { ...journal[0], decisions: "On garde le rythme." };
    expect(await enregistrerJournal("créatrice a", [e("j2", "Message du jour."), corrige], journal)).toEqual([e("j2", "Message du jour."), alfred, corrige]);
    expect(Object.keys(mergeAppStateKey.mock.calls[0][1])).toEqual(["créatrice a"]);
  });

  it("supprimé ici : parti ; enlevé ou complété ailleurs sans être touché ici : la base a raison", () => {
    const [a, b, c] = [e("a", "A"), e("b", "B"), e("c", "C")];
    expect(fusionnerJournal([a, b, c], [b, c], [a, { ...b, actions: "ajouté par Alfred" }])).toEqual([{ ...b, actions: "ajouté par Alfred" }]);
    // Changé ici et enlevé ailleurs : ce que Marc vient d'écrire n'est pas perdu.
    expect(fusionnerJournal([a], [{ ...a, resume: "A complété" }], [])).toEqual([{ ...a, resume: "A complété" }]);
  });

  it("relecture impossible : rien n'est écrit", async () => {
    getAppStateKey.mockRejectedValue(new Error("réseau"));
    await expect(enregistrerJournal("créatrice a", journal, [])).rejects.toThrow("réseau");
    expect(mergeAppStateKey).not.toHaveBeenCalled();
  });

  it("écriture refusée : rien n'est relu, et l'échec est rendu", async () => {
    mergeAppStateKey.mockResolvedValue(false);
    expect(await enregistrerJournal("créatrice a", journal, [])).toBeNull();
    expect(refreshNow).not.toHaveBeenCalled();
  });

  it("écriture en erreur : l'erreur remonte, rien n'est relu", async () => {
    mergeAppStateKey.mockRejectedValue(new Error("réseau"));
    await expect(enregistrerJournal("créatrice a", journal, [])).rejects.toThrow("réseau");
    expect(refreshNow).not.toHaveBeenCalled();
  });
});

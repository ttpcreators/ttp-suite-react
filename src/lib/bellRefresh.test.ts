import { describe, expect, it } from "vitest";
import { BELL_MIN_GAP_MS, bellReadDue, onBellSignal, signalBell, signalBellKey } from "./bellRefresh";

describe("bellReadDue", () => {
  const t0 = 1_000_000;
  it("première lecture : tout de suite", () => {
    expect(bellReadDue({ now: t0, lastAt: 0, forced: false })).toBe(true);
  });
  it("ticks de 20 s : une lecture par minute au plus", () => {
    expect(bellReadDue({ now: t0 + 20_000, lastAt: t0, forced: false })).toBe(false);
    expect(bellReadDue({ now: t0 + 40_000, lastAt: t0, forced: false })).toBe(false);
    expect(bellReadDue({ now: t0 + BELL_MIN_GAP_MS, lastAt: t0, forced: false })).toBe(true);
  });
  it("retour dans l'app ou action : sans attendre", () => {
    expect(bellReadDue({ now: t0 + 1_000, lastAt: t0, forced: true })).toBe(true);
  });
});

describe("signalBell", () => {
  it("prévient pour une table lue par la cloche, pas pour les autres", () => {
    let n = 0;
    const off = onBellSignal(() => n++);
    signalBell("invoices");
    signalBell("briefs");
    signalBell("todos");
    signalBell("contacts");
    expect(n).toBe(2);
    signalBell();
    expect(n).toBe(3);
    off();
    signalBell("invoices");
    expect(n).toBe(3);
  });

  it("clés du blob : réglages et fins de contrat, pas les effacements", () => {
    let n = 0;
    const off = onBellSignal(() => n++);
    signalBellKey("notifPrefs");
    signalBellKey("contractDeadlines");
    signalBellKey("notifDismissed");
    signalBellKey("objectifs");
    expect(n).toBe(2);
    off();
  });

  it("un abonné en erreur ne bloque pas les autres", () => {
    let n = 0;
    const off1 = onBellSignal(() => {
      throw new Error("x");
    });
    const off2 = onBellSignal(() => n++);
    signalBell();
    expect(n).toBe(1);
    off1();
    off2();
  });
});

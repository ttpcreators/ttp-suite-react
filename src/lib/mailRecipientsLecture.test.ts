// @isole
import { describe, expect, it, vi } from "vitest";

const base = vi.hoisted(() => ({ panne: false }));
vi.mock("./supabase", () => {
  const lignes: Record<string, unknown[]> = { creators: [], creator_mail_settings: [], contacts: [{ brand: "Nova", person: "Nora Picard", email: "npicard@nova.fr" }] };
  const requete = (table: string) => {
    const rep = () => Promise.resolve(base.panne ? { data: null, error: { message: "hors connexion" } } : { data: lignes[table], error: null });
    const q: Record<string, unknown> = { then: (...a: Parameters<Promise<unknown>["then"]>) => rep().then(...a) };
    for (const m of ["select", "order", "neq", "range"]) q[m] = () => q;
    return q;
  };
  return { supabase: { from: requete } };
});

describe("les adresses proposées dans un mail", () => {
  it("restent proposées quand le réseau tombe, et se relisent à son retour", async () => {
    vi.useFakeTimers();
    const { getRecipients } = await import("./mailRecipients");
    expect(await getRecipients()).toHaveLength(1);
    base.panne = true;
    vi.advanceTimersByTime(60_000);
    expect(await getRecipients()).toHaveLength(1);
    expect(await getRecipients()).toHaveLength(1);
    vi.useRealTimers();
  });
});

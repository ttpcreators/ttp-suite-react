// @isole
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rendrePlace } from "./defilement";

/** Une zone qui, comme dans le navigateur, ne descend pas plus bas que son contenu. */
function zone(max: number) {
  let y = 0;
  const z = { max, get scrollTop() { return y; }, set scrollTop(v: number) { y = Math.min(v, z.max); } };
  return z;
}
const rendre = (z: ReturnType<typeof zone>, y: number) => rendrePlace(z as unknown as HTMLElement, y);

describe("rendrePlace", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("retrouve la place même si la page finit de charger après", () => {
    const z = zone(318);
    rendre(z, 368);
    expect(z.scrollTop).toBe(318);
    z.max = 606;
    vi.advanceTimersByTime(200);
    expect(z.scrollTop).toBe(368);
  });

  it("laisse la main dès que la personne défile", () => {
    const z = zone(318);
    rendre(z, 368);
    z.scrollTop = 100;
    z.max = 606;
    vi.advanceTimersByTime(3000);
    expect(z.scrollTop).toBe(100);
  });

  it("s'arrête au bout d'une seconde et demie, ou sur demande", () => {
    const z = zone(10);
    rendre(z, 368);
    vi.advanceTimersByTime(2000);
    z.max = 606;
    vi.advanceTimersByTime(2000);
    expect(z.scrollTop).toBe(10);
    const w = zone(10);
    rendre(w, 368)();
    w.max = 606;
    vi.advanceTimersByTime(500);
    expect(w.scrollTop).toBe(10);
  });
});

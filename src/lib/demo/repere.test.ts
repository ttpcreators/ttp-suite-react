// @isole
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RepereDemo } from "../../components/repere-demo";

const demo = vi.hoisted(() => ({ role: null as string | null }));
vi.mock("@/lib/demo/role", () => ({ roleDemo: () => demo.role }));
vi.mock("@/lib/supabase", () => ({ SUPABASE_URL: "https://exemple.supabase.co" }));
vi.mock("@/lib/i18n", () => ({ useT: () => (s: string) => s }));

describe("le repère de la démonstration", () => {
  beforeEach(() => void (demo.role = null));
  it("dit « Démo » et propose de quitter, dans les deux espaces", () => {
    for (const role of ["agency", "creator"]) {
      demo.role = role;
      const html = renderToStaticMarkup(createElement(RepereDemo));
      expect(html).toContain("Démo");
      expect(html).toContain("Quitter</button>");
    }
  });
  it("n'existe pas hors de la démonstration", () => {
    expect(renderToStaticMarkup(createElement(RepereDemo))).toBe("");
  });
});

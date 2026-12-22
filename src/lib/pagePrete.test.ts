// @isole
import { createElement, lazy, Suspense } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { lazyImport, preparerPage } from "./appUpdate";

const page = (texte: string) => ({ default: () => createElement("p", null, texte) });
const rendu = (Vue: ReturnType<typeof lazy>) =>
  renderToString(createElement(Suspense, { fallback: "chargement" }, createElement(Vue)));

describe("page préparée à l'avance", () => {
  it("s'affiche du premier coup, sans l'écran de chargement ni second téléchargement", async () => {
    const load = vi.fn(async () => page("prête"));
    const Vue = lazy(lazyImport(load, "essai-prete"));
    await preparerPage("essai-prete");
    await preparerPage("essai-prete");
    expect(rendu(Vue)).toContain("prête");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("sans préparation, passe par l'écran de chargement comme avant", () => {
    expect(rendu(lazy(lazyImport(async () => page("plus tard"), "essai-non")))).toContain("chargement");
  });

  it("un téléchargement raté n'est pas retenu : la page se charge à l'ouverture", async () => {
    let n = 0;
    lazyImport(async () => {
      if (n++ === 0) throw new Error("coupure");
      return page("ok");
    }, "essai-rate");
    await expect(preparerPage("essai-rate")).rejects.toThrow("coupure");
    await expect(preparerPage("essai-rate")).resolves.toBeUndefined();
    expect(n).toBe(2);
  });

  it("une clé inconnue ne fait rien", async () => {
    await expect(preparerPage("inconnue")).resolves.toBeUndefined();
  });
});

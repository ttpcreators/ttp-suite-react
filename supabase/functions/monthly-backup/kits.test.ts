import { afterEach, describe, expect, it, vi } from "vitest";
import { copierKits, KIT_MAX, kitsPublies } from "./kits.ts";

const SITE = "https://site.example";

/** Un faux site et un faux Drive. `pdf` : ce que répond chaque adresse de PDF. */
function faux(pdf: Record<string, () => Response>, pages: Record<string, () => Response> = {}) {
  const vu = { enCours: 0, ensemble: 0, ranges: [] as string[] };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    if (url in pages) return pages[url]();
    if (url === `${SITE}/sitemap.xml`) {
      return new Response(["nova", "nova/en", "lou"].map((p) => `<url><loc>${SITE}/mediakit/${p}/</loc></url>`).join(""));
    }
    if (url === `${SITE}/mediakit/nova/`) return new Response('<a href="/kits/nova.pdf">PDF</a>');
    if (url === `${SITE}/mediakit/nova/en/`) return new Response('<a href="/kits/nova-en.pdf">PDF</a><a href="/kits/nova.pdf">FR</a>');
    if (url === `${SITE}/mediakit/lou/`) return new Response('<a href="/kits/lou.pdf">PDF</a>');
    if (url === `${SITE}/mediakit/agence/`) return new Response("", { status: 404 });
    if (url in pdf) {
      vu.enCours++;
      vu.ensemble = Math.max(vu.ensemble, vu.enCours);
      return pdf[url]();
    }
    if (!init.method) return new Response(JSON.stringify({ files: url.includes("folder") && url.includes("Media") ? [{ id: "dossier-kits" }] : [] }));
    const corps = init.body instanceof Blob ? await init.body.text() : "";
    vu.ranges.push(/"name":"([^"]+)"/.exec(corps)?.[1] ?? url);
    vu.enCours--;
    return new Response(JSON.stringify({ id: "x" }));
  });
  return vu;
}
const pdf = (octets = 10) => () => new Response(new Uint8Array(octets));

describe("media kits de la sauvegarde", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("un PDF par page, français et anglais, sans deux fois la même adresse", async () => {
    faux({});
    expect(await kitsPublies(SITE)).toEqual([
      { nom: "nova.pdf", url: `${SITE}/kits/nova.pdf` },
      { nom: "nova-en.pdf", url: `${SITE}/kits/nova-en.pdf` },
      { nom: "lou.pdf", url: `${SITE}/kits/lou.pdf` },
    ]);
  });

  it("copie un par un : jamais deux PDF en mémoire ; un raté n'arrête pas les autres", async () => {
    const vu = faux({ [`${SITE}/kits/nova.pdf`]: pdf(), [`${SITE}/kits/nova-en.pdf`]: pdf(), [`${SITE}/kits/lou.pdf`]: pdf() });
    expect(await copierKits("jeton", "racine", await kitsPublies(SITE))).toEqual({ copies: 3, total: 3 });
    expect(vu.ranges).toEqual(["nova.pdf", "nova-en.pdf", "lou.pdf"]);
    expect(vu.ensemble).toBe(1);

    vi.spyOn(console, "error").mockImplementation(() => {});
    const casse = faux({
      [`${SITE}/kits/nova.pdf`]: () => new Response("", { status: 404 }),
      [`${SITE}/kits/nova-en.pdf`]: () => { throw new Error("coupé"); },
      [`${SITE}/kits/lou.pdf`]: pdf(),
    });
    expect(await copierKits("jeton", "racine", await kitsPublies(SITE))).toEqual({ copies: 1, total: 3 });
    expect(casse.ranges).toEqual(["lou.pdf"]);
  });

  it("le site répond mal : la copie ne dit jamais que tout y est", async () => {
    const panne = () => new Response("", { status: 503 });
    faux({}, { [`${SITE}/sitemap.xml`]: panne });
    await expect(kitsPublies(SITE)).rejects.toThrow("503");
    faux({ [`${SITE}/kits/lou.pdf`]: pdf() }, { [`${SITE}/mediakit/nova/`]: panne, [`${SITE}/mediakit/nova/en/`]: () => { throw new Error("coupé"); } });
    const kits = await kitsPublies(SITE);
    expect(kits.map((k) => [k.nom, !!k.url])).toEqual([["nova.pdf", false], ["nova-en.pdf", false], ["lou.pdf", true]]);
    expect(await copierKits("jeton", "racine", kits)).toEqual({ copies: 1, total: 3 });
  });

  it("un PDF trop lourd est laissé sans être chargé, et la copie s'arrête à l'heure", async () => {
    const lourd = new Response(new Uint8Array(1), { headers: { "content-length": String(KIT_MAX + 1) } });
    const charge = vi.spyOn(lourd, "arrayBuffer");
    faux({ [`${SITE}/kits/nova.pdf`]: () => lourd, [`${SITE}/kits/nova-en.pdf`]: pdf(), [`${SITE}/kits/lou.pdf`]: pdf() });
    const kits = await kitsPublies(SITE);
    expect(await copierKits("jeton", "racine", kits)).toEqual({ copies: 2, total: 3 });
    expect(charge).not.toHaveBeenCalled();
    let t = 0;
    expect(await copierKits("jeton", "racine", kits.slice(1), { delai: 15, maintenant: () => (t += 10) })).toEqual({ copies: 1, total: 2 });
  });
});

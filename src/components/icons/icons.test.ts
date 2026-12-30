import { describe, expect, it } from "vitest";

/** Sans équivalent chez Apple : ces icônes gardent le dessin libre, même dans l'app iPhone. */
const SANS_SYMBOLE = new Set(["TtpAgent", "Bot", "PiggyBank", "Unlink", "LoaderCircle", "CheckCheck"]);
/** Symboles qu'Apple réserve à ses propres produits (Messages, FaceTime, Safari, iPhone…). */
const RESERVES = /^(message|ellipsis\.message|plus\.message|video|safari|iphone|ipad|applewatch|airpods|macbook|homepod|appletv|icloud|apple)(\.|$)/;

const textes = import.meta.glob<string>("/src/**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true });
const lire = (f: string) => textes[f];
const fichiers = Object.keys(textes).filter((f) => !/\.test\.tsx?$/.test(f) && !f.startsWith("/src/components/icons/"));
const noms = (bloc: string) => bloc.split(",").map((n) => n.replace(/\/\/.*$/gm, "").trim()).filter((n) => n && !n.startsWith("type "));

describe("icônes : un seul style partout", () => {
  const index = lire("/src/components/icons/index.ts");
  const maison = new Set(noms(index.slice(index.indexOf("export {") + 8, index.lastIndexOf("}"))).map((n) => n.split(" as ").pop()!.trim()));

  it("toute icône importée est une des nôtres, jamais celle de lucide par défaut", () => {
    const autres = new Set<string>();
    for (const f of fichiers)
      for (const [, bloc] of lire(f).matchAll(/import\s*\{([^}]*)\}\s*from\s*"@\/components\/icons"/g))
        for (const n of noms(bloc)) {
          const nom = n.split(" as ")[0].trim();
          if (nom !== "LucideIcon" && !maison.has(nom)) autres.add(`${nom} (${f})`);
        }
    expect(fichiers.length).toBeGreaterThan(100);
    expect([...autres]).toEqual([]);
  });

  it("personne n'importe une icône directement de lucide-react", () => {
    const directs = fichiers.filter((f) => [...lire(f).matchAll(/import\s*(type\s*)?\{([^}]*)\}\s*from\s*"lucide-react"/g)].some(([, type, bloc]) => !type && noms(bloc).length > 0));
    expect(directs).toEqual([]);
  });

  it("chaque icône a son symbole Apple pour l'app iPhone, jamais un symbole réservé", () => {
    const dessins = [...lire("/src/components/icons/ttp-icons.tsx").matchAll(/^export const (\w+) = (?:dessin|signe)\("(\w+)", (null|"([^"]+)")/gm)];
    expect(dessins.length).toBeGreaterThan(150);
    expect(dessins.filter(([, nom, affiche]) => nom !== affiche).map((d) => d[1])).toEqual([]);
    expect(dessins.filter((d) => d[3] === "null" && !SANS_SYMBOLE.has(d[1])).map((d) => d[1])).toEqual([]);
    expect(dessins.filter((d) => d[4] && RESERVES.test(d[4])).map((d) => `${d[1]} : ${d[4]}`)).toEqual([]);
  });

  it("les widgets iPhone n'utilisent pas non plus de symbole réservé", () => {
    const swift = Object.values(import.meta.glob<string>("/ios/App/TTPWidgets/*.swift", { query: "?raw", import: "default", eager: true })).join("\n");
    const symboles = [...swift.matchAll(/"([a-z0-9]+(?:\.[a-z0-9]+)*)"/g)].map((m) => m[1]);
    expect(symboles).toContain("paperplane");
    expect(symboles.filter((s) => RESERVES.test(s))).toEqual([]);
  });
});

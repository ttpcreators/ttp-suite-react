import { describe, expect, it } from "vitest";

/** Les seules icônes au trait : des signes sans corps, comme chez Apple. Le reste est plein. */
const AU_TRAIT = new Set([
  "X", "Check", "Plus", "Minus", "ChevronRight", "ChevronDown", "ChevronLeft", "ChevronUp", "ChevronsUpDown",
  "ArrowUpRight", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "ArrowDownLeft", "ArrowLeftRight",
  "RefreshCw", "RotateCcw", "RotateCw", "Repeat", "Undo2", "Search", "SearchCheck", "List", "ListFilter",
  "AlignLeft", "Type", "Hash", "AtSign", "Link2", "Unlink", "Paperclip", "TrendingUp", "TrendingDown",
  "Activity", "Maximize2", "MoreHorizontal", "Euro", "Code2", "Circle", "CircleDashed", "LoaderCircle",
  "CheckCheck",
]);

const textes = import.meta.glob<string>("/src/**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true });
const lire = (f: string) => textes[f];
const fichiers = Object.keys(textes).filter((f) => !/\.test\.tsx?$/.test(f) && !f.startsWith("/src/components/icons/"));
const noms = (bloc: string) => bloc.split(",").map((n) => n.replace(/\/\/.*$/gm, "").trim()).filter((n) => n && !n.startsWith("type "));

describe("icônes : un seul style partout", () => {
  const index = lire("/src/components/icons/index.ts");
  const pleines = new Set(noms(index.slice(index.indexOf("export {") + 8, index.lastIndexOf("}"))).map((n) => n.split(" as ").pop()!.trim()));

  it("toute icône importée est pleine, ou fait partie des signes au trait", () => {
    const autres = new Set<string>();
    for (const f of fichiers)
      for (const [, bloc] of lire(f).matchAll(/import\s*\{([^}]*)\}\s*from\s*"@\/components\/icons"/g))
        for (const n of noms(bloc)) {
          const nom = n.split(" as ")[0].trim();
          if (nom !== "LucideIcon" && !pleines.has(nom) && !AU_TRAIT.has(nom)) autres.add(`${nom} (${f})`);
        }
    expect(fichiers.length).toBeGreaterThan(100);
    expect([...autres]).toEqual([]);
  });

  it("personne n'importe une icône directement de lucide-react", () => {
    const directs = fichiers.filter((f) => [...lire(f).matchAll(/import\s*(type\s*)?\{([^}]*)\}\s*from\s*"lucide-react"/g)].some(([, type, bloc]) => !type && noms(bloc).length > 0));
    expect(directs).toEqual([]);
  });
});

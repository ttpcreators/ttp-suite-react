/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from "vite";
import { configDefaults } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import { createHash } from "crypto";
import { readdirSync, readFileSync } from "fs";

// Numéro de cette mise en ligne : l'app compare le sien à `version.json` (src/lib/appUpdate.ts).
const APP_VERSION = (process.env.GITHUB_SHA || Date.now().toString(36)).slice(0, 12);
const appVersion = (): Plugin => ({
  name: "ttp-app-version",
  apply: "build",
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ v: APP_VERSION }) });
  },
});

// CSP des pages construites : les scripts viennent de l'app elle-même ('self'), plus les
// scripts écrits dans la page (le thème de index.html), autorisés par leur empreinte calculée
// ici. Seulement au build : le serveur de dev ajoute ses propres scripts dans la page.
const scriptSrcCsp = (): Plugin => ({
  name: "ttp-csp-script-src",
  apply: "build",
  transformIndexHtml: {
    order: "post",
    handler(html) {
      const empreintes = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(
        (m) => `'sha256-${createHash("sha256").update(m[1]).digest("base64")}'`,
      );
      const scriptSrc = ["script-src 'self'", ...empreintes].join(" ");
      let pose = false;
      const out = html.replace(/(<meta http-equiv="Content-Security-Policy" content=")([^"]*)(")/, (_m, avant: string, csp: string, apres: string) => {
        pose = true;
        return `${avant}${csp.replace(/;\s*script-src[^;]*/, "")}; ${scriptSrc}${apres}`;
      });
      if (!pose) throw new Error("CSP absente de la page : balise Content-Security-Policy attendue");
      return out;
    },
  },
});

// Tests : sans isolement (un worker réutilisé pour plusieurs fichiers), 6 fois plus rapide.
// Sauf les fichiers qui remplacent un module ou un objet global (vi.mock, vi.spyOn,
// globalThis…) et ceux marqués « @isole » (ils comptent sur un module neuf) gardent chacun leur worker, sinon leurs faux objets déteignent
// sur les fichiers voisins. La liste se refait à chaque lancement.
const DOSSIERS_IGNORES = new Set(["node_modules", "dist", ".git", ".claude"]);
const MODIFIE_LE_MONDE = /vi\.(mock|doMock|stubGlobal|stubEnv|hoisted|useFakeTimers|spyOn|setSystemTime)|globalThis|localStorage|process\.env|Deno\.|@isole/;
function testsAIsoler(dossier = "."): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dossier, { withFileTypes: true })) {
    if (DOSSIERS_IGNORES.has(e.name)) continue;
    const chemin = dossier === "." ? e.name : `${dossier}/${e.name}`;
    if (e.isDirectory()) out.push(...testsAIsoler(chemin));
    else if (/\.test\.tsx?$/.test(e.name) && MODIFIE_LE_MONDE.test(readFileSync(chemin, "utf8"))) out.push(chemin);
  }
  return out;
}

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  base: "./",
  plugins: [react(), tailwindcss(), appVersion(), scriptSrcCsp()],
  define: { __APP_VERSION__: JSON.stringify(command === "build" ? APP_VERSION : "dev") },
  // Les copies de travail des agents (.claude/worktrees) ne sont pas testées avec l'app.
  test: (() => {
    const exclude = [...configDefaults.exclude, ".claude/**"];
    const isoles = command === "serve" ? testsAIsoler() : [];
    return {
      exclude,
      projects: [
        { extends: true, test: { name: "purs", isolate: false, exclude: [...exclude, ...isoles] } },
        ...(isoles.length ? [{ extends: true, test: { name: "isoles", include: isoles } }] : []),
      ],
    };
  })(),
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      // Deux pages : l'app, et l'accord du connecteur Claude (/connecteur/).
      input: {
        main: path.resolve(import.meta.dirname, "index.html"),
        connecteur: path.resolve(import.meta.dirname, "connecteur/index.html"),
      },
      output: {
        // Vendors STABLES isolés du code applicatif : comme on déploie en continu sur
        // `main`, chaque push n'invalide plus le gros socle React/motion en cache
        // navigateur — seul le chunk applicatif modifié est re-téléchargé.
        manualChunks(id) {
          if (
            id.includes("node_modules/react/") ||
            id.includes("node_modules/react-dom/") ||
            id.includes("node_modules/scheduler/")
          )
            return "react";
          if (id.includes("node_modules/motion") || id.includes("node_modules/framer-motion")) return "motion";
        },
      },
    },
  },
}));

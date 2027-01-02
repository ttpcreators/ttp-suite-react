// ============================================================================
// ttp-mcp/memoire.ts : relire la mémoire d'Alfred sans son Mac (demandes de Marc, 1er décembre 2026 et
// 1er janvier 2027 : « joignable, peu importe où je suis »). Son programme la dépose seul, chaque heure
// (agents/alfred/sauvegarde.mjs, alfred-pont/sauvegarde.ts) ; ici on la lit : depuis l'appli Claude sur un
// téléphone, même iMac éteint, ou par Alfred pour retrouver une vieille note ou la version d'un autre jour.
// Réservé au compte de Marc : ses échanges avec Alfred y sont.
// ============================================================================

import type { AdminTool } from "./admin.ts";
import { nomAuteur } from "../_shared/auteurEnvoi.ts";
import { porteurDeNom } from "../_shared/dealsEquipe.ts";
import { archivesGardees, joursGardes, lireArchive, lireCopie, lireEtat } from "../_shared/sauvegardeAgentDb.ts";
import { archiveSure, fiches, jourSur } from "../_shared/sauvegardeAgent.ts";

const ok = (text: string) => ({ text });
const fail = (text: string) => ({ text, isError: true });
const simple = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const quand = (iso: string) => new Date(iso).toLocaleString("fr-FR", { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
const LIGNES_MAX = 40, TEXTE_MAX = 60_000;

/** Les lignes qui contiennent tous les mots, avec le nom de la fiche. */
function trouver(fiches: { nom: string; contenu: string }[], cherche: string): string[] {
  const mots = simple(cherche).split(/\s+/).filter(Boolean);
  return fiches.flatMap((f) => f.contenu.split("\n").filter((l) => mots.every((m) => simple(`${f.nom} ${l}`).includes(m)) && l.trim()).map((l) => `- ${f.nom} : ${l.trim().slice(0, 400)}`));
}

const lireSauvegarde: AdminTool = {
  name: "lire_sauvegarde",
  title: "Lire la mémoire d'Alfred",
  description:
    "Marc seulement. Toute la mémoire d'Alfred (carnet, fiches des marques et des personnes, rappels, consignes, échanges), sauvegardée chaque heure, lisible même si son Mac est éteint. Sans rien : quand, combien, et la liste. `cherche` : les lignes qui contiennent ces mots, dans la mémoire du jour et les vieilles conversations. `nom` : une fiche entière (ou « conversation-2026-12.md », une archive d'un mois). `jour` AAAA-MM-JJ : la version de ce jour là (30 jours gardés, puis la première de chaque mois pendant un an).",
  inputSchema: {
    type: "object",
    properties: {
      nom: { type: "string", description: "Une fiche, telle que la liste la donne (« etat/memoire.md »)" },
      cherche: { type: "string", description: "Un ou plusieurs mots : un nom, une marque, une décision" },
      jour: { type: "string", description: "AAAA-MM-JJ (facultatif : la version de ce jour là)" },
    },
    additionalProperties: false,
  },
  founder: true,
  run: async (sb, ctx, a) => {
    if (porteurDeNom((await nomAuteur(sb, ctx.userId))?.nom) !== "marc") return fail("La mémoire d'Alfred contient les échanges de Marc avec lui : elle se lit depuis le compte de Marc.");
    const jour = String(a.jour ?? "").trim() || undefined;
    if (jour && !jourSur(jour)) return fail("Le jour s'écrit AAAA-MM-JJ.");
    const nom = String(a.nom ?? "").trim(), cherche = String(a.cherche ?? "").trim();
    if (archiveSure(nom)) {
      const t = await lireArchive(sb, nom);
      return t === null ? fail(`Pas d'archive ${nom}.`) : ok(t.length > TEXTE_MAX ? `(la fin seulement, l'archive est longue : sers toi de \`cherche\`)\n${t.slice(-TEXTE_MAX)}` : t);
    }
    const memoire = await lireCopie(sb, jour);
    if (!memoire) return fail(jour ? `Pas de copie le ${jour}. Jours gardés : ${(await joursGardes(sb)).join(", ") || "aucun"}.` : "Aucune sauvegarde pour l'instant.");
    if (cherche) {
      const archives = jour ? [] : await Promise.all((await archivesGardees(sb)).slice(0, 6).map(async (n) => ({ nom: n, contenu: (await lireArchive(sb, n)) ?? "" })));
      const lignes = trouver([...memoire.fichiers.filter((f) => /\.(md|txt)$/.test(f.nom)), ...archives], cherche);
      return ok(lignes.length ? `${lignes.slice(0, LIGNES_MAX).join("\n")}${lignes.length > LIGNES_MAX ? `\n(${lignes.length - LIGNES_MAX} autres lignes : ajoute un mot pour préciser)` : ""}` : `Rien sur « ${cherche} » dans sa mémoire.`);
    }
    if (nom) {
      const f = memoire.fichiers.find((x) => x.nom === nom) ?? memoire.fichiers.find((x) => simple(x.nom).endsWith(`/${simple(nom).replace(/\.md$/, "")}.md`));
      return f ? ok(f.contenu || "(fiche vide)") : fail(`Pas de fiche ${nom}. Sans nom, tu as la liste.`);
    }
    const [etat, jours, archives] = await Promise.all([lireEtat(sb), joursGardes(sb), archivesGardees(sb)]);
    return ok([
      `# La mémoire d'Alfred`, `Sauvegardée ${quand(memoire.le)}, depuis ${memoire.mac} : ${fiches(memoire.fichiers).length} fiches${etat ? `, ${Math.round(etat.octets / 1024)} Ko` : ""}.`,
      "", ...fiches(memoire.fichiers).map((f) => `- ${f.nom} · ${new Date(f.modifie).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short" })}`),
      "", `Autres jours : ${jours.slice(0, 40).join(", ") || "aucun"}.`, ...(archives.length ? [`Vieilles conversations : ${archives.join(", ")}.`] : []),
    ].join("\n"));
  },
};

export const MEMOIRE_TOOLS: AdminTool[] = [lireSauvegarde];

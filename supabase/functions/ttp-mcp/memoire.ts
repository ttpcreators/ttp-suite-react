// ============================================================================
// ttp-mcp/memoire.ts : la mémoire d'Alfred sauvegardée hors de l'iMac (demande de Marc, 1er
// décembre 2026). `sauver_memoire` dépose ses fichiers de travail dans le stockage privé
// `backups` (alfred/dernier/… et une copie datée, gardée 30 jours) ; `lire_sauvegarde` les rend
// (liste, ou un fichier), pour tout remettre en place si le disque de l'iMac lâche.
// Fondateurs seulement ; seuls les fichiers de FICHIERS_SAUVES passent (_shared/sauvegardeAgent.ts).
// ============================================================================

import type { AdminTool } from "./admin.ts";
import { FICHIERS_SAUVES, TAILLE_MAX, cheminSauvegarde, joursAEffacer, nomDepuisChemin } from "../_shared/sauvegardeAgent.ts";

const ok = (text: string) => ({ text });
const fail = (text: string) => ({ text, isError: true });
const BUCKET = "backups";
const jourParis = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });

const sauverMemoire: AdminTool = {
  name: "sauver_memoire",
  title: "Sauvegarder la mémoire d'Alfred",
  description: `Fondateurs. Dépose les fichiers de travail d'Alfred (sa mémoire, la voix LinkedIn de Marc, ses rappels, délégations, raccourcis, pièges d'examen…) dans le stockage privé de l'app, pour qu'ils survivent si l'iMac lâche. À appeler chaque soir, au bilan du soir, avec le contenu EXACT de chaque fichier lu (Read). Fichiers permis : ${FICHIERS_SAUVES.join(", ")}. Garde aussi une copie datée, 30 jours.`,
  inputSchema: {
    type: "object",
    properties: {
      fichiers: {
        type: "array",
        maxItems: FICHIERS_SAUVES.length,
        items: { type: "object", properties: { nom: { type: "string", enum: [...FICHIERS_SAUVES] }, contenu: { type: "string" } }, required: ["nom", "contenu"], additionalProperties: false },
      },
    },
    required: ["fichiers"],
    additionalProperties: false,
  },
  write: true,
  founder: true,
  run: async (sb, _c, a) => {
    const fichiers = Array.isArray(a.fichiers) ? (a.fichiers as { nom?: unknown; contenu?: unknown }[]) : [];
    if (!fichiers.length) return fail("Aucun fichier donné.");
    const jour = jourParis();
    const faits: string[] = [];
    const rates: string[] = [];
    for (const f of fichiers) {
      const nom = String(f.nom ?? "");
      const contenu = String(f.contenu ?? "");
      const dernier = cheminSauvegarde(nom);
      const date = cheminSauvegarde(nom, jour);
      if (!dernier || !date) { rates.push(`${nom} (nom non permis)`); continue; }
      if (contenu.length > TAILLE_MAX) { rates.push(`${nom} (trop long)`); continue; }
      const corps = new Blob([contenu], { type: "text/plain;charset=utf-8" });
      const [r1, r2] = await Promise.all([
        sb.storage.from(BUCKET).upload(dernier, corps, { upsert: true, contentType: "text/plain;charset=utf-8" }),
        sb.storage.from(BUCKET).upload(date, corps, { upsert: true, contentType: "text/plain;charset=utf-8" }),
      ]);
      if (r1.error || r2.error) rates.push(`${nom} (${(r1.error ?? r2.error)?.message ?? "erreur"})`);
      else faits.push(`${nom} (${contenu.split("\n").length} lignes)`);
    }
    // Les copies datées de plus de 30 jours partent.
    try {
      const { data: dossiers } = await sb.storage.from(BUCKET).list("alfred/historique", { limit: 200 });
      for (const j of joursAEffacer(((dossiers ?? []) as { name: string }[]).map((d) => d.name), jour)) {
        const { data: liste } = await sb.storage.from(BUCKET).list(`alfred/historique/${j}`, { limit: 100 });
        const chemins = ((liste ?? []) as { name: string }[]).map((x) => `alfred/historique/${j}/${x.name}`);
        if (chemins.length) await sb.storage.from(BUCKET).remove(chemins);
      }
    } catch {
      // le ménage ne bloque jamais la sauvegarde
    }
    return rates.length && !faits.length
      ? fail(`Rien n'est sauvegardé : ${rates.join(", ")}.`)
      : ok(`Sauvegardé le ${jour} : ${faits.join(", ")}.${rates.length ? ` Non sauvegardé : ${rates.join(", ")}.` : ""}`);
  },
};

const lireSauvegarde: AdminTool = {
  name: "lire_sauvegarde",
  title: "Lire la sauvegarde d'Alfred",
  description: "Fondateurs. Sans nom : la liste des fichiers sauvegardés d'Alfred et leur date. Avec `nom` (et `jour` AAAA-MM-JJ pour une copie datée) : le contenu exact, pour remettre un fichier en place après une panne de l'iMac ou une erreur.",
  inputSchema: { type: "object", properties: { nom: { type: "string", enum: [...FICHIERS_SAUVES] }, jour: { type: "string", description: "AAAA-MM-JJ (facultatif : la copie de ce jour là)" } }, additionalProperties: false },
  founder: true,
  run: async (sb, _c, a) => {
    const nom = String(a.nom ?? "");
    if (!nom) {
      const { data, error } = await sb.storage.from(BUCKET).list("alfred/dernier", { limit: 100 });
      if (error) return fail(`Sauvegarde illisible : ${error.message}`);
      const lignes = ((data ?? []) as { name: string; updated_at?: string }[]).map((f) => `- ${nomDepuisChemin(f.name)} · ${String(f.updated_at ?? "").slice(0, 16).replace("T", " ")}`);
      return ok(lignes.length ? `# Sauvegarde d'Alfred\n${lignes.join("\n")}` : "Aucune sauvegarde pour l'instant.");
    }
    const jour = /^\d{4}-\d{2}-\d{2}$/.test(String(a.jour ?? "")) ? String(a.jour) : undefined;
    const chemin = cheminSauvegarde(nom, jour);
    if (!chemin) return fail("Nom de fichier non permis.");
    const { data, error } = await sb.storage.from(BUCKET).download(chemin);
    if (error || !data) return fail(`Pas de sauvegarde pour ${nom}${jour ? ` le ${jour}` : ""}.`);
    return ok(await data.text());
  },
};

export const MEMOIRE_TOOLS: AdminTool[] = [sauverMemoire, lireSauvegarde];

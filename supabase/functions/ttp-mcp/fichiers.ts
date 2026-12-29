// ============================================================================
// ttp-mcp/fichiers.ts : chercher et lire un fichier de la copie Google Drive (demande de Marc,
// 29 décembre 2026). LECTURE SEULE, fondateurs seulement (factures et contrats).
//   • sans `id` : la liste des fichiers copiés (contrats, factures, captures, PDF des mails…),
//     filtrée par créateur, marque, type, mois ou mots ;
//   • avec `id` : le texte du fichier. Un scan ou une image n'a pas de texte : l'outil dit comment l'ouvrir.
// Registre : table `fichiers_copies` (sql/2026-12-29-copie-fichiers.sql), écrite par copie-fichiers.
// ============================================================================

import type { AdminTool } from "./admin.ts";
import { externe, externeLigne } from "../_shared/contenuExterne.ts";
import { titleCase } from "../_shared/controle.ts";
import { capturable } from "../_shared/capturesStats.ts";
import { DOSSIERS, type Genre, GENRES, plier } from "../_shared/copieFichiers.ts";
import { DriveFail, lireFichier } from "../_shared/drive.ts";
import { getAccessToken } from "../_shared/google.ts";
import { nomDuRoster } from "../_shared/nomRoster.ts";
import { str, couper } from "../_shared/texteSur.ts";
import { extraireTexte } from "../_shared/texteFichier.ts";

const ok = (text: string) => ({ text });
const fail = (text: string) => ({ text, isError: true });
const COLONNES = "id, cle, source, sens, createur, marque, genre, nom, objet, jour, mime, octets, boite, fil, drive_id";
type Copie = {
  id: string; cle: string; source: string; sens: string; createur: string | null; marque: string | null; genre: Genre; nom: string; objet: string | null;
  jour: string; mime: string | null; octets: number | null; boite: string | null; fil: string | null; drive_id: string;
};
const SENS: Record<string, string> = { recu: "reçu par mail", envoye: "envoyé par mail", depose: "déposé dans l'app" };
const lien = (id: string) => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;
/** Caractères rendus par appel : un long contrat se lit en plusieurs fois (`debut`). */
const PAGE = 18_000;
const LISIBLE_MAX = 15 * 1024 * 1024;

const fichiers: AdminTool = {
  name: "fichiers",
  title: "Chercher et lire un fichier de l'agence",
  description:
    "Cherche dans la copie des fichiers de l'agence (Google Drive) : contrats, factures, devis, briefs, captures, bilans déposés dans l'app, et PDF ou Word des mails reçus et envoyés. Filtres au choix : createur, marque, type, mois (AAAA-MM), texte (mots du nom du fichier ou de l'objet du mail). Rend la date, le nom, d'où il vient et un id. Avec id : le texte du fichier (un long document se lit en plusieurs fois avec debut). Lecture seule : rien ne se modifie ni ne se supprime ici. La copie date de la nuit dernière : un fichier du jour se cherche dans l'app ou dans les mails. Ne recopie jamais un IBAN, une adresse ou un cachet dans un message à un créateur ou à une marque.",
  inputSchema: {
    type: "object",
    properties: {
      createur: { type: "string", description: "Nom du créateur, tel qu'au roster" },
      marque: { type: "string" },
      type: { type: "string", enum: GENRES },
      mois: { type: "string", description: "AAAA-MM" },
      texte: { type: "string", description: "Mots du nom du fichier ou de l'objet du mail" },
      limite: { type: "number", description: "20 par défaut, 60 au plus" },
      id: { type: "string", description: "L'id d'un fichier de la liste : rend son texte" },
      debut: { type: "number", description: "Avec id : où reprendre un long document (donné par l'appel précédent)" },
    },
    additionalProperties: false,
  },
  founder: true,
  run: async (sb, _c, a) => {
    const id = str(a.id, 60);
    if (id) {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return fail("id attendu : celui que rend la liste de cet outil.");
      const { data, error } = await sb.from("fichiers_copies").select(COLONNES).eq("id", id).eq("etat", "copie").maybeSingle();
      if (error) return fail("Lecture impossible : réessaie dans un instant.");
      const f = data as Copie | null;
      if (!f) return fail("Fichier inconnu : reprends l'id dans la liste.");
      const tete = `# ${externeLigne("nom de fichier", f.nom)}\n${ligne(f)}\nDans Drive (compte de l'agence) : ${lien(f.drive_id)}`;
      if (Number(f.octets ?? 0) > LISIBLE_MAX) return ok(`${tete}\n\nFichier de plus de 15 Mo : à ouvrir dans Drive.`);
      let octets: Uint8Array | null;
      try {
        octets = await lireFichier(await getAccessToken(sb), f.drive_id);
      } catch (e) {
        return fail(e instanceof DriveFail && e.code === "autorisation_manquante" ? "Drive n'est pas autorisé : reconnecter Google dans Planning." : "Drive n'a pas répondu : réessaie dans un instant.");
      }
      if (!octets) return fail("Ce fichier n'est plus dans Drive (supprimé à la main).");
      const texte = await extraireTexte(octets, f.nom, f.mime).catch(() => "");
      if (texte.replace(/\s/g, "").length < 40) return ok(`${tete}\n\nPas de texte dedans (image ou scan). Pour le voir : ${commentVoir(f)}`);
      const debut = Math.max(0, Math.floor(Number(a.debut) || 0));
      if (debut >= texte.length) return ok(`${tete}\n\nFin du document (${texte.length} signes).`);
      const morceau = couper(texte.slice(debut), PAGE);
      const suite = debut + morceau.length < texte.length ? `\n\nSuite : même id avec debut ${debut + morceau.length} (${texte.length} signes en tout).` : "";
      return ok(`${tete}\n\n${externe(`fichier « ${couper(f.nom, 80)} »`, morceau)}${suite}`);
    }

    let q = sb.from("fichiers_copies").select(COLONNES, { count: "exact" }).eq("etat", "copie");
    const filtres: string[] = [];
    if (str(a.createur, 80)) {
      const { data: roster, error } = await sb.from("creators").select("name");
      if (error) return fail("Lecture du roster impossible : réessaie dans un instant.");
      const r = nomDuRoster(str(a.createur, 80), ((roster ?? []) as { name: string }[]).map((x) => x.name));
      if (!r || "erreur" in r) return fail(r?.erreur ?? "Créateur manquant.");
      q = q.eq("createur", r.nom);
      filtres.push(titleCase(r.nom));
    }
    const type = str(a.type, 20);
    if (type) {
      if (!(GENRES as string[]).includes(type)) return fail(`type : ${GENRES.join(", ")}.`);
      q = q.eq("genre", type);
      filtres.push(DOSSIERS[type as Genre].toLowerCase());
    }
    const mois = str(a.mois, 7);
    if (mois) {
      const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(mois);
      if (!m) return fail("mois attendu : AAAA-MM.");
      q = q.gte("jour", `${mois}-01`).lt("jour", new Date(Date.UTC(Number(m[1]), Number(m[2]), 1)).toISOString().slice(0, 10));
      filtres.push(mois);
    }
    // Chaque mot doit s'y trouver ; `recherche` est écrit sans accents ni majuscules, lettres et chiffres seulement.
    for (const mot of plier(`${str(a.marque, 80)} ${str(a.texte, 120)}`).split(" ").filter(Boolean).slice(0, 8)) {
      q = q.like("recherche", `%${mot}%`);
      filtres.push(`« ${mot} »`);
    }
    const limite = Math.min(60, Math.max(1, Math.floor(Number(a.limite) || 20)));
    const { data, error, count } = await q.order("jour", { ascending: false }).order("id").limit(limite);
    if (error) return fail(/fichiers_copies/.test(error.message) ? "La copie des fichiers n'est pas encore en place." : "Lecture impossible : réessaie dans un instant.");
    const lignes = (data ?? []) as Copie[];
    if (!lignes.length) return ok(`Aucun fichier${filtres.length ? ` pour ${filtres.join(", ")}` : ""}. La copie date de la nuit dernière : regarde aussi dans l'app et dans les mails.`);
    const total = count ?? lignes.length;
    return ok([
      `# Fichiers${filtres.length ? ` · ${filtres.join(", ")}` : ""} · ${total}`,
      ...lignes.map((f) => `- ${ligne(f)}\n  ${externeLigne("nom", f.nom)}${f.objet ? ` ${externeLigne("objet", couper(f.objet, 120))}` : ""}\n  id ${f.id}`),
      total > lignes.length ? `… ${total - lignes.length} de plus : ajoute un filtre ou une limite.` : "",
    ].filter(Boolean).join("\n"));
  },
};

/** Une ligne lisible : date, type, à qui, d'où il vient. */
function ligne(f: Copie): string {
  return [f.jour, DOSSIERS[f.genre] ?? "Autres", f.createur ? titleCase(f.createur) : "Agence", f.marque ? externeLigne("marque", f.marque) : "", SENS[f.sens] ?? ""].filter(Boolean).join(" · ");
}

/** Comment ouvrir un scan ou une image, par les chemins qui existent déjà sur l'iMac. */
function commentVoir(f: Copie): string {
  if (f.source === "mail" && f.boite && f.fil) return `la pièce jointe du mail (boîte ${f.boite}, fil ${f.fil}).`;
  if (capturable(f.cle.replace(/^app:/, ""))) return "captures_stats avec le nom du créateur, qui donne la commande.";
  return "le lien Drive ci-dessus.";
}

export const FICHIERS_TOOLS: AdminTool[] = [fichiers];

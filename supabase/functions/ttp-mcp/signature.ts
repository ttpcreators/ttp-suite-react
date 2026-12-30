// ============================================================================
// ttp-mcp/signature.ts : signer et parapher un PDF au nom de Marc ou de Gianni (demande de Marc,
// 29 décembre 2026 : « que le bot Alfred puisse le faire à ma place »). Fondateurs seulement.
//   • `signer_document` avec `apercu` LIT le document et dit où la signature tombera, sans rien écrire ;
//   • sans `apercu`, il range une copie signée dans Documents. L'original ne change jamais, et rien
//     ne part : renvoyer le document reste un brouillon, validé à part.
// Trois sûretés :
//   • un agent ne signe qu'après une carte validée (_shared/verrouAgent.ts), avec la signature de la
//     personne qui a validé, jamais une autre (ctx.validePar, posé par verrou.ts) ;
//   • `empreinte` : la copie signée est celle du document lu à l'aperçu, ou rien ;
//   • la carte est écrite par le serveur d'après le document lui même (carteSignature).
// La signature se trace une fois dans l'app (« + » › Signer un document). Règles : _shared/signature.ts.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import type { AdminTool } from "./admin.ts";
import type { Ctx } from "./oauth.ts";
import { attachmentFromThread, parseMailBox } from "./gmail.ts";
import { externe } from "../_shared/contenuExterne.ts";
import { ligneOuvrir, lignePage } from "../_shared/lienApp.ts";
import { deepLinkUrl } from "../_shared/pushPayload.ts";
import {
  avecTextes, dateDuJour, dejaCertifie, imageEnPdf, lirePage, lireTrace, motVoisin, nomSigne, placesParaphes, placeSignature, tamponner, type PageLue, type Tampon, type Trace,
} from "../_shared/signature.ts";
import { str } from "../_shared/texteSur.ts";

type Json = Record<string, unknown>;
type Args = Record<string, unknown>;
const ok = (text: string) => ({ text });
const fail = (text: string) => ({ text, isError: true });
const MAX = 20 * 1024 * 1024;
/** Pour l'aperçu, quand la signature n'est pas encore connue : une place de taille moyenne. */
const MODELE: Trace = { l: 300, h: 120, e: 5, traits: [[0, 60, 300, 60]] };
const TRACER = "Il suffit de la tracer une fois dans l'app : bouton « + », puis « Signer un document ».";

// deno-lint-ignore no-explicit-any
type Lib = any;
const pdfLib = (): Promise<Lib> => import("npm:pdf-lib@1.17.1");

type Lu = { nom: string; octets: Uint8Array; empreinte: string; ligne: Json | null; fil?: string; boite?: string };

/** Le document demandé : dans la page Documents (id, chemin ou nom), ou une pièce jointe d'un mail. */
async function trouver(sb: SupabaseClient, ctx: Ctx, a: Args): Promise<Lu | { erreur: string }> {
  let nom = "", type = "";
  let octets: Uint8Array;
  let ligne: Json | null = null;
  const fil = str(a.fil, 40), piece = str(a.nom, 200), doc = str(a.document, 300);
  if (doc) {
    const cols = "*";
    const uuid = /^[0-9a-f-]{36}$/i.test(doc);
    const exact = await sb.from("documents").select(cols).eq(uuid ? "id" : "path", doc).limit(1);
    let lignes = (exact.data as Json[] | null) ?? [];
    if (!lignes.length && !uuid) {
      const { data } = await sb.from("documents").select(cols).ilike("name", `%${doc.replace(/[%_\\]/g, (c) => `\\${c}`)}%`).order("created_at", { ascending: false }).limit(6);
      lignes = (data as Json[] | null) ?? [];
      const meme = lignes.filter((l) => String(l.name ?? "").trim().toLowerCase() === doc.toLowerCase());
      if (meme.length === 1) lignes = meme;
    }
    if (lignes.length > 1) return { erreur: `Plusieurs documents portent ce nom, donne l'id : ${lignes.map((l) => `${l.name} (${l.id})`).join(" ; ")}` };
    ligne = lignes[0] ?? null;
    const path = String(ligne?.path ?? (/^alfred\/[^\s]/.test(doc) && !doc.includes("..") ? doc : ""));
    if (!path) return { erreur: `Document « ${doc} » introuvable dans la page Documents.` };
    const { data: blob, error } = await sb.storage.from("documents").download(path);
    if (error || !blob) return { erreur: `Document « ${doc} » illisible : ${error?.message ?? "vide"}.` };
    octets = new Uint8Array(await blob.arrayBuffer());
    nom = String(ligne?.name ?? path.split("/").pop() ?? "Document");
    type = path;
  } else if (fil && piece) {
    if (!/^[A-Za-z0-9]+$/.test(fil)) return { erreur: "Id de fil invalide." };
    const b = await parseMailBox(sb, a.boite, ctx.founder);
    if ("error" in b) return { erreur: b.error };
    try {
      const p = await attachmentFromThread(sb, b.box, fil, piece);
      octets = Uint8Array.from(atob(p.base64), (c) => c.charCodeAt(0));
      nom = type = p.nom;
    } catch (e) {
      const m = String((e as Error)?.message ?? e);
      return { erreur: m.startsWith("piece_introuvable") ? `Pièce « ${piece} » introuvable dans ce mail.${m.match(/ (Fichiers de ce fil : .*|Aucun fichier joint.*)$/)?.[0] ?? ""}` : `Pièce jointe non lue : ${m.slice(0, 120)}` };
    }
  } else return { erreur: "Dis quel document signer : document (id, chemin ou nom), ou fil et nom de la pièce jointe." };
  if (octets.length > MAX) return { erreur: "Document trop lourd (20 Mo au plus) : à signer dans l'app." };
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", octets as unknown as ArrayBuffer));
  const empreinte = [...h].map((x) => x.toString(16).padStart(2, "0")).join("").slice(0, 24);
  const pdf = octets[0] === 0x25 && octets[1] === 0x50;
  const image = (octets[0] === 0x89 && octets[1] === 0x50) || (octets[0] === 0xff && octets[1] === 0xd8);
  if (!pdf && !image) return { erreur: `« ${nom} » (${type.split(".").pop()}) ne se signe pas ici : il faut un PDF ou une photo JPEG ou PNG.` };
  if (pdf && dejaCertifie(octets)) return { erreur: `« ${nom} » porte déjà une signature électronique : le modifier l'annulerait. À signer avec le service qui l'a envoyé.` };
  try {
    if (image) octets = await imageEnPdf(await pdfLib(), octets);
  } catch {
    return { erreur: `« ${nom} » : photo illisible.` };
  }
  return { nom, octets, empreinte, ligne, ...(fil && !doc ? { fil, boite: str(a.boite, 120) } : {}) };
}

/** Les pages et leurs mots. Un PDF scanné n'a pas de mots : la signature va en bas de la dernière page. */
async function lirePages(octets: Uint8Array): Promise<PageLue[]> {
  const { getDocumentProxy } = await import("npm:unpdf@1.8.1");
  const pdf: Lib = await getDocumentProxy(octets.slice());
  const pages: PageLue[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const p = await pdf.getPage(i);
    pages.push(lirePage(p.getViewport({ scale: 1 }), (await p.getTextContent()).items));
  }
  return pages;
}

type Plan = { tampons: Tampon[]; signe: Tampon | null; anglais: boolean; demandeParaphes: boolean };
/** Tout ce qui sera posé, d'après l'appel. `y`, `x` : en pour cent de la page, depuis le haut et la gauche. */
function preparer(pages: PageLue[], a: Args, traces: { signature: Trace; paraphe: Trace }): Plan | { erreur: string } {
  const mots = pages.flatMap((p) => p.mots.map((m) => m.t)).join(" ");
  const anglais = /\b(agreement|hereby|shall|party|parties)\b/i.test(mots) && !/\b(présent|contrat|parties conviennent|soussigné)/i.test(mots);
  const demandeParaphes = /parapher|paraphes?\s*:|initials?\s*:/i.test(mots);
  const tampons: Tampon[] = [];
  let signe: Tampon | null = null;
  if (a.signature !== false) {
    let place = placeSignature(pages, traces.signature);
    if (a.page !== undefined) {
      const n = Math.round(Number(a.page));
      if (!(n >= 1 && n <= pages.length)) return { erreur: `Page ${str(a.page, 10)} : le document en a ${pages.length}.` };
      if (place.page !== n - 1) place = { ...placeSignature([pages[n - 1]], traces.signature), page: n - 1 };
    }
    signe = place;
    const part = (v: unknown, d: number) => (v === undefined || !Number.isFinite(Number(v)) ? d : Math.max(1, Math.min(95, Number(v))) / 100);
    // Un endroit choisi dans l'appel remplace le cadre trouvé sur la page.
    const choisi = a.x !== undefined || a.y !== undefined;
    const cadre = choisi ? undefined : place.cadre;
    signe = { page: signe.page, genre: "signature", l: signe.l, x: Math.min(part(a.x, signe.x), 0.99 - signe.l), y: part(a.y, signe.y) };
    const avec = avecTextes({ ...signe, cadre }, pages[signe.page], traces.signature, { mention: str(a.mention, 60) || cadre?.mention, date: a.date === false ? "" : dateDuJour(anglais) });
    signe = avec.find((t) => t.genre === "signature") ?? signe;
    tampons.push(...avec);
  }
  // Un paraphe par page, sauf sur celle de la signature.
  if (a.paraphes === true) tampons.push(...placesParaphes(pages, traces.paraphe).filter((t) => t.page !== signe?.page));
  return tampons.length ? { tampons, signe, anglais, demandeParaphes } : { erreur: "Rien à poser : garde la signature, ou mets paraphes: true." };
}

/** Où tombe chaque chose, en mots simples. */
function textePlan(pages: PageLue[], p: Plan, a: Args): string[] {
  const s = p.signe;
  const cote = s ? (s.x + s.l / 2 < 0.4 ? "à gauche" : s.x + s.l / 2 > 0.6 ? "à droite" : "au milieu") : "";
  const mot = s ? motVoisin(pages[s.page], s) : "";
  const textes = p.tampons.filter((t) => t.genre === "texte").map((t) => `« ${t.texte} »`);
  const paraphes = p.tampons.filter((t) => t.genre === "paraphe").length;
  return [
    ...(s ? [`Signature : page ${s.page + 1} sur ${pages.length}, ${cote}, à ${Math.round(s.y * 100)} % du haut${mot ? `, sous « ${mot.replace(/[«»\r\n]/g, " ")} »` : ""}.`] : ["Pas de signature."]),
    ...(textes.length ? [`Écrit avec : ${textes.join(", ")}.`] : []),
    paraphes ? `Paraphes : ${paraphes} page${paraphes > 1 ? "s" : ""}.` : a.paraphes === true ? "Paraphes : aucun (une seule page)." : p.demandeParaphes ? "Pas de paraphe, alors que le document en demande (paraphes: true)." : "Pas de paraphe.",
  ];
}

const tableAbsente = (e: { code?: string; message?: string } | null) => !!e && (e.code === "42P01" || e.code === "PGRST205" || /signatures/.test(String(e.message ?? "")));
/** Les tracés d'un compte. Jamais ceux d'un autre : l'appelant donne le compte, l'outil ne le choisit pas. */
async function tracesDe(sb: SupabaseClient, compte: string): Promise<{ signature: Trace | null; paraphe: Trace | null; nom: string } | { erreur: string }> {
  const { data, error } = await sb.from("signatures").select("signature, paraphe").eq("user_id", compte).maybeSingle<{ signature: unknown; paraphe: unknown }>();
  if (error) return { erreur: tableAbsente(error) ? "Les signatures ne sont pas encore en place dans la base (SQL 2026-12-29-signatures) : à signer dans l'app." : `Signature illisible : ${error.message.slice(0, 120)}` };
  const { data: p } = await sb.from("profiles").select("display_name").eq("user_id", compte).maybeSingle<{ display_name: string | null }>();
  return { signature: lireTrace(data?.signature), paraphe: lireTrace(data?.paraphe), nom: String(p?.display_name ?? "").trim() || "ce compte" };
}
/** Le compte dont la signature sera posée ; null : un agent sans valideur désigné, on ne le sait qu'à la validation. */
const signataire = (ctx: Ctx): string | null => (ctx.agent ? ctx.validePar ?? ctx.valideur ?? null : ctx.userId);

/** Ce qui manque au signataire, ou "". */
const manque = (t: { signature: Trace | null; paraphe: Trace | null; nom: string }, a: Args): string =>
  a.signature !== false && !t.signature ? `${t.nom} n'a pas encore enregistré sa signature. ${TRACER}` : a.paraphes === true && !t.paraphe ? `${t.nom} n'a pas encore enregistré son paraphe. ${TRACER}` : "";

type Pret = { doc: Lu; pages: PageLue[]; plan: Plan; traces: { signature: Trace | null; paraphe: Trace | null; nom: string } | null };
async function toutLire(sb: SupabaseClient, ctx: Ctx, a: Args): Promise<Pret | { erreur: string }> {
  const doc = await trouver(sb, ctx, a);
  if ("erreur" in doc) return doc;
  const donnee = str(a.empreinte, 64);
  if (donnee && donnee !== doc.empreinte) return { erreur: `« ${doc.nom} » a changé depuis l'aperçu : refais l'aperçu, puis une nouvelle carte.` };
  const qui = signataire(ctx);
  const traces = qui ? await tracesDe(sb, qui) : null;
  if (traces && "erreur" in traces) return traces;
  let pages: PageLue[];
  try {
    pages = await lirePages(doc.octets);
  } catch (e) {
    return { erreur: /password/i.test(String((e as Error)?.message)) ? `« ${doc.nom} » est protégé par un mot de passe.` : `« ${doc.nom} » : PDF illisible.` };
  }
  const plan = preparer(pages, a, { signature: traces?.signature ?? MODELE, paraphe: traces?.paraphe ?? MODELE });
  return "erreur" in plan ? plan : { doc, pages, plan, traces };
}

const lienDoc = (d: Lu) => (d.ligne?.id ? lignePage("documents", String(d.ligne.id)) : d.fil ? ligneOuvrir(deepLinkUrl({ open: "mails", thread: d.fil, ...(d.boite === "talent" || d.boite === "partnerships" ? { box: d.boite } : {}) })) : "");

/** La carte que lit la personne qui valide : le document ouvert par le serveur, jamais le résumé de l'agent. */
export async function carteSignature(sb: SupabaseClient, ctx: Ctx, a: Args): Promise<{ nom: string; texte: string } | { erreur: string }> {
  if (!str(a.empreinte, 64)) return { erreur: "fais d'abord l'aperçu (apercu: true), puis donne son empreinte." };
  const r = await toutLire(sb, ctx, a);
  if ("erreur" in r) return r;
  const m = r.traces ? manque(r.traces, a) : "";
  if (m) return { erreur: m };
  return {
    nom: `Signer « ${r.doc.nom.slice(0, 150)} »`,
    texte: [`Document à signer : ${r.doc.nom} (${r.pages.length} page${r.pages.length > 1 ? "s" : ""})`, ...textePlan(r.pages, r.plan, a), "Ta signature est posée quand tu valides. Le document n'est envoyé à personne.", lienDoc(r.doc)].filter(Boolean).join("\n"),
  };
}

const signerDocument: AdminTool = {
  name: "signer_document",
  title: "Signer un document",
  description:
    "Signer, dater et parapher un PDF (ou une photo) avec la signature enregistrée dans l'app. Toujours en deux temps : apercu: true lit le document et dit où la signature tombera, sans rien écrire ; puis le même appel sans apercu, avec l'empreinte reçue, range une copie « (signé) » dans Documents. " +
    "L'original ne change pas et rien n'est envoyé : pour le renvoyer, creer_brouillon_mail avec le document signé en pièce jointe. La signature est celle du compte qui appelle ; pour un agent, celle de la personne qui a validé la carte (proposer_action avec outil). " +
    "Avant un contrat : le relire (lire_contrat ou le texte de l'aperçu), dire à l'utilisateur le montant, les droits et l'exclusivité, et attendre son oui.",
  inputSchema: {
    type: "object",
    properties: {
      document: { type: "string", description: "Document de la page Documents : id, chemin ou nom exact" },
      fil: { type: "string", description: "Sinon, id du fil de mail qui porte la pièce jointe" },
      nom: { type: "string", description: "Nom de la pièce jointe dans ce fil" },
      boite: { type: "string", description: "Boîte de ce fil : partnerships (par défaut), talent ou l'adresse d'un créateur" },
      apercu: { type: "boolean", description: "true : lit et dit où signer, n'écrit rien" },
      empreinte: { type: "string", description: "Donnée par l'aperçu, obligatoire pour signer" },
      signature: { type: "boolean", description: "false : paraphes seulement" },
      paraphes: { type: "boolean", description: "true : un paraphe sur chaque autre page" },
      date: { type: "boolean", description: "false : ne pas écrire la date du jour sous la signature" },
      mention: { type: "string", description: "Mention demandée par le document, écrite au-dessus : « Lu et approuvé », « Bon pour accord »" },
      page: { type: "number", description: "Page à signer, si l'aperçu s'est trompé (1 = la première)" },
      x: { type: "number", description: "Place depuis la gauche, en pour cent" },
      y: { type: "number", description: "Place depuis le haut, en pour cent" },
    },
    additionalProperties: false,
  },
  founder: true,
  write: true,
  run: async (sb, ctx, a) => {
    if (a.apercu !== true && !str(a.empreinte, 64)) return fail("Fais d'abord l'aperçu (apercu: true) : il donne l'empreinte du document à signer.");
    const r = await toutLire(sb, ctx, a);
    if ("erreur" in r) return fail(r.erreur);
    const { doc, pages, plan, traces } = r;
    const base = nomSigne(doc.nom).replace(/\.pdf$/, "");
    if (a.apercu === true) {
      const { data: deja } = await sb.from("documents").select("created_at").eq("name", base).order("created_at", { ascending: false }).limit(1);
      const vu = (deja as Json[] | null)?.[0];
      const texte = pages.map((p, i) => `[page ${i + 1}] ${p.mots.map((m) => m.t).join(" ")}`).join("\n").slice(0, 6000);
      return ok([
        `# Aperçu, rien n'est signé : ${doc.nom} (${pages.length} page${pages.length > 1 ? "s" : ""})`,
        ...textePlan(pages, plan, a),
        `Empreinte : ${doc.empreinte}`,
        ...(vu ? [`Attention : « ${base} » existe déjà (${String(vu.created_at).slice(0, 10)}).`] : []),
        traces ? manque(traces, a) || `Signature posée : celle de ${traces.nom}.` : "Signature posée : celle de la personne qui validera la carte.",
        pages.some((p) => p.mots.length) ? externe("document à signer", texte) : "Document scanné : aucun texte à lire, ouvre le pour vérifier la place.",
      ].filter(Boolean).join("\n"));
    }
    if (!traces) return fail("Personne n'a validé cette signature.");
    const m = manque(traces, a);
    if (m) return fail(m);
    let signe: Uint8Array;
    try {
      signe = await tamponner(await pdfLib(), doc.octets, plan.tampons, traces);
    } catch (e) {
      return fail((e as Error).message === "protege" ? `« ${doc.nom} » est protégé : il ne peut pas être modifié.` : `« ${doc.nom} » : PDF illisible, à signer dans l'app.`);
    }
    const path = `signes/${Date.now()}-${doc.empreinte.slice(0, 8)}.pdf`;
    const up = await sb.storage.from("documents").upload(path, signe, { contentType: "application/pdf", upsert: false });
    if (up.error) return fail(`Document signé non rangé : ${up.error.message}`);
    // Même créateur et même collab que l'original : un document interne le reste.
    const l = doc.ligne;
    const { data, error } = await sb.from("documents").insert({
      name: base, path, type: String(l?.type ?? "contract"), size: `${Math.max(1, Math.round(signe.length / 1024))} Ko`, creator: l?.creator ?? null, sort_order: 0,
      ...(l?.collab_id ? { collab_id: l.collab_id } : {}),
    }).select("id").single<{ id: string }>();
    if (error) {
      await sb.storage.from("documents").remove([path]).catch(() => {});
      return fail(`Document signé non rangé : ${error.message}`);
    }
    return ok([
      `Signé au nom de ${traces.nom} : ${base}.`,
      ...textePlan(pages, plan, a),
      `Rangé dans Documents (${path}). Rien n'est envoyé.`,
      `Pour le renvoyer : creer_brouillon_mail avec pieces_jointes [{ "document": "${path}" }].`,
      lignePage("documents", data?.id),
    ].join("\n"));
  },
};

export const SIGNATURE_TOOLS: AdminTool[] = [signerDocument];

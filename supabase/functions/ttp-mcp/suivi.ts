// ============================================================================
// ttp-mcp/suivi.ts : qui a ouvert les liens envoyés (Gianni et Marc, 1er janvier 2027).
// ----------------------------------------------------------------------------
// Lecture seule de la fonction suivi_bilan (SQL 2027-01-01-suivi-liens), qui calcule tout : aucun chiffre
// n'est compté ici, et la page Envois de l'app montre les mêmes. Sert à mieux choisir les marques,
// les créateurs et les objets de la prospection. Règles : _shared/suiviLiens.ts, docs/suivi-liens.md.
// ============================================================================
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import type { AdminTool } from "./admin.ts";
import { ilikeExact } from "../_shared/ilikeExact.ts";
import { adressesDuKit, kitsEnLigne } from "../_shared/mediakitControle.ts";
import { titleCase } from "../_shared/controle.ts";
import { nomPage, periodeSuivi, tauxSuivi, type BilanSuivi } from "../_shared/suiviLiens.ts";

type Json = Record<string, unknown>;
const ok = (text: string) => ({ text });
const fail = (text: string) => ({ text, isError: true });
const jour = (v: string | null) => (v ? new Date(v).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Paris" }) : "");

async function fiches(sb: SupabaseClient, emails: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let i = 0; i < emails.length; i += 20) {
    const motifs = emails.slice(i, i + 20).map((e) => ilikeExact(e)).filter((m): m is string => m !== null);
    if (!motifs.length) continue;
    const { data } = await sb.from("contacts").select("id, email, brand, person, tag").or(motifs.map((m) => `email.ilike.${JSON.stringify(m)}`).join(",")).limit(200);
    for (const c of (data as Json[] | null) ?? []) {
      out.set(String(c.email ?? "").toLowerCase(), `${[c.brand, c.person, c.tag].filter((x) => x && x !== "—").join(" · ")} [contact ${c.id}]`);
    }
  }
  return out;
}

const ouverturesLiens: AdminTool = {
  name: "ouvertures_liens",
  title: "Qui a ouvert les liens envoyés",
  description:
    "Qui a ouvert les media kits (agence, créateurs) et les pages de vente envoyés par mail, et le taux d'ouverture, pour n'importe quelle période : total, par semaine, par page, et personne par personne avec les dates. Pour mieux choisir les marques, les créateurs et les relances. Période : `jours` (30 par défaut) ou `du` et `au` (AAAA-MM-JJ, compris, heure de Paris). Filtres : `email` (une personne), `page` (« agence », le nom d'un créateur, « vente »), `ouvert` (vrai ou faux, pour la liste seulement). Les chiffres sont calculés par la base : les donner tels quels, sans les refaire. « Pas ouvert » veut dire lien pas ouvert : le mail a pu être lu. Une ouverture peut venir d'un collègue, ou du créateur en copie cachée. Ne JAMAIS dire ni laisser entendre à un contact qu'on a vu son ouverture. Lecture seule.",
  inputSchema: {
    type: "object",
    properties: {
      jours: { type: "integer", minimum: 1, maximum: 400 },
      du: { type: "string", description: "AAAA-MM-JJ" },
      au: { type: "string", description: "AAAA-MM-JJ, ce jour compris" },
      email: { type: "string" },
      page: { type: "string", description: "« agence », un créateur (« ana »), ou « vente »" },
      ouvert: { type: "boolean" },
      limite: { type: "integer", minimum: 1, maximum: 300, description: "Personnes affichées (60 par défaut)" },
    },
    additionalProperties: false,
  },
  run: async (sb, _ctx, a) => {
    const email = typeof a.email === "string" ? a.email.trim().toLowerCase().slice(0, 320) : "";
    // Une personne, sans période : tout ce qui est gardé.
    const p = periodeSuivi(email && a.jours === undefined && a.du === undefined ? { ...a, jours: 400 } : a);
    if ("erreur" in p) return fail(p.erreur);
    const mot = typeof a.page === "string" ? a.page.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim().slice(0, 60) : "";
    const cle = mot.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    if (mot && !cle) return fail("Page inconnue : « agence », le nom d'un créateur, ou « vente ».");
    const vente = /^(pages?-de-)?ventes?$/.test(cle);
    const { data: lus } = await sb.from("public_mediakit").select("name, mediakit, sort_order").order("sort_order").limit(500);
    const kits = kitsEnLigne((lus as { name: string | null; mediakit?: unknown }[] | null) ?? []);
    const noms = Object.fromEntries([...kits].map(([s, n]) => [`mediakit/${s}`, titleCase(n)]));
    const choix = cle && !vente && cle !== "agence" ? adressesDuKit(mot, kits) : [];
    if (choix.length > 1) return fail(`Plusieurs media kits pour « ${a.page} » : ${choix.join(", ")}. Lequel ?`);
    const { data, error } = await sb.rpc("suivi_bilan", {
      p_du: p.p_du, p_au: p.p_au, p_email: email || null,
      p_page: !cle ? null : vente ? "proposition" : `mediakit/${choix[0] ?? cle}`,
      p_ouvert: typeof a.ouvert === "boolean" ? a.ouvert : null,
      p_limite: Math.max(1, Math.min(300, Number(a.limite) || 60)),
    });
    if (error) return fail(/suivi_bilan/.test(error.message) ? "Le suivi des liens n'est pas encore en service (SQL 2027-01-01-suivi-liens à lancer)." : `Suivi illisible : ${error.message}`);
    const b = data as BilanSuivi;
    const titre = `# Liens envoyés${email ? ` à ${email}` : ""}${mot ? ` · ${a.page}` : ""} · du ${jour(`${p.du}T12:00:00Z`)} au ${jour(`${p.au}T12:00:00Z`)}`;
    if (!b.personnes && !b.visites.fois) return ok(`${titre}\nAucun lien suivi pour ces filtres. Seuls les mails partis depuis la mise en service sont suivis.`);
    const contacts = await fiches(sb, [...new Set([...b.liste.map((l) => l[0].email), ...b.visites_liste.map((v) => v.email)])]);
    const qui = (e: string) => `${e}${contacts.get(e) ? ` · ${contacts.get(e)}` : ""}`;
    const total = typeof a.ouvert !== "boolean" ? b.personnes : a.ouvert ? b.ont_ouvert : b.personnes - b.ont_ouvert;
    return ok([
      titre,
      `Envoyés pendant la période : ${b.mails} mail(s) à ${b.personnes} personne(s). ${b.ont_ouvert} ont ouvert, tout de suite ou plus tard : ${tauxSuivi(b.ont_ouvert, b.personnes)} (${b.sous_7_jours} dans les 7 jours : ${tauxSuivi(b.sous_7_jours, b.personnes)}).`,
      `Ouvertures pendant la période, même d'un mail plus ancien : ${b.visites.fois}, par ${b.visites.personnes} personne(s).`,
      ...(b.semaines.length > 1 ? ["## Par semaine d'envoi", ...b.semaines.map((s) => `- semaine du ${jour(`${s.lundi}T12:00:00Z`)} : ${s.ont_ouvert} sur ${s.personnes} (${tauxSuivi(s.ont_ouvert, s.personnes)})`)] : []),
      ...(email || !b.pages.length ? [] : ["## Par page", ...b.pages.slice(0, 40).map((x) => `- ${nomPage(x.page, noms)} : ${x.ouvertes} sur ${x.recues} (${tauxSuivi(x.ouvertes, x.recues)})`)]),
      ...(b.liste.length ? [`## Par personne (${b.liste.length} sur ${total})`, ...b.liste.map((l) => `- ${qui(l[0].email)} : ${l.map((x) => `${nomPage(x.page, noms)} ${x.ouvertures ? `OUVERT ${x.ouvertures} fois (première ${jour(x.premiere)}, dernière ${jour(x.derniere)})` : `pas ouvert, envoyé le ${jour(x.dernier_envoi)}`}`).join(" ; ")}`)] : []),
      ...(b.visites_liste.length && a.ouvert !== false ? ["## Ouvertures de la période, la plus récente d'abord", ...b.visites_liste.map((v) => `- ${jour(v.derniere)} : ${qui(v.email)}, ${nomPage(v.page, noms)}, ${v.fois} fois`)] : []),
      b.personnes && b.personnes < 30 ? "Moins de 30 personnes : trop peu pour conclure." : "",
      Date.parse(p.p_au) > Date.now() - 3 * 86_400_000 ? "Les envois des derniers jours peuvent encore être ouverts : leur taux va monter." : "",
    ].filter(Boolean).join("\n"));
  },
};

export const SUIVI_TOOLS: AdminTool[] = [ouverturesLiens];

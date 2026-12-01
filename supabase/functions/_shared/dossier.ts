// ============================================================================
// _shared/dossier.ts : le dossier d'une marque en un seul appel (demande de Marc, 29/11/2026 :
// moins de tokens). Mesure du 29/11 sur 7 jours : le Claude de Gianni faisait 3 550 appels, dont
// 1 280 sur les mails, et il fallait 6 à 10 appels pour savoir où on en était avec une marque.
// L'outil `dossier` lit tout en base (aucun appel Gmail) et rend une page courte : contacts et
// séquence, pipeline, collabs, factures, derniers échanges (journal email_activity), ce que
// l'équipe a fait par son Claude (mcp_log), ce qu'Alfred a noté, et la liste « ne plus contacter ».
// Mise en forme PURE, testée par dossier.test.ts.
// ============================================================================

import { statsNegociations, texteProfil } from "./negociation.ts";

type J = Record<string, unknown>;

export type Dossier = {
  marque: string;
  contacts: J[];
  prospects: J[];
  collabs: J[];
  factures: J[];
  echanges: J[];
  equipe: { qui: string; quand: string; quoi: string }[];
  journal: J[];
  bloque: J[];
  /** Faux pour un membre : pas de rubrique Factures (l'argent est réservé aux fondateurs). */
  fondateur?: boolean;
  /** Profils pro des interlocuteurs (agent.profils_contacts) et négociations passées (fondateurs). */
  profils?: J[];
  negos?: J[];
};

const s = (v: unknown, n = 120) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const jour = (v: unknown) => {
  const d = s(v, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return "";
  const [, m, j] = d.split("-");
  return `${Number(j)}/${m}`;
};

/** Le dernier échange d'une fiche contact (touches, du plus récent au plus ancien ou l'inverse). */
function dernierTouche(touches: unknown): string {
  const l = (Array.isArray(touches) ? touches : []).filter((t) => t && typeof t === "object") as J[];
  const t = l.sort((a, b) => s(b.date, 30).localeCompare(s(a.date, 30)))[0];
  return t ? `dernier échange ${jour(t.date)}${t.canal ? ` (${s(t.canal, 20)})` : ""}${t.note ? ` : ${s(t.note, 80)}` : ""}` : "";
}

export function texteDossier(d: Dossier): string {
  const out: string[] = [`# Dossier ${d.marque}`];
  if (d.bloque.length) out.push(`NE PLUS CONTACTER : ${d.bloque.map((b) => `${s(b.email || b.domaine, 60)} (${s(b.raison, 20)})`).join(", ")}`);

  out.push("\n## Contacts");
  if (!d.contacts.length) out.push("Aucune fiche contact.");
  for (const c of d.contacts.slice(0, 6)) {
    const seq = (c.sequence && typeof c.sequence === "object" ? c.sequence : null) as J | null;
    const bits = [
      s(c.person, 60) || "?",
      s(c.email, 80),
      s(c.tag, 30),
      seq?.statut ? `séquence ${s(seq.statut, 15)}${seq.etape ? ` ${s(seq.etape, 10)}` : ""}${seq.prochaine ? ` (prochaine le ${jour(seq.prochaine)})` : ""}` : "",
      c.email_check && typeof c.email_check === "object" && s((c.email_check as J).statut, 20) && (c.email_check as J).statut !== "ok" ? `adresse : ${s((c.email_check as J).statut, 20)}` : "",
      dernierTouche(c.touches),
    ].filter(Boolean);
    out.push(`- ${bits.join(" · ")}`);
  }

  if (d.profils?.length) {
    out.push("\n## Les personnes (profil pro)");
    for (const p of d.profils.slice(0, 5)) out.push(texteProfil(p));
  }
  if (d.fondateur !== false && d.negos?.length) {
    const st = statsNegociations(d.negos)[0];
    out.push(`\n## Négociations avec eux (${d.negos.length})`);
    for (const n of d.negos.slice(0, 4)) out.push(`- ${s(n.issue, 10)}${n.prix_demande ? ` · demandé ${s(n.prix_demande, 12)} €` : ""}${n.prix_obtenu ? ` · obtenu ${s(n.prix_obtenu, 12)} €` : ""}${n.deblocage ? ` · a débloqué : ${s(n.deblocage, 80)}` : ""}${n.objections ? ` · objections : ${s(n.objections, 80)}` : ""}`);
    if (st?.ratio) out.push(`En moyenne, ils ont accepté ${Math.round(st.ratio * 100)} % du prix demandé.`);
  }

  if (d.prospects.length) out.push(`\n## Pipeline\n${d.prospects.slice(0, 3).map((p) => `- ${s(p.stage, 30) || "?"}${p.value ? ` · ${s(p.value, 30)}` : ""}${p.contact ? ` · ${s(p.contact, 60)}` : ""}`).join("\n")}`);

  if (d.collabs.length) {
    out.push("\n## Collabs");
    for (const c of d.collabs.slice(0, 5)) out.push(`- ${s(c.creator, 40) || "?"} · étape ${s(c.step, 3)}/11 · ${s(c.status, 15)}${c.cachet ? ` · ${s(c.cachet, 40)}` : ""} · maj ${jour(c.updated_at)} [collab ${s(c.id, 36)}]`);
  }

  if (d.fondateur !== false && d.factures.length) {
    out.push("\n## Factures");
    for (const f of d.factures.slice(0, 4)) out.push(`- ${s(f.ref, 20) || "?"} · ${s(f.status, 15)} · ${s(f.amount, 30)}${f.date ? ` · ${s(f.date, 12)}` : ""}`);
  }

  out.push("\n## Derniers échanges (journal des mails)");
  if (!d.echanges.length) out.push("Aucun mail noté avec ces adresses.");
  for (const e of d.echanges.slice(0, 5)) {
    const sens = e.direction === "in" ? "reçu" : "envoyé";
    out.push(`- ${jour(e.created_at)} ${sens} · « ${s(e.subject, 70)} »${e.snippet ? ` : ${s(e.snippet, 110)}` : ""}${e.thread_id ? ` [fil ${s(e.thread_id, 30)} · boîte ${s(e.box, 80) || "partnerships"}]` : ""}`);
  }

  if (d.equipe.length) {
    out.push("\n## Fait par l'équipe (son Claude, 15 jours)");
    for (const a of d.equipe.slice(0, 6)) out.push(`- ${jour(a.quand)} ${a.qui} : ${s(a.quoi, 140)}`);
  }
  if (d.journal.length) {
    out.push("\n## Noté par les agents");
    for (const j of d.journal.slice(0, 4)) out.push(`- ${jour(j.cree_le)} ${s(j.action, 30)} : ${s(j.detail, 120)}`);
  }
  out.push("\nPour répondre ou relire un échange : lire_mail avec le fil et la boîte. Pour un créateur : verifier_exclusivite.");
  return out.join("\n");
}

/** Les adresses des fiches contact, pour retrouver les échanges du journal. */
export const adressesDe = (contacts: J[]) => [...new Set(contacts.map((c) => s(c.email, 120).toLowerCase()).filter((e) => /@/.test(e)))];

/** Le domaine d'une adresse (« nova.fr »), hors messageries grand public. */
export function domaineDe(email: string): string {
  const d = String(email).toLowerCase().split("@")[1] ?? "";
  return /^(gmail|googlemail|hotmail|outlook|live|yahoo|icloud|me|orange|free|sfr|laposte|wanadoo)\./.test(d) ? "" : d;
}

/**
 * Qui a écrit le dernier message d'un fil (rechercher_mails) : l'agence (une adresse du domaine de
 * l'agence, ou la boîte du créateur où le fil a été trouvé), ou l'autre côté. Évite d'ouvrir le
 * fil en entier (lire_mail) juste pour savoir s'il faut répondre.
 */
export function vientDeNous(from: string, boite: string, domaineAgence = "ttpcreators.pro"): boolean {
  const adresse = (/<([^>]+)>/.exec(String(from))?.[1] ?? String(from)).trim().toLowerCase();
  if (!adresse.includes("@")) return false;
  if (adresse.endsWith(`@${domaineAgence.toLowerCase()}`)) return true;
  return String(boite).includes("@") && adresse === String(boite).toLowerCase();
}

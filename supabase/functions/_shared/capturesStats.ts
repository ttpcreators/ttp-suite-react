// ============================================================================
// _shared/capturesStats.ts : les captures de statistiques d'un créateur remplissent son media kit
// (demande de Marc, 27 décembre 2026 : la connexion Instagram est abandonnée, chaque créateur
// envoie ses captures, Alfred les lit et remplit le kit).
//   • quelles captures déposées dans l'app attendent d'être lues, à qui en demander ;
//   • les chiffres lus, contrôlés puis écrits dans les cases du kit (abonnés, vues, comptes
//     touchés, engagement, audience). Rien n'est estimé : une case absente de la capture ne bouge
//     pas, et tout l'appel est refusé si un seul chiffre est douteux.
// Logique pure, testée par capturesStats.test.ts. Base et outils : ttp-mcp/captures.ts.
// ============================================================================

import { nombre } from "./mediakitChiffres.ts";

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const rempli = (v: unknown) => v !== undefined && v !== null && String(v).trim() !== "";

/** Trace au journal d'une capture traitée (kit rempli, ou capture écartée par Marc). */
export const ACTION_KIT = "mediakit_rempli";
export const ACTIONS_LUES = [ACTION_KIT, "captures_ecartees"];
/** Une capture plus vieille ne dit plus rien des 30 derniers jours. */
export const CAPTURE_MAX_JOURS = 45;

export const RESEAUX = { instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", snapchat: "Snapchat", x: "X" } as const;
export type Reseau = keyof typeof RESEAUX;

/** Chiffre lu → case du kit, par réseau (mêmes cases que l'éditeur, src/views/MediakitEditor.tsx). */
export const CASES: Record<Reseau, Record<string, [string, string]>> = {
  instagram: { abonnes: ["followers", "abonnés"], comptes_touches_30j: ["impressions30j", "comptes touchés (30 j)"], vues_30j: ["views30j", "vues (30 j)"], vues_moyennes: ["avgViews", "vues moyennes par reel"], vues_story: ["avgStoryViews", "vues moyennes par story"] },
  tiktok: { abonnes: ["followers", "abonnés"], likes_total: ["likesTotal", "j'aime cumulés"], vues_30j: ["views30j", "vues (30 j)"], nouveaux_30j: ["newViewers30j", "nouveaux spectateurs (30 j)"], vues_moyennes: ["avgViews", "vues moyennes par vidéo"], likes_moyens: ["avgLikes", "likes moyens par vidéo"] },
  youtube: { abonnes: ["followers", "abonnés"], vues_30j: ["views30j", "vues (30 j)"], vues_moyennes: ["avgViews", "vues moyennes par vidéo"], heures_vues: ["watchHours", "heures de visionnage"], nouveaux_30j: ["newViewers30j", "abonnés gagnés (30 j)"] },
  snapchat: { abonnes: ["followers", "abonnés"], vues_30j: ["views30j", "vues de story (30 j)"], comptes_touches_30j: ["reach", "portée"], nouveaux_30j: ["newViewers30j", "abonnés gagnés (30 j)"] },
  x: { abonnes: ["followers", "abonnés"], vues_30j: ["impressions30j", "impressions (30 j)"] },
};
/** Les interactions, additionnées ici (jamais par l'agent), avec la formule du calculateur : ÷ vues. */
const INTERACTIONS = ["likes_30j", "commentaires_30j", "partages_30j", "enregistrements_30j"];
export const CHIFFRES_LUS = [...new Set(Object.values(CASES).flatMap((c) => Object.keys(c))), ...INTERACTIONS, "interactions_30j"];
const PERIODE = (cle: string) => cle.endsWith("_30j") || cle === "heures_vues";

// ── Les pourcentages de l'audience ───────────────────────────────────────────
/** « 14,7 % », 14.7 → 14.7 ; null si illisible. */
export function part(v: unknown): number | null {
  const s = String(v ?? "").replace("%", "").replace(",", ".").trim();
  const n = /^\d{1,3}(\.\d+)?$/.test(s) ? Number(s) : NaN;
  return Number.isFinite(n) && n <= 100 ? n : null;
}
const ecrire = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");
/** « 25 – 34 ans » → « 25-34 » ; null si ce n'est pas une tranche d'âge. */
export function tranche(v: unknown): string | null {
  const s = String(v ?? "").toLowerCase().replace(/ans|\s/g, "").replace(/[\u2012-\u2015]/g, "-");
  return /^\d{2}-\d{2}$|^\d{2}\+$/.test(s) ? s : null;
}
type Ligne = { nom: string; pct: number };
/** Une liste « nom, pourcentage » : tout est lisible, sans doublon, et le total tient dans 100. */
function lignes(v: unknown, quoi: string, nommer: (x: unknown) => string | null): Ligne[] | { erreur: string } {
  if (!Array.isArray(v) || !v.length) return { erreur: `${quoi} : liste vide.` };
  const out: Ligne[] = [];
  for (const x of v) {
    const nom = nommer(obj(x).nom);
    const pct = part(obj(x).pct);
    if (!nom || pct == null) return { erreur: `${quoi} : ligne illisible (« ${String(obj(x).nom ?? "")} », « ${String(obj(x).pct ?? "")} »).` };
    if (out.some((l) => l.nom.toLowerCase() === nom.toLowerCase())) return { erreur: `${quoi} : « ${nom} » est là deux fois.` };
    out.push({ nom, pct });
  }
  const total = out.reduce((n, l) => n + l.pct, 0);
  return total > 101 ? { erreur: `${quoi} : le total fait ${ecrire(total)} %, un chiffre est mal lu.` } : out;
}

// ── Remplir le kit ───────────────────────────────────────────────────────────
export type Lecture = {
  /** Jour de la capture (AAAA-MM-JJ). */
  date: string;
  aujourdhui: string;
  /** Un appel par réseau : { plateforme, periode_jours, …chiffres lus }. */
  reseaux: unknown;
  /** { plateforme, femmes, hommes, ages, pays, villes }. */
  audience?: unknown;
  /** Marc a confirmé un écart qui paraît faux. */
  confirme?: boolean;
  /** Abonnés relevés par l'app, par réseau : ce qui repère la capture d'un autre compte. */
  abonnesReels?: Record<string, number | undefined>;
  /** Réseau principal du créateur : le seul dont l'audience va au kit (il n'en affiche qu'une). */
  estPrincipal?: (reseau: Reseau) => boolean;
};
export type Remplissage = {
  mediakit: Json;
  changements: string[];
  /** Engagement calculé, par réseau, pour l'historique du calculateur. */
  mesures: { reseau: Reseau; er: number; abonnes: number | null }[];
  reseaux: Reseau[];
};

const ecartJours = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

export function remplirKit(mk: unknown, l: Lecture): Remplissage | { erreurs: string[] } {
  const erreurs: string[] = [];
  const changements: string[] = [];
  const mesures: Remplissage["mesures"] = [];
  const faits: Reseau[] = [];
  const age = /^\d{4}-\d{2}-\d{2}$/.test(l.date) ? ecartJours(l.date, l.aujourdhui) : NaN;
  if (!Number.isFinite(age)) return { erreurs: ["date : le jour de la capture, AAAA-MM-JJ."] };
  if (age < 0) return { erreurs: ["date : elle est dans le futur."] };
  if (age > CAPTURE_MAX_JOURS) return { erreurs: [`La capture a ${age} jours : trop vieille pour un media kit. Demande lui une capture récente.`] };

  const kit: Json = { ...obj(mk) };
  const blocs: Json[] = Array.isArray(kit.platforms) ? (kit.platforms as unknown[]).map((p) => ({ ...obj(p) })) : [];
  const bloc = (r: Reseau): Json => {
    let b = blocs.find((p) => String(p.key ?? "").toLowerCase() === r);
    if (!b) { b = { key: r }; blocs.push(b); }
    return b;
  };
  const poser = (b: Json, r: Reseau, champ: string, label: string, valeur: string) => {
    const avant = String(b[champ] ?? "").trim();
    if (avant === valeur) return;
    changements.push(`${RESEAUX[r]}, ${label} : ${avant || "vide"} → ${valeur}`);
    b[champ] = valeur;
  };

  for (const brut of Array.isArray(l.reseaux) ? l.reseaux : []) {
    const lu = obj(brut);
    const r = String(lu.plateforme ?? "").trim().toLowerCase() as Reseau;
    const cases = Object.hasOwn(CASES, r) ? CASES[r] : null;
    if (!cases) { erreurs.push(`Réseau inconnu : « ${String(lu.plateforme ?? "")} » (${Object.keys(RESEAUX).join(", ")}).`); continue; }
    if (faits.includes(r)) { erreurs.push(`${RESEAUX[r]} : donné deux fois, mets tout dans un seul bloc.`); continue; }
    faits.push(r);
    const donnes = CHIFFRES_LUS.filter((c) => rempli(lu[c]));
    if (!donnes.length) { erreurs.push(`${RESEAUX[r]} : aucun chiffre.`); continue; }
    const n: Record<string, number> = {};
    for (const c of donnes) {
      const v = nombre(lu[c]);
      if (v == null) erreurs.push(`${RESEAUX[r]}, ${c} : « ${String(lu[c])} » illisible.`);
      else if (!cases[c] && !INTERACTIONS.includes(c) && c !== "interactions_30j") erreurs.push(`${RESEAUX[r]} n'a pas de case « ${c} » dans le media kit.`);
      else n[c] = v;
    }
    const jours = Number(lu.periode_jours);
    if (donnes.some(PERIODE) && !(jours >= 28 && jours <= 31)) {
      erreurs.push(`${RESEAUX[r]} : periode_jours doit dire la période écrite sur la capture, et le kit affiche 30 jours (28 à 31 acceptés). ${jours > 0 ? `Une capture sur ${jours} jours ne s'y met pas : demande celle sur 30 jours.` : ""}`.trim());
    }
    const reels = l.abonnesReels?.[r];
    if (n.abonnes && reels && !l.confirme && Math.abs(n.abonnes - reels) / reels > 0.25) {
      erreurs.push(`${RESEAUX[r]} : ${n.abonnes} abonnés sur la capture, ${reels} relevés par l'app. C'est sûrement le compte de quelqu'un d'autre, ou un chiffre mal lu : relis le @ de la capture.`);
    }
    const inter = n.interactions_30j ?? (INTERACTIONS.some((c) => c in n) ? INTERACTIONS.reduce((s, c) => s + (n[c] ?? 0), 0) : null);
    if (inter != null && !n.vues_30j) erreurs.push(`${RESEAUX[r]} : l'engagement se calcule sur les vues, donne aussi vues_30j.`);
    const er = inter && n.vues_30j ? (inter / n.vues_30j) * 100 : null;
    if (er != null && er > 40) erreurs.push(`${RESEAUX[r]} : engagement de ${ecrire(er)} %, impossible. Relis les vues et les interactions.`);

    const b = bloc(r);
    for (const [c, [champ, label]] of Object.entries(cases)) if (c in n) poser(b, r, champ, label, String(n[c]));
    if (er != null && er > 0) {
      poser(b, r, "er", "engagement", `${er.toFixed(2).replace(".", ",")}%`);
      mesures.push({ reseau: r, er: Math.round(er * 100) / 100, abonnes: n.abonnes ?? reels ?? null });
    }
  }

  if (rempli(l.audience)) {
    const a = obj(l.audience);
    const r = String(a.plateforme ?? "").trim().toLowerCase() as Reseau;
    const avant = obj(kit.audience);
    if (!Object.hasOwn(CASES, r)) erreurs.push("audience : dis de quel réseau elle vient (plateforme).");
    else if (l.estPrincipal && !l.estPrincipal(r) && Object.keys(avant).length && !l.confirme) {
      erreurs.push(`audience : celle de ${RESEAUX[r]} ne remplace pas celle du kit, qui montre le réseau principal. Donne l'audience du réseau principal, ou laisse la.`);
    } else {
      const audience: Json = { ...avant };
      const montrer = (x: Ligne[]) => x.map((y) => `${y.nom} ${ecrire(y.pct)} %`).join(", ");
      if (rempli(a.femmes) || rempli(a.hommes)) {
        const f = part(a.femmes), h = part(a.hommes);
        // Le reste (« non précisé ») peut manquer, pas la moitié de l'audience.
        if (f == null || h == null || f + h > 101 || f + h < 85) erreurs.push(`audience : femmes « ${String(a.femmes ?? "")} » et hommes « ${String(a.hommes ?? "")} » ne font pas 100 % à eux deux.`);
        else { audience.gender = { femmes: ecrire(f), hommes: ecrire(h) }; changements.push(`Audience ${RESEAUX[r]} : femmes ${ecrire(f)} %, hommes ${ecrire(h)} %`); }
      }
      for (const [cle, champ, quoi] of [["ages", "age", "âges"], ["pays", "pays", "pays"], ["villes", "villes", "villes"]] as const) {
        if (!rempli(a[cle])) continue;
        const x = lignes(a[cle], `audience, ${quoi}`, cle === "ages" ? tranche : (v) => String(v ?? "").trim().slice(0, 40) || null);
        if ("erreur" in x) { erreurs.push(x.erreur); continue; }
        const cinq = [...x].sort((p, q) => q.pct - p.pct).slice(0, 5);
        const ranges = cle === "ages" ? [...cinq].sort((p, q) => p.nom.localeCompare(q.nom)) : cinq;
        audience[champ] = ranges.map((y) => ({ [cle === "ages" ? "label" : "name"]: y.nom, pct: ecrire(y.pct) }));
        changements.push(`Audience ${RESEAUX[r]}, ${quoi} : ${montrer(ranges)}`);
        if (cle === "ages") poser(bloc(r), r, "ageBracket", "tranche d'âge principale", cinq[0].nom);
      }
      kit.audience = audience;
      if (!faits.includes(r)) faits.push(r);
    }
  }
  if (!erreurs.length && !faits.length) erreurs.push("Rien à ranger : donne au moins un réseau (reseaux) ou l'audience.");
  return erreurs.length ? { erreurs } : { mediakit: { ...kit, platforms: blocs }, changements, mesures, reseaux: faits };
}

/** Le public lu sur une capture Instagram, tel que le garde `releves_createurs` (pages de vente). null : rien de complet. */
export function publicDeCapture(v: unknown): { ages: Ligne[]; villes: Ligne[]; pays: Ligne[]; femmes: number | null; hommes: number | null } | null {
  const a = obj(v);
  if (String(a.plateforme ?? "").trim().toLowerCase() !== "instagram") return null;
  const l = (x: unknown, nommer: (y: unknown) => string | null) => { const r = lignes(x, "", nommer); return "erreur" in r ? [] : r; };
  const nom = (y: unknown) => String(y ?? "").trim().slice(0, 40) || null;
  const p = { ages: l(a.ages, tranche), villes: l(a.villes, nom), pays: l(a.pays, nom), femmes: part(a.femmes), hommes: part(a.hommes) };
  return p.ages.length || p.villes.length ? p : null;
}

// ── Les captures déposées dans l'app ─────────────────────────────────────────
export type DocStats = { id: string; creator: string | null; name: string | null; path: string | null; created_at: string | null; collab_id?: string | null };
export type Trace = { action?: string | null; detail?: string | null; cree_le?: string | null };
const plier = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** « Zoé Test · Instagram · … » : le début du détail dit à qui est le kit. */
export const detailKit = (nom: string, reseaux: string, date: string, source: string) => `${nom} · ${reseaux} · capture du ${date} · ${source}`.replace(/\s+/g, " ").slice(0, 500);

/**
 * Les captures du compte envoyées depuis l'espace créateur et pas encore lues : déposées après la
 * dernière trace de ce créateur au journal. Celles d'un post (reliées à une collab, « Stats
 * <marque> · … ») vont au bilan de la collab, pas au kit.
 */
export function capturesALire(docs: readonly DocStats[], journal: readonly Trace[], maintenant: number): Map<string, DocStats[]> {
  const lues = new Map<string, number>();
  for (const j of journal) {
    if (!ACTIONS_LUES.includes(String(j.action ?? ""))) continue;
    const qui = plier(String(j.detail ?? "").split("·")[0]);
    const t = Date.parse(String(j.cree_le ?? ""));
    if (qui && t > (lues.get(qui) ?? 0)) lues.set(qui, t);
  }
  const out = new Map<string, DocStats[]>();
  for (const d of docs) {
    const t = Date.parse(String(d.created_at ?? ""));
    const qui = plier(d.creator);
    if (!qui || d.collab_id || !capturable(d.path) || !/^Stats\s+[·\u2014\u2013-]\s/.test(d.name ?? "")) continue;
    if (!Number.isFinite(t) || maintenant - t > CAPTURE_MAX_JOURS * 86_400_000 || t <= (lues.get(qui) ?? 0)) continue;
    out.set(qui, [...(out.get(qui) ?? []), d]);
  }
  for (const v of out.values()) v.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  return out;
}
/** Un dépôt de stats depuis l'espace d'un créateur : le seul fichier que le pont donne à l'iMac par là. */
export const capturable = (path: unknown) => /^creator-uploads\/[^/]+\/stats-[A-Za-z0-9._-]+$/.test(String(path ?? ""));
export const cleCreateur = plier;

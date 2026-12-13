// ============================================================================
// _shared/dealsEquipe.ts : Gianni amène, Marc close (lot 3 des 20 idées du 13/12/2026).
// ----------------------------------------------------------------------------
// Logique PURE, testée par dealsEquipe.test.ts. Servie à l'app (src/views/Prospection.tsx,
// la cloche src/lib/useNotifications.ts) et à Alfred (lectureAlfred.ts, outil `pipeline`).
// Blob agence, clé = id du prospect :
//   - `prospectRelais` : le passage à Marc pour closer, avec ses 4 champs obligatoires
//     (idée 12). `note` les reprend en une ligne : c'est ce qu'Alfred lisait déjà ;
//   - `prospectSuivi` : qui suit la marque, « gianni » ou « marc » (idée 14) ;
//   - `prospectIssue` : la fin du deal, signé ou perdu, par qui et quand (idée 13) ;
//   - `prospectPerte` (déjà là) : la raison de la perte (RAISONS_PERTE, src/lib/pilotage.ts).
// ============================================================================

export type Porteur = "gianni" | "marc";
export const PORTEURS: readonly { value: Porteur; label: string }[] = [
  { value: "gianni", label: "Gianni" },
  { value: "marc", label: "Marc" },
];
export const porteurLabel = (p: Porteur): string => (p === "gianni" ? "Gianni" : "Marc");

type J = Record<string, unknown>;
const obj = (v: unknown): J => (v && typeof v === "object" && !Array.isArray(v) ? (v as J) : {});
const txt = (v: unknown, max = 200): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Le porteur d'un compte d'après son prénom (« Gianni » → gianni). null : ni l'un ni l'autre. */
export function porteurDeNom(nom: string | null | undefined): Porteur | null {
  const n = String(nom ?? "");
  if (/\bgianni\b/i.test(n)) return "gianni";
  if (/\bmarc\b/i.test(n)) return "marc";
  return null;
}

/**
 * Qui suit la marque : ce qui est noté ; sinon Gianni si elle a été passée à Marc (c'est
 * Gianni qui l'a amenée) ; sinon Marc (toutes les marques d'avant l'arrivée de Gianni).
 */
export function porteurDe(id: string, suivi: unknown, relais: unknown): Porteur {
  const v = obj(suivi)[id];
  if (v === "gianni" || v === "marc") return v;
  return obj(relais)[id] ? "gianni" : "marc";
}

// ── Passage à Marc (idée 12) ────────────────────────────────────────────────
export const CHAMPS_RELAIS = [
  { key: "budget", label: "Budget annoncé", court: "Budget", placeholder: "ex. 3 000 € HT" },
  { key: "decideur", label: "Contact décideur", court: "Décideur", placeholder: "Prénom, poste, mail ou téléphone" },
  { key: "besoin", label: "Besoin de la marque", court: "Besoin", placeholder: "ex. lancer un produit en mars" },
  { key: "prochaine", label: "Prochaine étape", court: "Ensuite", placeholder: "ex. appel jeudi à 10 h" },
] as const;
export type ChampRelais = (typeof CHAMPS_RELAIS)[number]["key"];
export type ChampsRelais = Record<ChampRelais, string>;
export type Relais = { at: string; note: string; brand?: string; par?: string; parUid?: string } & Partial<ChampsRelais>;
export const CHAMPS_VIDES: ChampsRelais = { budget: "", decideur: "", besoin: "", prochaine: "" };

/** Les champs encore vides (leurs libellés), dans l'ordre du formulaire. */
export function champsManquants(v: Partial<ChampsRelais>): string[] {
  return CHAMPS_RELAIS.filter((c) => !txt(v[c.key])).map((c) => c.label);
}

/** « Budget : … · Décideur : … · Besoin : … · Ensuite : … » (champs vides sautés). */
export function noteRelais(v: unknown): string {
  const o = obj(v);
  return CHAMPS_RELAIS.map((c) => (txt(o[c.key]) ? `${c.court} : ${txt(o[c.key], 300)}` : "")).filter(Boolean).join(" · ");
}

/** Le relais à écrire dans le blob : les 4 champs nettoyés, la note qui les reprend, la marque, qui et quand. */
export function relaisDe(v: ChampsRelais, at: string, par: { nom?: string | null; uid?: string | null } = {}, brand = ""): Relais {
  const champs = Object.fromEntries(CHAMPS_RELAIS.map((c) => [c.key, txt(v[c.key], 300)])) as ChampsRelais;
  const nom = txt(par.nom, 40);
  const marque = txt(brand, 80);
  return { at, note: noteRelais(champs), ...champs, ...(marque ? { brand: marque } : {}), ...(nom ? { par: nom } : {}), ...(par.uid ? { parUid: par.uid } : {}) };
}

/** Lignes à montrer pour un relais. Ancien format (avant le 13/12) : la note seule. */
export function lignesRelais(r: unknown): { label: string; value: string }[] {
  const o = obj(r);
  const lignes: { label: string; value: string }[] = CHAMPS_RELAIS.filter((c) => txt(o[c.key])).map((c) => ({ label: c.label, value: txt(o[c.key], 300) }));
  if (!lignes.length && txt(o.note)) lignes.push({ label: "Note", value: txt(o.note, 300) });
  return lignes;
}

// ── Fin du deal (idée 13) ───────────────────────────────────────────────────
export type Resultat = "signe" | "perdu";
export type Issue = { resultat: Resultat; at: string; brand: string; par?: string; parUid?: string; detail?: string };

/** « Signé » ou « Signée » → signe ; « Perdu » ou « Perdue » → perdu ; sinon null (piste ouverte). */
export function resultatDeStage(stage: string | null | undefined): Resultat | null {
  const s = String(stage ?? "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (s === "signe" || s === "signee") return "signe";
  if (s === "perdu" || s === "perdue") return "perdu";
  return null;
}

/** La fin du deal à écrire dans le blob. */
export function issueDe(resultat: Resultat, brand: string, at: string, par: { nom?: string | null; uid?: string | null } = {}, detail = ""): Issue {
  const nom = txt(par.nom, 40);
  const mot = txt(detail, 300);
  return { resultat, at, brand: txt(brand, 80), ...(nom ? { par: nom } : {}), ...(par.uid ? { parUid: par.uid } : {}), ...(mot ? { detail: mot } : {}) };
}

/** Une fin de deal reste dans la cloche 7 jours. */
export const JOURS_CLOCHE = 7;
export type DealAPrevenir = { id: string; resultat: Resultat; brand: string; at: string; par: string; raison: string; detail: string };

/**
 * La cloche d'un compte : ses marques (celles qu'il suit) signées ou perdues par QUELQU'UN
 * D'AUTRE ces 7 derniers jours, avec la raison de la perte. Sa propre action : rien.
 */
export function dealsAPrevenir(st: unknown, moi: { uid: string; porteur: Porteur | null }, nowMs: number): DealAPrevenir[] {
  if (!moi.porteur) return [];
  const s = obj(st);
  const out: DealAPrevenir[] = [];
  for (const [id, brut] of Object.entries(obj(s.prospectIssue))) {
    const i = obj(brut);
    const resultat = i.resultat === "signe" || i.resultat === "perdu" ? i.resultat : null;
    const t = Date.parse(txt(i.at, 40));
    if (!resultat || !Number.isFinite(t) || nowMs - t > JOURS_CLOCHE * 86_400_000 || t - nowMs > 86_400_000) continue;
    if (txt(i.parUid, 60) && i.parUid === moi.uid) continue;
    if (porteurDe(id, s.prospectSuivi, s.prospectRelais) !== moi.porteur) continue;
    out.push({
      id,
      resultat,
      brand: txt(i.brand, 80) || "Une marque",
      at: new Date(t).toISOString(),
      par: txt(i.par, 40),
      raison: resultat === "perdu" ? txt(obj(s.prospectPerte)[id], 40) : "",
      detail: txt(i.detail, 160),
    });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

export type RelaisAPrevenir = { id: string; brand: string; at: string; par: string; note: string };

/**
 * La cloche de Marc : les marques qu'on vient de lui passer pour closer (7 jours), sauf celles
 * qu'il s'est passées lui-même. Seulement les relais qui gardent le nom de la marque (depuis le 13/12).
 */
export function relaisAPrevenir(st: unknown, moi: { uid: string; porteur: Porteur | null }, nowMs: number): RelaisAPrevenir[] {
  if (moi.porteur !== "marc") return [];
  const out: RelaisAPrevenir[] = [];
  for (const [id, brut] of Object.entries(obj(obj(st).prospectRelais))) {
    const r = obj(brut);
    const t = Date.parse(txt(r.at, 40));
    if (!Number.isFinite(t) || nowMs - t > JOURS_CLOCHE * 86_400_000 || t - nowMs > 86_400_000) continue;
    if (txt(r.parUid, 60) && r.parUid === moi.uid) continue;
    const brand = txt(r.brand, 80);
    if (!brand) continue;
    out.push({ id, brand, at: new Date(t).toISOString(), par: txt(r.par, 40), note: noteRelais(r) || txt(r.note, 160) });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/** « À closer : Marque » + « Passée par Gianni · Budget : … · Besoin : … ». */
export function texteRelais(r: RelaisAPrevenir): { title: string; description: string } {
  return { title: `À closer : ${r.brand}`, description: [r.par ? `Passée par ${r.par}` : "", r.note].filter(Boolean).join(" · ") || "Passée à Marc pour closer" };
}

/** Titre et texte de la notification : « Deal perdu : Marque » + « Raison : Prix · noté par Marc ». */
export function texteDeal(d: DealAPrevenir): { title: string; description: string } {
  const title = d.resultat === "signe" ? `Deal signé : ${d.brand}` : `Deal perdu : ${d.brand}`;
  const parts = d.resultat === "signe"
    ? [d.par ? `Signé par ${d.par}` : "Signé", d.detail]
    : [d.raison ? `Raison : ${d.raison}` : "Raison pas notée", d.detail, d.par ? `noté par ${d.par}` : ""];
  return { title, description: parts.filter(Boolean).join(" · ") };
}

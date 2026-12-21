// ============================================================================
// _shared/contactFavoris.ts : les FAVORIS des contacts (21 déc. 2026, demande de Marc).
//
// Les bons contacts du réseau, ceux avec qui l'équipe s'entend bien, pour que Marc et
// Gianni soient raccord. Chacun a ses favoris (table contact_favoris, une ligne par
// compte et par contact) ; la liste montre tout, rangée par type, avec le prénom de qui
// l'a mis (« Marc et Gianni »). Règles PURES, testées par contactFavoris.test.ts ; lues
// par la page Contacts et par le connecteur (outils favoris, noter_favori, contacts).
// ============================================================================

/** Types d'un favori, dans l'ordre de la liste (contrainte check de la table). */
export const FAVORI_TYPES = ["Talent manager", "Chef de projet", "Marque", "Agence", "Média", "Autre"] as const;
export type FavoriType = (typeof FAVORI_TYPES)[number];

/** Une note « pourquoi » : courte (280 caractères, comme la table). */
export const NOTE_MAX = 280;

export type Favori = {
  id?: string;
  contact_id: string;
  user_id: string;
  type: string;
  note?: string | null;
  created_at?: string | null;
};

export type ContactLite = {
  id: string;
  brand?: string | null;
  person?: string | null;
  role?: string | null;
  tag?: string | null;
  email?: string | null;
};

const fold = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Type saisi (app, Claude) → une valeur de la liste, sinon null. « TM », « talent » → Talent manager. */
export function typeFavori(raw: unknown): FavoriType | null {
  const f = fold(String(raw ?? ""));
  if (!f) return null;
  const exact = FAVORI_TYPES.find((t) => fold(t) === f);
  if (exact) return exact;
  if (/\b(tm|talent|talents)\b/.test(f)) return "Talent manager";
  if (/\b(chef|cheffe|chefs|project|projet|pm|cdp)\b/.test(f)) return "Chef de projet";
  if (/\b(media|medias|presse|press|journaliste|magazine)\b/.test(f)) return "Média";
  if (/\b(agences?|agency|rp|pr|regie)\b/.test(f)) return "Agence";
  if (/\b(marques?|brand|annonceur)\b/.test(f)) return "Marque";
  if (/\bautres?\b/.test(f)) return "Autre";
  return null;
}

/**
 * Type proposé quand on met l'étoile : d'après le poste (talent manager, chef de projet),
 * sinon d'après la catégorie de la fiche (Marque, Agence, Agence RP, Média), sinon Autre.
 */
export function typeParDefaut(c: Pick<ContactLite, "role" | "tag">): FavoriType {
  const role = fold(String(c.role ?? ""));
  if (/\btalent\b|\btalents\b/.test(role)) return "Talent manager";
  if (/\b(chef|cheffe|chefs) de projets?\b|\bproject manager\b|\bchargee? de projets?\b/.test(role)) return "Chef de projet";
  const tag = fold(String(c.tag ?? ""));
  if (tag === "marque" || tag === "pme") return "Marque";
  if (tag === "agence" || tag === "agence rp") return "Agence";
  if (tag === "media") return "Média";
  return "Autre";
}

/** Note propre : sans espaces autour, coupée à 280, vide → null. */
export function noteFavori(raw: unknown): string | null {
  const s = String(raw ?? "").replace(/\s+/g, " ").trim();
  return s ? s.slice(0, NOTE_MAX) : null;
}

/** Prénom court d'un compte : « Gianni.V » → « Gianni », « marc.test » → « Marc ». */
export function prenomCompte(nom: string | null | undefined): string {
  const first = String(nom ?? "").trim().split(/[.\s_]+/)[0] ?? "";
  return first ? first.charAt(0).toUpperCase() + first.slice(1) : "";
}

/** « Marc », « Marc et Gianni », « Marc, Gianni et Léa ». */
export function listeNoms(noms: string[]): string {
  const l = [...new Set(noms.filter(Boolean))];
  if (l.length <= 1) return l[0] ?? "";
  return `${l.slice(0, -1).join(", ")} et ${l[l.length - 1]}`;
}

export type FavoriDuContact = {
  contactId: string;
  /** Type retenu : celui du premier favori posé (le plus ancien). */
  type: FavoriType;
  /** Prénoms de qui l'a mis, dans l'ordre où ils l'ont mis. */
  qui: string[];
  /** Le compte connecté l'a-t-il mis ? */
  moi: boolean;
  /** Notes, chacune avec son auteur. */
  remarques: { qui: string; note: string }[];
  /** Les lignes brutes (pour modifier le sien). */
  lignes: Favori[];
};

const ms = (d: unknown) => {
  const t = new Date(String(d ?? "")).getTime();
  return Number.isFinite(t) ? t : 0;
};

/** Favoris regroupés par contact. `noms` : user_id → nom du compte ; `moi` : user_id connecté. */
export function favorisParContact(favoris: Favori[], noms: Map<string, string>, moi?: string | null): Map<string, FavoriDuContact> {
  const out = new Map<string, FavoriDuContact>();
  const tries = [...favoris].sort((a, b) => ms(a.created_at) - ms(b.created_at));
  for (const f of tries) {
    if (!f?.contact_id) continue;
    const nom = prenomCompte(noms.get(f.user_id)) || "Un membre de l'agence";
    let e = out.get(f.contact_id);
    if (!e) {
      e = { contactId: f.contact_id, type: typeFavori(f.type) ?? "Autre", qui: [], moi: false, remarques: [], lignes: [] };
      out.set(f.contact_id, e);
    }
    if (!e.qui.includes(nom)) e.qui.push(nom);
    if (moi && f.user_id === moi) e.moi = true;
    const n = noteFavori(f.note);
    if (n) e.remarques.push({ qui: nom, note: n });
    e.lignes.push(f);
  }
  return out;
}

export type GroupeFavoris<C> = { type: FavoriType; items: { contact: C; favori: FavoriDuContact }[] };

/** Liste Favoris rangée par type (ordre de FAVORI_TYPES), favoris des deux d'abord, puis par nom. */
export function grouperFavoris<C extends ContactLite>(contacts: C[], parContact: Map<string, FavoriDuContact>): GroupeFavoris<C>[] {
  const nomDe = (c: C) => String(c.brand || c.person || c.email || "").trim();
  return FAVORI_TYPES.map((type) => ({
    type,
    items: contacts
      .filter((c) => parContact.get(c.id)?.type === type)
      .map((c) => ({ contact: c, favori: parContact.get(c.id)! }))
      .sort((a, b) => b.favori.qui.length - a.favori.qui.length || nomDe(a.contact).localeCompare(nomDe(b.contact), "fr")),
  })).filter((g) => g.items.length > 0);
}

/** Ligne courte d'un favori : « ★ Marc et Gianni · « réactive » (Marc) ». */
export function texteFavori(f: FavoriDuContact): string {
  const avis = f.remarques.map((n) => (f.qui.length > 1 ? `« ${n.note} » (${n.qui})` : `« ${n.note} »`));
  return [`★ ${listeNoms(f.qui)}`, ...avis].join(" · ");
}

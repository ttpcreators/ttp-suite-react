/**
 * Chiffres Instagram venus de l'API officielle de Meta (fonctions ig-avatar,
 * ig-sync, ig-connect, ig-hashtag). Le serveur écrit une colonne `ig` (jsonb) sur
 * `creators`, `collabs` et `contacts` ; l'app ne fait que la lire.
 *
 * Lecture TOLÉRANTE : tant que la migration SQL (2026-10-13-instagram-api) n'est
 * pas passée, la colonne n'existe pas → on ne montre rien, sans casser la vue.
 */
import { DEMO_SANS_COMPTE, roleDemo } from "./demo/role";
import { ouvrirConnexion, pageRetour } from "@/lib/appNative";
import { EMPTY, fmtDepuis } from "./dates";
import { useCallback, useEffect, useState } from "react";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { supabase } from "./supabase";
import { useLiveKey } from "./useLive";
import { getCache, setCache } from "./viewCache";
import type { FeedPost } from "./igFeed";
import { lireRaison, type EssaiIg, type Raison } from "../../supabase/functions/_shared/igConnexion.ts";

// Règles de la connexion (raisons, messages, état, lien) : une seule source, partagée avec le serveur.
export {
  actionAgence,
  essaisRates,
  etatConnexion,
  lireRaison,
  MESSAGES_RAISON,
  RAISON_AGENCE,
  type EssaiIg,
  type EtatConnexion,
  type Raison,
} from "../../supabase/functions/_shared/igConnexion.ts";

export type IgSplit = { label: string; pct: number }[];
export type IgPostLite = {
  id: string;
  url: string;
  at: string;
  type?: string;
  product?: string;
  likes: number | null;
  comments: number;
  caption?: string;
  // Stats privées (créatrice qui a connecté son compte)
  reach?: number;
  saves?: number;
  shares?: number;
  views?: number;
};
export type IgCreator = {
  at?: string;
  ok?: string;
  why?: string | null;
  username?: string;
  followers?: number;
  posts?: number;
  er?: number | null;
  perWeek?: number | null;
  lastPost?: string | null;
  history?: { d: string; f: number }[];
  link?: { username: string; at: string; expires: string } | null;
  insights?: {
    at: string;
    reach: number | null;
    views: number | null;
    interactions: number | null;
    engaged: number | null;
    /** Vues et couverture moyennes de ses derniers reels (compte connecté). */
    reelViews?: number | null;
    reelReach?: number | null;
    age?: IgSplit;
    gender?: IgSplit;
    city?: IgSplit;
    country?: IgSplit;
  } | null;
  insightsWhy?: string | null;
  /** Message de Meta quand les statistiques privées sont refusées (ig-sync) : vue agence seulement. */
  insightsErr?: string | null;
  /** Ses 12 derniers posts (page « Mes stats ») : lus avec readFeed (src/lib/igFeed.ts). */
  feed?: FeedPost[];
};
export type IgCollab = { at?: string; ok?: string; why?: string | null; posts?: IgPostLite[] };
export type IgBrand = {
  at?: string;
  ok?: string;
  why?: string | null;
  username?: string;
  name?: string;
  website?: string;
  followers?: number;
  posts?: number;
  er?: number | null;
  perWeek?: number | null;
  lastPost?: { at: string; url: string } | null;
};

/** Raison renvoyée par Meta → phrase courte pour l'écran. */
const IG_WHY: Record<string, string> = {
  compte_perso: "compte personnel (Meta ne donne les chiffres que des comptes pro)",
  sans_photo: "pas de photo sur ce compte",
  sans_handle: "pas de @ Instagram sur la fiche",
  sans_createur: "pas de créateur sur la collab",
  meta_non_configure: "pas encore relié à Meta",
  meta_jeton: "le lien avec Meta a expiré, à refaire",
  meta_limite: "Meta freine les demandes, nouvel essai plus tard",
  meta_autorisation: "Meta n'a pas encore donné l'autorisation (validation de l'app)",
  page_429: "Instagram freine les demandes, nouvel essai à la prochaine visite",
  pause: "en attente, nouvel essai à la prochaine visite",
  profil_introuvable: "ce @ n'existe pas sur Instagram",
  page_sans_photo: "Instagram n'a pas donné la photo",
  nom_invalide: "le @ n'est pas valide",
  stockage: "la photo n'a pas pu être enregistrée",
  reseau: "Meta n'a pas répondu, nouvel essai plus tard",
  hashtag_invalide: "hashtag non valide",
  hashtag_introuvable: "hashtag inconnu d'Instagram",
  quota_proche: "pause pour ne pas dépasser le quota Meta, la suite au prochain passage",
  passage_plein: "pause : assez de profils lus d'un coup, la suite au prochain passage",
  page_introuvable: "le robot Meta ne voit pas la Page Facebook liée au compte Instagram de TTP",
  meta_validation: "Meta demande de valider l'app (accès avancé) pour cette fonction",
  migration_manquante: "la base n'est pas encore à jour (SQL à lancer)",
};
export const igWhyText = (why?: string | null) => (why ? IG_WHY[why] ?? `Instagram a refusé (${why})` : "");

const keyOf = (table: string, v: string) => (table === "collabs" ? v : v.trim().toLowerCase());

/**
 * Colonne `ig` d'une table, indexée par `key` (id, ou nom / marque en minuscules).
 * Renvoie aussi `put` pour poser tout de suite le résultat d'un « Actualiser ».
 */
export function useIgColumn<T extends object>(table: "creators" | "collabs" | "contacts", key: "id" | "name" | "brand") {
  const cacheKey = `ig:${table}:${key}`;
  const [map, setMap] = useState<Record<string, T>>(() => getCache<Record<string, T>>(cacheKey) ?? {});
  const live = useLiveKey();
  useEffect(() => {
    let alive = true;
    void fetchAllRows<Record<string, unknown>>((de, a) => supabase.from(table).select(`${key}, ig`).not("ig", "is", null).order("id").range(de, a) as unknown as Promise<{ data: Record<string, unknown>[] | null; error: { message: string } | null }>)
      .then(({ data, error }) => {
        if (!alive || error) return; // colonne absente : migration pas encore passée
        const m: Record<string, T> = {};
        for (const r of data) {
          const k = keyOf(table, String(r[key] ?? ""));
          const v = r.ig as T;
          if (!k || !v) continue;
          // Plusieurs contacts pour une marque : on garde celui qui a des chiffres.
          const fol = (x: T) => (x as { followers?: number }).followers ?? 0;
          if (m[k] && fol(m[k]) >= fol(v)) continue;
          m[k] = v;
        }
        setCache(cacheKey, m);
        setMap(m);
      });
    return () => {
      alive = false;
    };
  }, [table, key, cacheKey, live]);
  const put = useCallback(
    (k: string, v: T) =>
      setMap((m) => {
        const next = { ...m, [keyOf(table, k)]: v };
        setCache(cacheKey, next);
        return next;
      }),
    [table, cacheKey],
  );
  return [map, put] as const;
}

/** « Actualiser » une fiche maintenant (au lieu d'attendre le passage de la nuit). */
export async function igRefresh<T>(scope: "creator" | "collab" | "contact", id: string): Promise<{ ig?: T; error?: string }> {
  const { data, error } = await supabase.functions.invoke("ig-sync", { body: { scope, id } });
  if (error) return { error: "reseau" };
  noteQuota(data);
  return (data as { ig?: T; error?: string }) ?? { error: "reseau" };
}

/** Lance la connexion Instagram d'une créatrice (redirige vers Instagram). */
export async function igConnect(creator?: string): Promise<string | null> {
  if (roleDemo()) return DEMO_SANS_COMPTE;
  const origin = pageRetour();
  const { data, error } = await supabase.functions.invoke("ig-connect", { body: { action: "start", origin, creator } });
  const url = (data as { url?: string } | null)?.url;
  if (!error && url) {
    await ouvrirConnexion(url);
    return null;
  }
  const why = (data as { error?: string } | null)?.error;
  return why === "instagram_login_non_configure"
    ? "La connexion Instagram n'est pas encore activée par l'agence"
    : "Connexion impossible pour l'instant, réessaie";
}
export async function igDisconnect(creator?: string): Promise<boolean> {
  const { data, error } = await supabase.functions.invoke("ig-connect", { body: { action: "disconnect", creator } });
  return !error && !!(data as { ok?: boolean } | null)?.ok;
}
/**
 * Retour d'Instagram (?instagram=connected | error&raison=…) : nettoie l'adresse et
 * renvoie l'issue. La raison est une liste fermée (jamais un texte venu de l'adresse).
 */
export function consumeIgReturn(): { statut: "connected" } | { statut: "error"; raison: Raison } | null {
  const url = new URL(window.location.href);
  const flag = url.searchParams.get("instagram");
  if (!flag) return null;
  const raison = lireRaison(url.searchParams.get("raison"));
  url.searchParams.delete("instagram");
  url.searchParams.delete("raison");
  window.history.replaceState({}, "", url.toString());
  return flag === "connected" ? { statut: "connected" } : { statut: "error", raison };
}

/** Lien de connexion à envoyer par WhatsApp (fondateurs) : 7 jours, cette créatrice seulement. */
export async function igLien(creator: string): Promise<{ url: string; expires: string } | { error: string }> {
  const { data, error } = await supabase.functions.invoke("ig-connect", { body: { action: "lien", creator } });
  const d = data as { url?: string; expires?: string; error?: string } | null;
  if (!error && d?.url) return { url: d.url, expires: d.expires ?? "" };
  return { error: d?.error === "instagram_login_non_configure" ? "La connexion Instagram n'est pas réglée côté serveur" : "Lien impossible pour l'instant (réservé aux fondateurs)" };
}

export type IgEssai = EssaiIg & { via?: string | null; ig_username?: string | null };
/**
 * Tentatives de connexion d'une créatrice (table ig_connexions, la plus récente
 * d'abord) : lues dans la base, donc à jour même si elle est revenue d'Instagram sur un
 * autre navigateur. null pendant la lecture ; [] si rien (ou SQL pas encore passé).
 */
export function useIgConnexions(creatorId: string | null | undefined, refresh = 0): IgEssai[] | null {
  const [rows, setRows] = useState<IgEssai[] | null>(null);
  const live = useLiveKey();
  useEffect(() => {
    if (!creatorId) return;
    let alive = true;
    void supabase
      .from("ig_connexions")
      .select("at, ok, etape, raison, message, via, ig_username")
      .eq("creator_id", creatorId)
      .order("at", { ascending: false })
      .limit(20)
      .then(({ data, error }) => {
        if (alive) setRows(error ? [] : ((data as IgEssai[] | null) ?? []));
      });
    return () => {
      alive = false;
    };
  }, [creatorId, live, refresh]);
  return rows;
}

// ── Mise en forme ────────────────────────────────────────────────────────────
const frNum = (n: number) => String(n).replace(".", ",");
export const fmtEr = (er?: number | null) => (er == null ? "—" : `${frNum(er)} %`);
export const fmtPerWeek = (n?: number | null) => (n == null ? "—" : `${frNum(n)} / sem.`);
/** « aujourd'hui », « hier », « il y a 5 j », « il y a 3 sem. », « il y a 2 mois ». */
/** « il y a 23 j » en milieu de phrase (durée au format commun de dates.ts) ; « — » si inconnue. */
export function fmtAgo(iso?: string | null): string {
  const ago = fmtDepuis(iso);
  return ago ? (/^\d/.test(ago) ? `il y a ${ago}` : ago) : EMPTY;
}
/** Évolution des abonnés sur ~`days` jours (relevé quotidien de ig-sync). */
export function followersDelta(hist: IgCreator["history"], days = 30): number | null {
  const list = [...(hist ?? [])].sort((a, b) => a.d.localeCompare(b.d));
  if (list.length < 2) return null;
  const last = list[list.length - 1];
  const limit = new Date(Date.parse(last.d) - days * 86400000).toISOString().slice(0, 10);
  const base = [...list].reverse().find((x) => x.d <= limit) ?? list[0];
  return base === last ? null : last.f - base.f;
}
/** Format d'un post Instagram : Reel, Carrousel, Vidéo, Post. */
export function postKind(p: { type?: string; product?: string }): string {
  if (p.product === "REELS") return "Reel";
  if (p.type === "CAROUSEL_ALBUM") return "Carrousel";
  if (p.type === "VIDEO") return "Vidéo";
  return "Post";
}

// ── Compteur de demandes à Meta (table ig_quota, écrite par les fonctions) ──────
export type MetaQuota = {
  hourStart?: string;
  hourCalls?: number;
  dayCalls?: number;
  appPct?: number | null;
  bucPct?: number | null;
  blockedUntil?: string | null;
  lastAt?: string;
};
const QUOTA_EVENT = "ttp-ig-quota";
/** À appeler avec la réponse d'une fonction Instagram : met le compteur à jour partout. */
export function noteQuota(res: unknown) {
  const q = (res as { quota?: MetaQuota } | null)?.quota;
  if (q) window.dispatchEvent(new CustomEvent(QUOTA_EVENT, { detail: q }));
}
/** Dernier relevé du quota (null tant que la table n'existe pas ou qu'aucune demande n'a été faite). */
export function useMetaQuota(): MetaQuota | null {
  const [q, setQ] = useState<MetaQuota | null>(() => getCache<MetaQuota>("ig:quota"));
  const live = useLiveKey();
  useEffect(() => {
    let alive = true;
    void supabase.from("ig_quota").select("data").eq("id", 1).maybeSingle().then(({ data, error }) => {
      if (!alive || error || !data) return;
      setCache("ig:quota", data.data as MetaQuota);
      setQ(data.data as MetaQuota);
    });
    const on = (e: Event) => {
      const d = (e as CustomEvent<MetaQuota>).detail;
      setCache("ig:quota", d);
      setQ(d);
    };
    window.addEventListener(QUOTA_EVENT, on);
    return () => {
      alive = false;
      window.removeEventListener(QUOTA_EVENT, on);
    };
  }, [live]);
  return q;
}
/** Lecture du relevé : % utilisé, pause en cours, demandes restantes estimées. */
export function readQuota(q: MetaQuota | null, now = Date.now()) {
  const pct = Math.max(q?.appPct ?? 0, q?.bucPct ?? 0);
  const blockedMs = q?.blockedUntil ? Date.parse(q.blockedUntil) - now : 0;
  const blockedMin = blockedMs > 0 ? Math.ceil(blockedMs / 60000) : 0;
  const hourFresh = !!q?.hourStart && now - Date.parse(q.hourStart) < 3600000;
  const hourCalls = hourFresh ? q?.hourCalls ?? 0 : 0;
  // Estimation : si N demandes ont utilisé p %, il en reste environ N × (100 − p) / p.
  const left = pct > 0 && hourCalls > 0 ? Math.max(0, Math.round((hourCalls * (100 - pct)) / pct)) : null;
  // Minutes avant que la fenêtre d'une heure se vide (approximation).
  const resetMin = hourFresh && q?.hourStart ? Math.max(1, Math.ceil((Date.parse(q.hourStart) + 3600000 - now) / 60000)) : null;
  return { pct, blockedMin, hourCalls, dayCalls: q?.dayCalls ?? 0, left, resetMin };
}

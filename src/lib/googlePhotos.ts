import { supabase } from "./supabase";

/**
 * Photo de profil Google d'un correspondant (fonction mail-photos : « Autres contacts »
 * des boîtes partnerships@ et talent@). Les adresses demandées au même moment partent
 * ensemble (une requête par paquet de 100) ; réponses gardées 3 jours sur l'appareil
 * (« rien » : 1 jour, et seulement s'il est sûr). Hors agence, fonction absente ou droit Google
 * manquant → pas de photo, sans erreur : l'avatar passe à la source suivante (Gravatar, logo, initiale).
 *
 * `sur` : la réponse peut être retenue. Faux tant que la fonction en ligne est l'ancienne, qui ne
 * demandait pas les photos de profil (elle ne renvoie pas `profils`), qu'une boîte n'a pas répondu ou
 * que le réseau a manqué : l'app redemandera à la prochaine visite.
 */
export type PhotoGoogle = { url: string | null; sur: boolean };
const STORE = "ttp:google-photos:v3"; // v3 : oublie les « rien » d'avant les photos de profil (30/12/2026)
const ANCIENS = ["ttp:google-photos:v2"];
const DAY = 86_400_000;
type Stored = Record<string, [string, number]>;
const memory = new Map<string, PhotoGoogle>();
let pending = new Map<string, ((p: PhotoGoogle) => void)[]>();
let timer: ReturnType<typeof setTimeout> | null = null;
let disabled = false; // fonction absente ou pas agence : on n'insiste pas pendant la visite
let refuse = false; // pas agence (401) : il n'y aura jamais de photo ici, « rien » est sûr

function read(): Stored {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? "{}") as Stored;
  } catch {
    return {};
  }
}
function save(results: Record<string, string | null>) {
  try {
    const s = read();
    const now = Date.now();
    for (const [k, v] of Object.entries(results)) s[k] = [v ?? "", now];
    const keys = Object.keys(s);
    if (keys.length > 1500) for (const k of keys.slice(0, keys.length - 1500)) delete s[k];
    localStorage.setItem(STORE, JSON.stringify(s));
    for (const k of ANCIENS) localStorage.removeItem(k);
  } catch {
    /* stockage indisponible */
  }
}

/** Un « rien » de cette réponse est-il sûr ? (nouvelle fonction, et les deux boîtes lues) */
export function reponseSure(res: { boxes?: Record<string, string>; profils?: boolean }): boolean {
  return res.profils === true && Object.values(res.boxes ?? {}).every((st) => st === "ok" || st === "non_configure");
}

async function flush() {
  timer = null;
  const batch = pending;
  pending = new Map();
  const emails = [...batch.keys()];
  for (let i = 0; i < emails.length; i += 100) {
    const part = emails.slice(i, i + 100);
    let photos: Record<string, string> = {};
    let complete = false; // les deux boîtes ont été lues (sinon un « rien » n'est pas fiable)
    if (!disabled) {
      try {
        const { data, error } = await supabase.functions.invoke("mail-photos", { body: { emails: part } });
        if (error) {
          disabled = true;
          refuse = (error as { context?: { status?: number } }).context?.status === 401;
        } else {
          const res = (data ?? {}) as { photos?: Record<string, string>; boxes?: Record<string, string>; profils?: boolean };
          photos = res.photos ?? {};
          complete = reponseSure(res);
        }
      } catch {
        disabled = true;
      }
    }
    const results: Record<string, string | null> = {};
    for (const e of part) {
      const url = photos[e] ?? null;
      results[e] = url;
      const p = { url, sur: !!url || complete || refuse };
      memory.set(e, p);
      for (const fn of batch.get(e) ?? []) fn(p);
    }
    if (!disabled) save(complete ? results : Object.fromEntries(Object.entries(results).filter(([, url]) => url)));
  }
}

export function googlePhoto(email: string): Promise<PhotoGoogle> {
  const e = email.trim().toLowerCase();
  const connue = memory.get(e);
  if (connue) return Promise.resolve(connue);
  if (!e || disabled) return Promise.resolve({ url: null, sur: !e || refuse });
  const hit = read()[e];
  if (hit && Date.now() - hit[1] < (hit[0] ? 3 : 1) * DAY) {
    const p = { url: hit[0] || null, sur: true };
    memory.set(e, p);
    return Promise.resolve(p);
  }
  return new Promise((resolve) => {
    const list = pending.get(e) ?? [];
    list.push(resolve);
    pending.set(e, list);
    if (!timer) timer = setTimeout(() => void flush(), 60);
  });
}

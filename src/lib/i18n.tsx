import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

/**
 * Langue de l'ESPACE CRÉATEUR (un créateur anglophone le voit en anglais ; l'espace
 * agence reste en français). Le texte français sert de clé : t("Mes factures") renvoie
 * la traduction anglaise si elle existe, sinon le français (jamais de trou à l'écran).
 * Variables : t("Bonjour {name}", { name }) ; la traduction garde les mêmes {…}.
 * Hors d'un LangProvider (toute l'app agence), la langue est le français.
 *
 * Les textes anglais (src/lib/i18n/en*.ts) ne sont téléchargés que pour un espace en
 * anglais (13/12 : l'agence et les créateurs francophones ne les chargent plus à
 * l'ouverture). Tant qu'ils ne sont pas arrivés, l'espace reste en français ; un espace
 * resté en anglais la dernière fois les redemande dès le démarrage (`rememberLang`).
 */
export type Lang = "fr" | "en";

let EN: Readonly<Record<string, string>> | null = null;
let enLoading: Promise<void> | null = null;

/** Textes anglais déjà chargés (null tant qu'aucun espace anglais ne les a demandés). */
export function enDict(): Readonly<Record<string, string>> | null {
  return EN;
}

/** Charge les textes de `lang` (rien à faire pour le français). Ne rejette jamais : en cas d'échec, l'espace reste en français. */
export function loadLang(lang: Lang): Promise<void> {
  if (lang !== "en" || EN) return Promise.resolve();
  enLoading ??= import("./i18n/en").then(
    (m) => {
      EN = m.EN;
    },
    () => {
      enLoading = null; // réseau coupé : une prochaine demande retentera
    },
  );
  return enLoading;
}

const PREF_KEY = "ttp:langue-espace";

/** Retient la langue de l'espace créateur sur l'appareil (jamais pendant l'aperçu par l'agence). */
export function rememberLang(lang: Lang): void {
  try {
    localStorage.setItem(PREF_KEY, lang);
  } catch {
    /* stockage indisponible : rien à retenir */
  }
}

/** Avant la connexion : la langue du dernier espace ouvert ici, sinon celle de l'appareil. */
export function langueAppareil(): Lang {
  try {
    const gardee = localStorage.getItem(PREF_KEY);
    if (gardee) return langOf(gardee);
  } catch {
    /* stockage indisponible */
  }
  return typeof navigator === "undefined" || /^fr\b/i.test(navigator.language || "fr") ? "fr" : "en";
}

try {
  // `window` d'abord : sous Node 25 (tests), lire `localStorage` affiche un avertissement.
  if (typeof window !== "undefined" && window.localStorage?.getItem(PREF_KEY) === "en") void loadLang("en");
} catch {
  /* stockage indisponible : les textes arriveront avec la fiche */
}

/** Vrai quand les textes de `lang` sont là (toujours pour le français) ; sinon lance leur chargement. */
export function useLangReady(lang: Lang): boolean {
  const [, setLoaded] = useState(0);
  const ready = lang !== "en" || EN !== null;
  useEffect(() => {
    if (ready) return;
    let alive = true;
    void loadLang(lang).then(() => {
      if (alive) setLoaded((n) => n + 1);
    });
    return () => {
      alive = false;
    };
  }, [lang, ready]);
  return ready;
}

const LangContext = createContext<Lang>("fr");

/** Les enfants passent en anglais dès que les textes anglais sont arrivés (français en attendant). */
export function LangProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  const ready = useLangReady(lang);
  return <LangContext.Provider value={ready ? lang : "fr"}>{children}</LangContext.Provider>;
}

export function useLang(): Lang {
  return useContext(LangContext);
}

export type Vars = Record<string, string | number>;

export function translate(lang: Lang, fr: string, vars?: Vars): string {
  // hasOwn : « constructor », « toString »… ne sont ni des traductions ni des variables.
  const s = lang === "en" && EN && Object.hasOwn(EN, fr) ? EN[fr] : fr;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (Object.hasOwn(vars, k) ? String(vars[k]) : m)) : s;
}

/** t(texteFrançais, variables?) dans la langue de l'espace. */
export function useT(): (fr: string, vars?: Vars) => string {
  const lang = useLang();
  return useCallback((fr: string, vars?: Vars) => translate(lang, fr, vars), [lang]);
}

/** Locale des dates et nombres (« 20 octobre » / « 20 October »). */
export function localeOf(lang: Lang): string {
  return lang === "en" ? "en-GB" : "fr-FR";
}
export function useLocale(): string {
  return localeOf(useLang());
}

/** Langue enregistrée sur la fiche créateur (colonne `lang`), français par défaut. */
export function langOf(v: unknown): Lang {
  return v === "en" ? "en" : "fr";
}

/** Taille d'un fichier (« 1,8 Mo ») dans la langue de l'espace (« 1.8 MB »). */
export function tailleEn(lang: Lang, taille: string): string {
  return lang === "en" ? taille.replace(",", ".").replace(/\bMo\b/, "MB").replace(/\bKo\b/i, "KB") : taille;
}

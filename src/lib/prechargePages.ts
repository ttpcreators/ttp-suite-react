/**
 * Pages principales téléchargées en silence une fois l'accueil affiché : la première
 * ouverture de Collabs, To-do, Mails… n'attend plus son fichier (à chaque mise en ligne,
 * tous les fichiers sont à reprendre). Une page à la fois, quand l'appareil est au repos.
 * Rien en économie de données ou sur un réseau très lent (sauf dans l'app iPhone : rien à télécharger).
 */
import { estAppNative } from "./appNative";
import { preparerPage } from "./appUpdate";
import { apresDefilement } from "./defilement";

type Reseau = { saveData?: boolean; effectiveType?: string };

/** Le réseau permet-il de prendre de l'avance ? (Safari ne dit rien : oui.) */
export function reseauPermet(c: Reseau | undefined, enLigne: boolean): boolean {
  if (!enLigne) return false;
  if (!c) return true;
  return !c.saveData && !/2g|3g/.test(c.effectiveType ?? "");
}

/** Clés données à lazyImport (src/App.tsx), les plus ouvertes d'abord. */
const PAGES: (() => Promise<unknown>)[] = ["Collabs", "Todo", "Mails", "RosterTabs", "Planning", "CreatorDetail", "Contacts", "Messages", "Facturation"].map(
  (cle) => () => preparerPage(cle),
);

/** Toutes les autres pages de l'agence : préparées dans l'app iPhone seulement, où elles sont déjà sur
    le téléphone. Sans cela, React laisse l'écran vide 300 ms à la première ouverture de chacune. */
const AUTRES: (() => Promise<unknown>)[] = [
  "Stats", "Objectifs", "Briefs", "Documents", "Contrats", "Relances", "Devis", "Checklist", "AgentView", "Mediakit", "Gifting", "Debrief", "Envois", "Idees", "Parametres",
  "Reversements", "Echeances", "Exclusivites", "Prospection", "PagesVente", "Vivier", "Sourcing", "BaseCreateurs", "WhatsappView", "Compta", "Templates", "Activite",
  "Corbeille", "Acces", "Diagnostique", "EngagementSuivi", "Engagement", "Pricing",
].map((cle) => () => preparerPage(cle));

/** Lance le préchargement `delai` ms plus tard ; renvoie la fonction qui l'arrête. */
export function prechargerPages(delai = 2500, pages = estAppNative() ? [...PAGES, ...AUTRES] : PAGES): () => void {
  let arret = false;
  let t: ReturnType<typeof setTimeout> | undefined;
  const auRepos = (f: () => void) => {
    // Jamais sous un doigt : lire une page entière retient le défilement le temps de la lire.
    const libre = () => apresDefilement(f, 30_000);
    // requestIdleCallback absent sur Safari : petit délai à la place.
    if (typeof requestIdleCallback === "function") requestIdleCallback(libre, { timeout: 2000 });
    else t = setTimeout(libre, 150);
  };
  const suivante = (i: number) => {
    if (arret || i >= pages.length) return;
    const c = (navigator as Navigator & { connection?: Reseau }).connection;
    if (!estAppNative() && !reseauPermet(c, navigator.onLine)) return;
    // Échec (coupure, nouvelle version en ligne) : on s'arrête, la page se chargera à l'ouverture.
    pages[i]().then(() => auRepos(() => suivante(i + 1)), () => {});
  };
  t = setTimeout(() => auRepos(() => suivante(0)), delai);
  return () => {
    arret = true;
    clearTimeout(t);
  };
}

/**
 * App iPhone : les pages des onglets du bas se préparent, cachées, l'une après l'autre, pendant qu'on lit l'accueil.
 * Au premier toucher elles sont déjà là, avec leurs données (Marc, 31 déc. 2026 : « la rapidité, la fluidité »).
 * Jamais sous un doigt ni pendant qu'une page glisse (`occupe`) : on attend. Renvoie la fonction qui l'arrête.
 */
export function preparerOnglets<T>(ids: readonly T[], ajouter: (id: T) => void, occupe: () => boolean, delai = 3500, ecart = 900): () => void {
  let i = 0;
  const suivant = () => {
    if (i >= ids.length) return;
    const attend = occupe();
    if (!attend) ajouter(ids[i++]);
    t = setTimeout(suivant, attend ? 300 : ecart);
  };
  let t = setTimeout(suivant, delai);
  return () => clearTimeout(t);
}

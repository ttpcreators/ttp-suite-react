import { requestIntent, type OpenIntent } from "./openIntent";
import { buildDeepLink, openDeepLink } from "./deepLink";
import { natif } from "./natif";

/*
 * Appui long sur l'icône de l'app (iPhone) : les gestes les plus fréquents de chaque espace. iOS en
 * montre 4 au plus. Posés à la connexion, dans la langue de l'espace.
 */
type Raccourci = { id: OpenIntent; titre: string; symbole: string; page: string };

const AGENCE: Raccourci[] = [
  { id: "todo:new", titre: "Nouvelle tâche", symbole: "checkmark.circle", page: "todo" },
  { id: "event:new", titre: "Nouveau rendez-vous", symbole: "calendar", page: "planning" },
  { id: "mail:new", titre: "Écrire un mail", symbole: "envelope", page: "mails" },
];
const CREATEUR: Raccourci[] = [
  { id: "nouvelles:donner", titre: "Donner des nouvelles", symbole: "bubble.left", page: "accueil" },
  { id: "event:new", titre: "Nouveau rendez-vous", symbole: "calendar", page: "planning" },
];

export function poserRaccourcis(espace: "agence" | "createur", t: (cle: string) => string = (c) => c): void {
  const liste = espace === "agence" ? AGENCE : CREATEUR;
  void natif((p) => p.raccourcis({ actions: liste.map((r) => ({ id: `${espace}/${r.id}`, titre: t(r.titre), symbole: r.symbole })) }));
}

/** À la déconnexion : le menu de l'icône ne garde rien. */
export function retirerRaccourcis(): void {
  void natif((p) => p.raccourcis({ actions: [] }));
}

/** Un raccourci touché. L'espace n'est peut-être pas encore affiché : la demande l'attend. */
export function suivreRaccourci(id: string): void {
  const [espace, geste] = id.split("/");
  const r = (espace === "agence" ? AGENCE : CREATEUR).find((x) => x.id === geste);
  if (!r) return;
  requestIntent(r.id);
  // La page visée, par le lien habituel d'une notification : gardé tant que l'espace n'est pas prêt.
  openDeepLink(buildDeepLink(espace === "agence" ? { open: "view", view: r.page } : { open: "cs-tab", tab: r.page }));
}

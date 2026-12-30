/**
 * L'ancienne icône : TTP Suite ajoutée à l'écran d'accueil d'un iPhone depuis Safari, avant l'app de
 * l'App Store. Les deux ont la même image et le même nom, et chacune reçoit les notifications de son
 * côté : qui garde les deux reçoit tout en double (Marc, 30 déc. 2026).
 *
 * Quand le compte a aussi l'app, l'ancienne icône dit comment la supprimer
 * (src/components/ancienne-icone.tsx) et ne propose plus d'activer les notifications. Elle ne se tait
 * toute seule que si l'app AFFICHE vraiment les siennes : au premier lancement, iOS les range sans
 * bruit, et la version 1.0 ne dit pas où elle en est. Avec elle, c'est la personne qui les coupe ici.
 *
 * Règles pures : la lecture est dans appIphoneDb.ts, les gestes dans push.ts.
 */

/** L'app iPhone de ce compte : pas inscrite, inscrite, ou inscrite et ses notifications s'affichent. */
export type AppIphone = "absente" | "inscrite" | "affiche";

const NOM = "TTP Suite iPhone";
const AFFICHE = "notifications affichées";

/** Ce que l'app iPhone écrit dans `push_subscriptions.ua` (la 1.0 écrit toujours le nom seul). */
export const uaAppIphone = (affiche: boolean): string => (affiche ? `${NOM}, ${AFFICHE}` : NOM);

/** Les adresses « apns:… » du compte connecté. */
export function etatAppIphone(lignes: readonly { ua: string | null }[]): AppIphone {
  if (!lignes.length) return "absente";
  return lignes.some((l) => l.ua?.includes(AFFICHE)) ? "affiche" : "inscrite";
}

/** L'iPad garde sa version web : l'app est faite pour l'iPhone. */
export const surIphone = (ua: string): boolean => /iPhone/.test(ua);

/** Clé localStorage : cette icône s'est tue pour l'app (à part de « Désactiver », qui est un choix). */
export const CLE_RELAIS = "ttp:push:relais";
/** Clé localStorage : la dernière fois que l'explication s'est ouverte toute seule. */
export const CLE_ANCIENNE_ICONE = "ttp:ancienne-icone:vue";

/** Les notifications arrivent-elles dans l'app ? Lecture impossible (null) : le dernier état connu. */
export const recuesDansApp = (app: AppIphone | null, relais: boolean): boolean => (app === null ? relais : app !== "absente");

/**
 * Ce que l'ancienne icône fait de ses notifications. `app` vaut null si la lecture a échoué : on ne
 * touche à rien. « reprendre » : l'app a été supprimée ou déconnectée, sans quoi plus rien n'arriverait.
 */
export function gesteRelais(x: { app: AppIphone | null; relais: boolean; abonnee: boolean }): "taire" | "reprendre" | null {
  if (x.app === "absente") return x.relais ? "reprendre" : null;
  return x.app === "affiche" && x.abonnee ? "taire" : null;
}

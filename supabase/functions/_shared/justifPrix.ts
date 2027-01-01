// ============================================================================
// _shared/justifPrix.ts : pourquoi ce prix ? Ce que Marc peut dire à un créateur, au téléphone.
// ----------------------------------------------------------------------------
// Demande de Gianni (1er janvier 2027) : pour chaque prix de chaque créateur, une explication vraie, que
// le créateur trouve le prix trop bas ou haut. Tout est tiré de SA grille (prixGrille.ts) : rien n'est
// écrit à la main, donc rien ne peut contredire le prix affiché, et tout suit quand ses chiffres bougent.
// Jamais de plancher ni de commission ici : ces phrases sont faites pour être dites au créateur. Ce qui
// n'est que pour Marc est dans `pourMarc`. Logique pure, testée par justifPrix.test.ts.
// ============================================================================

import { AJUSTEMENT, PARTS, PRIX_MIN, QUARTILES, TAUX_VUES, UGC_MAX, UGC_MIN, unites, type Composition, type Devis, type FormatCompo, type Grille, type PrixPack } from "./prixGrille.ts";

export type Justif = {
  /** D'où vient ce prix. */ pourquoi: string[];
  /** S'il le trouve trop bas. */ bas: string[];
  /** S'il le trouve haut. */ haut: string[];
  /** Ce qui le ferait monter, avec le chiffre à atteindre. */ monter: string[];
  /** À savoir avant d'appeler : ne se dit pas. */ pourMarc: string[];
};

const nb = (n: number) => Math.round(n).toLocaleString("fr-FR").replace(/\s/g, "\u00a0");
const eur = (n: number) => `${nb(n)}\u00a0€`;
const pc = (n: number) => `${String(Math.round(n * 100) / 100).replace(".", ",")}\u00a0%`;
const AJ = `${Math.round(AJUSTEMENT * 100)}\u00a0%`;
/** Les vues se donnent en rond : vers le haut pour un seuil à dépasser, vers le bas pour un seuil à ne pas franchir. */
const rond = (n: number, haut: boolean) => { const p = n >= 10_000 ? 1000 : 100; return (haut ? Math.ceil(n / p) : Math.floor(n / p)) * p; };

export function justifReel(g: Grille): Justif {
  const q = QUARTILES.find((x) => g.abonnes <= x.jusqua)!, e = g.engagement, j: Justif = { pourquoi: [], bas: [], haut: [], monter: [], pourMarc: [] };
  const prix = eur(g.prix.reel), mini = g.base <= PRIX_MIN;
  j.pourquoi.push(mini
    ? `On part d'un minimum : aucun Reel n'est vendu moins de ${eur(PRIX_MIN)}, même sur un petit compte.`
    : `On part de tes ${nb(g.abonnes)} abonnés : avec notre barème, ça donne ${eur(g.base)}. C'est le même barème pour tous les créateurs de l'agence.`);

  if (e.er !== null && e.position === "fort") {
    j.pourquoi.push(`Ton engagement est de ${pc(e.er)}. C'est dans le quart le plus fort des comptes de ta taille : on ajoute ${AJ}.`);
    j.haut.push(`Ton public réagit plus que celui des autres comptes de ta taille : ${pc(e.er)} d'engagement, quand le quart le plus fort commence à ${pc(q.haut)}. Une marque paie pour ça.`);
    j.bas.push(`Ton bon engagement est déjà compté : il ajoute ${AJ} au prix de départ.`);
  } else if (e.er !== null && e.position === "faible") {
    j.pourquoi.push(`Ton engagement est de ${pc(e.er)}. C'est dans le quart le plus bas des comptes de ta taille : on retire ${AJ}.`);
    j.bas.push(`Les marques regardent d'abord les likes et les commentaires. En ce moment tu es à ${pc(e.er)}, sous les ${pc(q.bas)} où commence la moyenne de ta taille. Si on affiche plus, elles comparent et elles passent leur chemin.`);
    j.monter.push(`Un engagement au-dessus de ${pc(q.bas)} : on enlève la baisse de ${AJ}.`);
  } else if (e.er !== null) {
    j.pourquoi.push(`Ton engagement est de ${pc(e.er)}. C'est dans la moyenne des comptes de ta taille : il ne change pas le prix.`);
    j.bas.push(`Ton engagement est dans la moyenne de ta taille (${pc(e.er)}). Le prix suit donc le marché, ni plus ni moins.`);
    j.haut.push(`Ton engagement tient la route : ${pc(e.er)}, dans la moyenne des comptes de ta taille. Le prix est celui du marché, il n'est pas gonflé.`);
    j.monter.push(`Un engagement au-dessus de ${pc(q.haut)} : on ajoute ${AJ}.`);
  } else {
    j.pourquoi.push(`Ton engagement n'est pas compté (${e.raison === "likes masqués" ? "tes likes sont masqués" : e.raison}) : le prix repose sur tes abonnés.`);
    j.monter.push(e.raison === "likes masqués" ? `Affiche tes likes, ou envoie une capture de tes statistiques : avec un engagement au-dessus de ${pc(q.haut)}, on ajoute ${AJ}.` : `Un engagement au-dessus de ${pc(q.haut)}, une fois mesuré : on ajoute ${AJ}.`);
    j.pourMarc.push(`Engagement pas mesuré. Une fois connu, il peut aussi baisser le prix de ${AJ}, s'il est sous ${pc(q.bas)}.`);
  }

  const attendu = g.abonnes * TAUX_VUES, plus = rond(attendu * 1.5, true), moins = rond(attendu * 0.5, false);
  if (g.vues.ratio === null) {
    j.monter.push(`Envoie une capture de tes vues par Reel : si tu dépasses d'habitude ${nb(plus)} vues, on ajoute ${AJ}.`);
    j.pourMarc.push(`Ses vues ne sont pas dans le calcul. Sous ${nb(moins)} vues par Reel, elles feraient baisser le prix de ${AJ}.`);
  } else if (g.vues.coef > 1) {
    j.pourquoi.push(`Tes vues sont bien au-dessus de ce qu'on attend d'un compte de ta taille : on ajoute ${AJ}.`);
    j.haut.push(`Tes Reels sortent de ton cercle d'abonnés : environ ${nb(g.vues.ratio * attendu)} vues, pour ${nb(attendu)} attendues. La marque touche plus de monde, donc elle paie plus.`);
  } else if (g.vues.coef < 1) {
    j.pourquoi.push(`Tes vues sont sous la moitié de ce qu'on attend d'un compte de ta taille : on retire ${AJ}.`);
    j.bas.push(`En ce moment tes Reels font environ ${nb(g.vues.ratio * attendu)} vues, pour ${nb(attendu)} attendues à ta taille. La marque paie les gens qu'elle touche.`);
    j.monter.push(`Des Reels au-dessus de ${nb(rond(attendu * 0.5, true))} vues d'habitude : on enlève la baisse de ${AJ}.`);
  } else {
    j.pourquoi.push("Tes vues sont celles qu'on attend d'un compte de ta taille : elles ne changent pas le prix.");
    j.monter.push(`Des Reels au-dessus de ${nb(plus)} vues d'habitude : on ajoute ${AJ}.`);
  }

  if (g.dealMediane !== null && g.releveParDeals) {
    j.pourquoi.push(`Des marques ont déjà payé tes Reels autour de ${eur(g.dealMediane)} : on remonte donc ton prix à ce niveau.`);
    j.bas.push(`C'est déjà plus que ce que donnent tes chiffres seuls. On s'appuie sur ce que des marques ont vraiment payé pour toi : ${eur(g.dealMediane)}.`);
    j.haut.push(`Ce n'est pas un prix inventé : des marques ont déjà payé tes Reels autour de ${eur(g.dealMediane)}.`);
    j.monter.push("Un prochain Reel signé plus cher : ton prix suit, tout seul.");
  } else if (g.dealMediane !== null) {
    j.bas.push(`Tes Reels déjà signés étaient autour de ${eur(g.dealMediane)}. On te présente donc plus cher qu'avant.`);
    j.haut.push(`Oui, c'est plus que tes derniers Reels (autour de ${eur(g.dealMediane)}). Tes chiffres d'aujourd'hui permettent de viser plus haut.`);
  } else j.monter.push("Des Reels signés plus cher que ce prix : on ne redescend plus en dessous.");

  j.bas.push("Plus un compte grandit, plus chaque abonné ajoute au prix, mais un peu moins que le précédent. C'est pareil partout sur le marché.",
    `Et ${prix}, c'est pour un seul Reel. La publicité avec ta vidéo, l'exclusivité ou les droits se paient en plus.`);
  j.haut.push("Ce prix paie plus qu'une vidéo : l'idée, le tournage, le montage, les retouches et la confiance de ton public.",
    "Une marque négocie presque toujours. Si on part trop bas, on ne peut plus remonter.");
  return j;
}

const PART = (x: number) => `${Math.round(x * 100)}\u00a0%`;
/** Ce qui distingue chaque format d'un Reel. */
const FORMATS: Record<Exclude<FormatCompo, "reel" | "ugc">, { nom: string; pourquoi: string; bas: string; haut: string }> = {
  post: { nom: "Un post", pourquoi: "Un post se voit surtout chez tes abonnés ; un Reel va aussi chercher des gens qui ne te connaissent pas.", bas: "Une photo demande moins de travail qu'un Reel et touche moins de monde. Si la marque veut plus, on la pousse vers un Reel.", haut: "Un post reste sur ton profil : la marque y est encore visible des mois après." },
  carrousel: { nom: "Un carrousel", pourquoi: "Un carrousel demande plusieurs images et se lit plus longtemps qu'un post, mais il touche moins de monde qu'un Reel.", bas: "Il est déjà payé plus cher qu'un post. Il reste sous le Reel, qui touche plus de nouvelles personnes.", haut: "Il y a plusieurs images à préparer, et les gens s'y arrêtent plus longtemps : c'est plus de travail et plus d'attention qu'une photo." },
  stories: { nom: "Un lot de 3 stories", pourquoi: "Une story disparaît au bout de 24 heures et se voit surtout chez tes abonnés.", bas: "Ce sont trois stories d'un coup, rapides à faire, qui ne restent pas sur ton profil. Vendues avec un Reel, elles rapportent plus.", haut: "Ce sont tes abonnés les plus proches qui regardent tes stories, et ils peuvent cliquer sur un lien : c'est là que la marque vend." },
};

export function justifFormat(g: Grille, f: FormatCompo): Justif {
  const r = justifReel(g);
  if (f === "reel") return r;
  if (f === "ugc") {
    return {
      pourquoi: [`Ici tu fabriques la vidéo, mais tu ne la publies pas. La marque paie ton travail, pas ton audience : entre ${eur(UGC_MIN)} et ${eur(UGC_MAX)}, quelle que soit la taille du compte.`],
      bas: [`Tes abonnés ne comptent pas dans ce prix, puisque rien ne sort chez toi. Un compte beaucoup plus gros ne dépasse pas ${eur(UGC_MAX)} non plus.`, "Si la marque veut ton public, c'est un Reel qu'il lui faut, et il se paie bien plus cher."],
      haut: ["Même sans publication, il y a l'idée, le tournage et le montage. Et la marque garde une vidéo prête à servir."],
      monter: ["Si la marque veut s'en servir en publicité ou plus longtemps : ça se paie en plus."],
      pourMarc: [],
    };
  }
  const x = FORMATS[f], part = PART(PARTS[f]);
  return {
    pourquoi: [`${x.nom} vaut ${part} d'un Reel, et ton Reel est à ${eur(g.prix.reel)}.`, x.pourquoi],
    bas: [x.bas, ...r.bas.slice(0, 1)],
    haut: [x.haut, ...r.haut.slice(0, 1)],
    monter: ["Il suit ton Reel : tout ce qui fait monter le Reel fait monter celui ci.", ...r.monter.slice(0, 2)],
    pourMarc: r.pourMarc,
  };
}

/** Un ensemble de contenus : un pack, ou le devis sur mesure en cours. */
export function justifEnsemble(g: Grille, o: { plein: number; total: number; remisePct: number; contenu: Partial<Composition>; majorations?: Devis["majorations"] }): Justif {
  const r = justifReel(g), u = unites(o.contenu), eco = o.plein - o.total, maj = o.majorations ?? [];
  const nbContenus = String(Math.round(u * 10) / 10).replace(".", ",");
  return {
    pourquoi: [
      ...(o.remisePct && eco > 0 ? [`À l'unité, ça ferait ${eur(o.plein)}. La marque prend l'ensemble, donc elle a ${eur(eco)} de moins.`, `La remise dépend du nombre de contenus : 15 % pour deux, 20 % à partir de trois, 25 % à partir de six, jamais plus. Ici il y en a ${nbContenus}, trois stories comptant pour un.`] : [`C'est la somme des contenus, à leur prix à l'unité.`]),
      ...maj.map((m) => (m.montant ? `${m.libelle} : ${eur(m.montant)} de plus.` : `${m.libelle}.`)),
    ],
    bas: [
      ...(o.remisePct ? [`Tu signes ${eur(o.total)} d'un coup avec une seule marque, au lieu de chercher plusieurs petits contrats.`, "La remise ne dépasse jamais 25 %. Au-delà on préfère dire non."] : []),
      "Une marque déjà signée, c'est un seul échange, un seul contrat et souvent un seul jour de tournage.",
      ...r.bas.slice(0, 1),
    ],
    haut: [`La marque y gagne déjà${eco > 0 && o.remisePct ? ` ${eur(eco)}` : ""} par rapport à l'unité, et plusieurs contenus marquent plus les gens qu'un seul.`, ...r.haut.slice(0, 1)],
    monter: ["Il suit le prix de ton Reel.", ...r.monter.slice(0, 2)],
    pourMarc: r.pourMarc,
  };
}
export const justifPack = (g: Grille, p: PrixPack): Justif => justifEnsemble(g, { plein: p.unitaire, total: p.prix, remisePct: p.remise, contenu: p.contenu });
export const justifDevis = (g: Grille, d: Devis, contenu: Partial<Composition>): Justif => justifEnsemble(g, { plein: d.sousTotal, total: d.sousTotal - d.remise, remisePct: d.remisePct, contenu, majorations: d.majorations });

export const RUBRIQUES = [["pourquoi", "D'où vient ce prix"], ["bas", "S'il le trouve trop bas"], ["haut", "S'il le trouve haut"], ["monter", "Ce qui le fera monter"], ["pourMarc", "Pour toi, à ne pas dire"]] as const;
export const texteJustif = (titre: string, j: Justif): string => [`### ${titre}`, ...RUBRIQUES.filter(([k]) => j[k].length).map(([k, t]) => `${t} :\n${j[k].map((x) => `- ${x}`).join("\n")}`)].join("\n");

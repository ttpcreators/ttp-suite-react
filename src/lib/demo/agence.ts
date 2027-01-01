/**
 * La suite des exemples de la démonstration, côté agence : contrats, scouting, sportifs, base de
 * créateurs, pages de vente et bilans. Tout est inventé, comme dans `donnees.ts`.
 */
import { brandTerms, contractHTML, type BrandFields } from "@/lib/brandContract";
import { SCENARIO_DEFAULT } from "../../../supabase/functions/_shared/brandClauses.ts";
import { agenceDe } from "../../../supabase/functions/_shared/contractSettings.ts";
import { depuisUnites, nouvellePage } from "../../../supabase/functions/_shared/pageVente.ts";
import type { Ligne, Tables } from "./donnees";

type Outils = {
  uid: (prefixe: string, n: number) => string;
  iso: (jours: number, heure?: number) => string;
  jour: (jours: number) => string;
  creators: { id: string; name: string }[];
};

/** Le bilan d'une collab terminée (Debrief, et « Bilans » dans l'espace du créateur). */
export const bilanDemo = (createur: string) => ({
  brand: "Alpa Outdoor", creator: createur, period: "Novembre 2026", deliverables: "1 Reel + 3 stories", budget: "1 600 €", revenue: "—", roi: "—", tone: "success",
  summary: "Le Reel a dépassé la moyenne du compte de 38 %. Beaucoup d'enregistrements, et des questions sur la veste en commentaire.",
  kpis: [{ l: "Reach", v: "96 400" }, { l: "Vues", v: "148 000" }, { l: "Interactions", v: "7 920" }, { l: "Engagement", v: "8,2 %" }],
  highlights: ["612 enregistrements en une semaine", "Le lien en story ouvert 940 fois"],
  renewal: "Un second Reel au printemps, sur le même parcours.",
  calc: {
    mode: "detail", followers: "67800", postsCount: "2", basis: "reach", shots: [],
    stats: [
      { id: "s1", kind: "Reel", reach: 81_200, likes: 5_940, comments: 214, saves: 612, shares: 388, views: 129_000 },
      { id: "s2", kind: "Story", reach: 15_200, likes: 402, comments: 0, saves: 0, shares: 364, views: 19_000 },
    ],
  },
});

export function donneesAgence({ uid, iso, jour, creators }: Outils): { tables: Tables; reglages: Ligne } {
  const nom = (i: number) => creators[i].name;
  const agence = agenceDe(null);
  const contrat = (n: number, type: "marque" | "ugc", brand: string, c: number, value: string, deliverables: string, status: string, j: number) => {
    const f: BrandFields = { ...SCENARIO_DEFAULT, ctType: type, brand, value, commission: "20", duration: "1 mois", deliverables, extra: [] };
    const { parties, terms } = brandTerms(f, nom(c), agence);
    const ref = `TTP-2026-${101 + n}`;
    const clauses = [
      { l: "Objet", v: `Le Créateur réalise pour ${brand} les contenus décrits ci-dessus et les publie sur son compte.` },
      { l: "Validation", v: "La marque relit chaque contenu avant sa publication. Une série de retouches est comprise." },
      { l: "Mention de la collaboration", v: "Chaque publication porte la mention « Collaboration commerciale »." },
      { l: "Paiement", v: "La facture est réglée à trente jours." },
    ];
    const title = type === "ugc" ? "Contrat de création de contenus" : "Contrat de collaboration";
    return {
      id: `demo-contrat-${n}`, ctType: type, ctName: nom(c), brand, ref, status, title, ts: Date.parse(iso(j)),
      html: contractHTML({ ref, meta: { label: type === "ugc" ? "UGC" : "MARQUE × CRÉATEUR", title }, ctName: nom(c), brand, parties, terms, clauses, agence: agence }),
    };
  };
  const contrats = [
    contrat(1, "marque", "Maison Alba", 0, "2 400 € HT", "1 Reel + 3 stories", "signed", -12),
    { ...contrat(2, "marque", "Orizon Nutrition", 1, "3 000 € HT", "2 Reels", "pending", -5), envoyeLe: Date.parse(iso(-2)) },
    contrat(3, "ugc", "Studio Velta", 2, "1 500 € HT", "3 vidéos", "changes", -2),
    contrat(4, "marque", "Lueur Bien-être", 4, "2 100 € HT", "1 Reel + 1 carrousel", "signed", -34),
  ];

  // Scouting : des profils à différentes étapes, avec leurs relevés d'abonnés.
  const POOL: [string, string, string, number, number, string][] = [
    ["Jade Roussel", "Fitness", "discussion", 86_200, 5.8, "Coach à Lyon, publie quatre fois par semaine."],
    ["Noé Lambert", "Food", "contacter", 41_500, 7.1, "Recettes de coureur, très bons commentaires."],
    ["Élise Morvan", "Voyage", "observation", 128_000, 4.2, "Randonnées en famille, ton simple."],
    ["Malo Guérin", "Sport", "observation", 33_900, 6.4, ""],
  ];
  const SPORTIFS: [string, string, string, string, string, number, number][] = [
    ["Aya Benoît", "Athlétisme", "AC Rivage", "Espoir", "contacter", 18_700, 9.2],
    ["Tom Vasseur", "Boxe", "Ring du Port", "Semi-pro", "observation", 26_300, 8.1],
  ];
  const compte = (n: string) => `${n.toLowerCase().normalize("NFD").replace(/[^a-z]/g, "")}.demo`;
  const suivi = (status: string, abonnes: number, igEr: number) => ({
    status, igEr, igPw: 3.5, igPosts: 214, igPhoto: null,
    snaps: [-60, -30, 0].map((j, k) => ({ date: jour(j), value: Math.round(abonnes * (0.94 + k * 0.03)) })),
  });
  const creator_pool = POOL.map(([name, tag, , , , note], i) => ({ id: uid("6", i + 1), name, handle: `@${compte(name)}`, email: i < 2 ? `${compte(name).split(".")[0]}@example.com` : null, tag, note, last_contacted: i ? null : iso(-4), sort_order: i, created_at: iso(-20 + i) }));
  const athlete_pool = SPORTIFS.map(([name, tag, club, level], i) => ({ id: uid("7", i + 1), name, handle: `@${compte(name)}`, email: null, tag, club, level, note: null, last_contacted: null, sort_order: i, created_at: iso(-9 + i) }));

  // Base créateurs : les profils lus par l'app.
  const BASE: [string, number, number, string, string[]][] = [
    ["Jade Roussel", 86_200, 5.8, "Coach fitness 📍 Lyon", ["Orizon Nutrition"]],
    ["Noé Lambert", 41_500, 7.1, "Cuisine et recettes simples, Bordeaux", []],
    ["Élise Morvan", 128_000, 4.2, "Voyage et rando en famille, Annecy", ["Alpa Outdoor"]],
    ["Camille Ferrand", 212_000, 3.6, "Mode et dressing, Paris", ["Brise Eyewear", "Maison Alba"]],
    ["Idris Collet", 57_800, 6.9, "Tech et setup, Nantes", []],
    ["Rose Delmas", 74_300, 5.1, "Beauté et soin naturel, Marseille", ["Lueur Bien-être"]],
  ];
  const ig_profiles = BASE.map(([name, followers, er, bio, deals], i) => ({ username: compte(name), at: iso(-1), scanned_at: iso(-1), why: null, data: { name, followers, er, perWeek: 3 + (i % 3), lastPost: iso(-1 - i), bio, deals, cites: [], isBrand: false, platform: "instagram" } }));
  const creator_lists = [{ id: uid("6", 50), slug: "demo-running", title: "Running, printemps", brand: "Alpa Outdoor", intro: "", usernames: [compte("Jade Roussel"), compte("Élise Morvan")], public: false, updated_at: iso(-3) }];

  // Pages de vente : une en ligne, une en préparation.
  const IDEE = {
    fin: "Une sortie", gras: "au lever du jour",
    temps: [
      { titre: "Le réveil", texte: "Il fait nuit, le sac est prêt.", secondes: 4 },
      { titre: "La montée", texte: "Le souffle, le vent, le produit en situation.", secondes: 14 },
      { titre: "Le sommet", texte: "Le soleil arrive, on voit la marque.", secondes: 7 },
    ],
  };
  const page = (n: number, marque: string, c: number, prix: Record<string, number>, publiee: boolean) => {
    const brouillon = nouvellePage({ marque, jour: jour(-2), createurs: [{ ligne: creators[c], prix, fiche: { idee: IDEE } }] });
    Object.assign(brouillon.createurs[0], depuisUnites({ ...brouillon.createurs[0], unites: { reel: Math.round(prix.un * 0.87), carrousel: Math.round(prix.un * 0.65), post: Math.round(prix.un * 0.52), lots: Math.round(prix.un * 0.3), ugc: 300 } }), { atouts: ["Ses sorties sont vraies, sans mise en scène", "Son public lui demande ce qu'il porte"] });
    brouillon.createurs[0].idees = [
      { titre: "Le dernier virage", resume: "Une sortie qui se passe mal, filmée sans rien cacher. Le produit sert au moment où tout le monde aurait fait demi-tour.", format: "Reel de 30 à 45 secondes", debut: "« Là, j'ai voulu rentrer. »", deroule: [{ moment: "0 à 5 s", texte: "La pluie, le sac trop lourd, la phrase." }, { moment: "5 à 25 s", texte: "Une pause à l'abri, le produit sort du sac." }, { moment: "25 à 40 s", texte: "Le virage, puis la vue." }], produit: "On le voit servir, sans pause publicitaire.", stories: "La préparation du sac, la veille au soir.", pourquoi: "Son public aime les sorties racontées telles qu'elles sont." },
      { titre: "Le sac de quelqu'un d'autre", resume: "Il échange son sac avec un ami et part avec ce qu'il y trouve. Un seul objet fait l'unanimité.", format: "Reel de 30 secondes", debut: "Deux sacs, un échange, aucune triche.", deroule: [{ moment: "0 à 5 s", texte: "L'échange." }, { moment: "5 à 20 s", texte: "Il découvre, il rit, il râle." }, { moment: "20 à 30 s", texte: "Il garde une seule chose." }], produit: "C'est l'objet qu'il ne rend pas.", stories: "Un sondage : que garderiez-vous ?", pourquoi: "Ses vidéos à deux sont celles qu'on s'envoie." },
    ];
    return { id: uid("6", 60 + n), jeton: String(n).repeat(32), marque, contact_id: null, prospect_id: null, brouillon, publie: publiee ? brouillon : null, publie_le: publiee ? iso(-2) : null, coupe_le: null, version: 1, maj_par: "Camille", maj_le: iso(-2 + n), created_at: iso(-3 + n) };
  };
  const propositions = [page(1, "Alpa Outdoor", 3, { un: 5200, deux: 10_200, trois: 15_000 }, true), page(2, "Lueur Bien-être", 0, { un: 5600, deux: 11_000, trois: 16_200 }, false)];
  const propositions_suivi = [{ id: uid("6", 70), proposition_id: propositions[0].id, type: "ouverture", cle: "v1", createur: null, formule: null, montant: null, detail: null, nom: null, message: null, created_at: iso(-1, 11) }];

  return {
    tables: { creator_pool, athlete_pool, ig_profiles, creator_base_meta: [], creator_lists, propositions, propositions_suivi, fiches_vente: [] },
    reglages: {
      brandContractHistory: contrats,
      debriefData: [bilanDemo(nom(3))],
      contractDeadlines: ([[0, "représentation", -330, 12], [1, "représentation", -120, 12], [2, "marque", -20, 2], [5, "représentation", -200, 12]] as [number, string, number, number][])
        .map(([c, type, j, months], i) => ({ id: `demo-fin-${i}`, creator: nom(c), type, start: jour(j), months })),
      poolTracking: Object.fromEntries(creator_pool.map((l, i) => [l.id, suivi(POOL[i][2], POOL[i][3], POOL[i][4])])),
      athleteTracking: Object.fromEntries(athlete_pool.map((l, i) => [l.id, suivi(SPORTIFS[i][4], SPORTIFS[i][5], SPORTIFS[i][6])])),
    },
  };
}

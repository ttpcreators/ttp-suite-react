/**
 * Les exemples de la démonstration (voir `etat.ts`). Tout est inventé : personnes, marques,
 * montants et messages. Les dates suivent le jour où on l'ouvre.
 */
import paysageSoir from "@/assets/verre/fond-soir.webp";
import paysage from "@/assets/verre/fond.webp";
import { langueAppareil } from "@/lib/i18n";
import { STEP_COUNT } from "../collabs";
import { bilanDemo, donneesAgence } from "./agence";
import type { EventKind } from "../eventKind";
import { ASSOCIE_DEMO, COMPTE_DEMO, type RoleDemo } from "./etat";

export type Ligne = Record<string, unknown>;
export type Tables = Record<string, Ligne[]>;
export type DonneesDemo = { tables: Tables; fonction: (nom: string, corps: Ligne) => unknown };

const uid = (prefixe: string, n: number) => `${prefixe}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const sansAccent = (t: string) => t.toLowerCase().normalize("NFD").replace(/[^a-z]/g, "");

type Fil = { de: string; adresse: string; objet: string; extrait: string; texte: string[]; jours: number; heure: number; nonLu?: boolean; boite?: "partnerships" | "talent"; createur?: number; reponse?: string[] };

/** Une signature inventée, pour montrer l'aperçu sous un mail. */
const SIGNATURE_DEMO = '<table cellpadding="0" cellspacing="0"><tr><td style="padding-right:14px;border-right:2px solid #5a0f1b"><div style="width:44px;height:44px;border-radius:22px;background:#5a0f1b;color:#fff;text-align:center;font:600 15px/44px Arial">CD</div></td><td style="padding-left:14px;font:13px/1.5 Arial;color:#222"><b>Camille Durand</b><br>TTP Creators<br><span style="color:#777">partnerships@agence.example</span></td></tr></table>';

export function donneesDemo(role: RoleDemo, maintenant: Date): DonneesDemo {
  const instant = (jours: number, heure = 10, minute = 0) => {
    const d = new Date(maintenant);
    d.setDate(d.getDate() + jours);
    d.setHours(heure, minute, 0, 0);
    // Jamais un message « reçu » dans le futur.
    return jours === 0 && d > maintenant ? new Date(maintenant.getTime() - 20 * 60_000) : d;
  };
  const iso = (jours: number, heure = 10) => instant(jours, heure).toISOString();
  const jour = (n: number) => {
    const d = new Date(maintenant);
    d.setDate(d.getDate() + n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  const CREATEURS: [string, string, number, string, string][] = [
    ["Nina Valois", "Running", 184_000, "5,2 %", "Lyon"],
    ["Théo Marchal", "Boxe", 92_400, "6,1 %", "Lille"],
    ["Inès Coste", "Fitness", 231_000, "3,9 %", "Paris"],
    ["Hugo Lenoir", "Trail", 67_800, "7,4 %", "Annecy"],
    ["Maya Perrin", "Yoga", 118_000, "4,6 %", "Nantes"],
    ["Sacha Roux", "Escalade", 54_200, "8,0 %", "Grenoble"],
    ["Lina Faure", "Natation", 143_000, "4,1 %", "Nice"],
  ];
  const enK = (n: number) => `${Math.round(n / 1000)}K`;
  // Publications récentes (accueil « ce qui marche ») : une seule sort de l'ordinaire par compte. Les images sont les paysages dessinés pour l'app.
  const PUBLICATIONS: [string, number, string | null][] = [
    ["Sortie longue avant le lever du jour : 28 km, et le plus beau moment est à la fin.", 3.4, paysageSoir],
    ["Trois erreurs que tout le monde fait en garde.", 2.1, null],
    ["Ma routine de cinq minutes, sans matériel.", 1.6, paysage],
    ["Le col que je voulais faire depuis deux ans.", 4.2, paysage],
    ["Respirer avant d'accélérer : la séance du dimanche.", 1.2, null],
    ["Première voie en tête de la saison.", 2.7, paysageSoir],
    ["Nager en eau froide : ce que j'aurais aimé savoir.", 1.9, null],
  ];
  const publicationsDe = (i: number, abonnes: number) => PUBLICATIONS[i] && Array.from({ length: 6 }, (_, k) => ({
    id: `demo${i}-${k}`, url: "https://www.instagram.com/", at: iso(-1 - k * 3 - (i % 3)), likes: Math.round(abonnes * 0.04), comments: 40 + k, views: Math.round(abonnes * 0.3 * (k === 0 ? PUBLICATIONS[i][1] : 0.94 + k * 0.02)),
    caption: k === 0 ? PUBLICATIONS[i][0] : "Séance du jour.", ...(k === 0 && PUBLICATIONS[i][2] ? { cover: PUBLICATIONS[i][2] } : {}),
  }));
  const creators = CREATEURS.map(([name, niche, abonnes, er, ville], i) => ({
    id: uid("1", i + 1), sort_order: i, name, handle: `@${sansAccent(name)}.demo`, niche, platform: "Instagram", followers: enK(abonnes), reach: enK(abonnes * 0.42), er, ca: null,
    status: "actif", tone: "cyan", trend: 3 + (i % 4), ville, phone: null, email: `${sansAccent(name.split(" ")[0])}@example.com`, address: null, siren: null, birth: null, exclu: i % 2 === 0, commission: "20 %",
    stats: { instagram: { followers: enK(abonnes), reach: enK(abonnes * 0.42), engagement: er } }, stats_month: null, stats_history: null,
    followers_history: Array.from({ length: 8 }, (_, k) => ({ date: jour(-7 * (7 - k)), ig: Math.round(abonnes * (0.93 + k * 0.01)) })),
    photo_url: null, email_pro: null, instagram: `@${sansAccent(name)}.demo`, tiktok: null, lang: langueAppareil(), rappels_matin: true, mail_du_soir: true, created_at: iso(-300 + i),
    ig: { followers: abonnes, username: `${sansAccent(name)}.demo`, feed: publicationsDe(i, abonnes) }, tt: null, yt: null,
    mediakit: {
      slug: sansAccent(name), bio: `${name.split(" ")[0]} partage son quotidien autour de la discipline « ${niche} » : entraînements, conseils simples et coulisses.`, tags: [niche, "Lifestyle", ville],
      audience: { age: [{ label: "18-24", pct: "31" }, { label: "25-34", pct: "46" }, { label: "35-44", pct: "15" }], gender: { femmes: "58", hommes: "42" }, pays: [{ name: "France", pct: "78" }, { name: "Belgique", pct: "9" }] },
      platforms: [{ key: "instagram", handle: `@${sansAccent(name)}.demo`, followers: enK(abonnes), engagement: er }],
      rates: [{ label: "Reel", price: String(900 + i * 150) }, { label: "Story", price: String(300 + i * 40) }],
      ...(i % 3 === 0 ? { bioEn: `${name.split(" ")[0]} shares a daily routine built around training, simple advice and behind the scenes.` } : {}),
      brands: ["Maison Alba", "Orizon Nutrition", "Studio Velta"].slice(0, 1 + (i % 3)).map((b) => ({ name: b })), theme: ["bordeaux", "blanc", "sauge", "ivoire"][i % 4],
    },
  }));
  const nom = (i: number) => creators[i].name;

  const COLLABS: [string, number, string, number, number, string][] = [
    ["Maison Alba", 0, "Lancement collection course", 7, 2400, "1 Reel + 3 stories"],
    ["Orizon Nutrition", 1, "Programme de reprise", 5, 1800, "2 Reels"],
    ["Studio Velta", 2, "Carte cadeau de janvier", 3, 3200, "1 Reel + 1 carrousel"],
    ["Alpa Outdoor", 3, "Test de la veste trail", 8, 1500, "1 Reel + 2 stories"],
    ["Lueur Bien-être", 4, "Rituel du matin", 9, 2100, "1 Reel"],
    ["Brise Eyewear", 6, "Collection été", 4, 2750, "1 Reel + 4 stories"],
    ["Cime Équipement", 5, "Chaussons d'escalade", 6, 1200, "1 Reel"],
    ["Lueur Bien-être", 0, "Routine récupération", 8, 1900, "1 Reel + 2 stories"],
    ["Orizon Nutrition", 0, "Recette d'avant course", 4, 1600, "1 Reel"],
  ];
  /** Les collabs qui ont un brief, dans l'ordre de BRIEFS (la dernière donne une date à « À publier »). */
  const AVEC_BRIEF = [0, 1, 2, 3, 8];
  /** Jour de publication convenu avec la marque, par rang dans COLLABS. */
  const PUBLIE_LE: Record<number, number> = { 1: 2, 5: 6, 8: 4 };
  const euros = (n: number) => `${n.toLocaleString("fr-FR").replace(/\u202f/g, " ")} €`;
  const collabs = COLLABS.map(([brand, c, title, step, montant, deliverables], i) => ({
    id: uid("2", i + 1), brand, creator: nom(c), contact: null, title, deliverables, cachet: euros(montant), step, status: "active", brief_id: AVEC_BRIEF.includes(i) ? uid("5", AVEC_BRIEF.indexOf(i) + 1) : null, note: null, sort_order: i, created_at: iso(-30 + i * 2), updated_at: iso(-(i % 5)), publication_le: i in PUBLIE_LE ? jour(PUBLIE_LE[i]) : null,
  }));

  // Des collabs terminées, sur les cinq mois d'avant : les six barres de l'accueil racontent une histoire.
  const TERMINEES: [string, number, string, number, number][] = [["Maison Alba", 1, "Collection d'automne", 4200, 1], ["Alpa Outdoor", 0, "Carnet de sentier", 3100, 1], ["Orizon Nutrition", 5, "Rentrée active", 5400, 2], ["Brise Eyewear", 2, "Lumière d'octobre", 3600, 3], ["Studio Velta", 3, "Cours en plein air", 4800, 4], ["Lueur Bien-être", 6, "Été doux", 2600, 5]];
  const auMois = (n: number) => { const d = new Date(iso(0)); d.setDate(10); d.setMonth(d.getMonth() - n); return d.toISOString(); };
  collabs.push(...TERMINEES.map(([brand, c, title, montant, mois], i) => ({
    id: uid("2", 50 + i), brand, creator: nom(c), contact: null, title, deliverables: "1 Reel", cachet: euros(montant), step: STEP_COUNT, status: "active", brief_id: null, note: null, sort_order: 50 + i, created_at: auMois(mois), updated_at: auMois(mois), publication_le: null,
  })));

  const TACHES: [string, number, number | null, "haute" | "moyenne" | "basse", boolean?][] = [
    ["Valider la vidéo de Nina pour Maison Alba", 0, 0, "haute"],
    ["Envoyer le brief à Théo", 0, 1, "moyenne"],
    ["Confirmer la date de tournage avec Studio Velta", 0, 2, "moyenne"],
    ["Répondre à Cime Équipement", -1, 5, "haute"],
    ["Préparer le media kit de Lina", 1, 6, "moyenne"],
    ["Relancer Brise Eyewear sur les visuels", 2, 6, "moyenne"],
    ["Demander les statistiques du Reel à Hugo", 3, 3, "moyenne"],
    ["Mettre à jour le calendrier du mois", 4, null, "basse"],
    ["Envoyer la facture Lueur Bien-être", -2, 4, "moyenne", true],
  ];
  const agence = COMPTE_DEMO.agency;
  const tache = (i: number, text: string, due: number, creator: string | null, priority: string, fait = false, source = "agency"): Ligne => ({
    id: uid("3", i), text, descr: null, tag: null, due: jour(due), creator, creators: creator ? [creator] : null, priority, source, done: fait, status: fait ? "Fait" : "À faire", progress: null, done_at: fait ? iso(-1) : null, done_by: fait ? "Camille" : null,
    sort_order: i, created_at: iso(-4), assignee: i % 3 === 2 ? null : role === "agency" && (i === 4 || i === 6 || i === 7) ? ASSOCIE_DEMO : agence, assigned_by: agence, assigned_at: iso(-3), subtasks: null, attachments: null, visible_createur: true, collab_id: null,
  });
  const todos: Ligne[] = role === "agency"
    ? TACHES.map(([text, due, c, p, fait], i) => tache(i + 1, text, due, c == null ? null : nom(c), p, fait))
    : [
        tache(1, "Filmer la séance de fractionné pour Maison Alba", 0, nom(0), "haute"),
        tache(2, "Envoyer deux idées de miniature", 1, nom(0), "moyenne"),
        tache(3, "Partager les statistiques du dernier Reel", 2, nom(0), "moyenne"),
        tache(4, "Choisir les tenues du tournage", 3, nom(0), "basse", false, "creator"),
        tache(5, "Relire le brief Orizon Nutrition", -1, nom(0), "moyenne", true),
      ];

  const RDV: [string, number, string, EventKind, number | null, string][] = [
    ["Point avec Maison Alba", 0, "11:00", "call", 0, "Retour sur le premier montage."],
    ["Tournage Orizon Nutrition", 0, "14:30", "shoot", 1, "Studio du centre, prévoir deux tenues."],
    ["Appel de cadrage Studio Velta", 1, "10:00", "call", 2, "Choisir le format et la date."],
    ["Publication du Reel Maison Alba", 2, "18:00", "deadline", 0, "Validée par la marque."],
    ["Point d'équipe", 3, "09:30", "call", null, "Priorités de la semaine."],
    ["Shooting Brise Eyewear", 5, "13:00", "shoot", 6, "Extérieur, lumière de fin de journée."],
    ["Point mensuel", 6, "16:00", "call", 0, "Statistiques et projets à venir."],
  ];
  const events = RDV.map(([title, j, time, type, c, description], i) => ({ id: uid("4", i + 1), day: null, date: jour(j), time, title, type, who: c == null ? null : nom(c), source: "agency", sort_order: i, created_at: iso(-2), description, google_event_id: null, collab_id: null, idea_id: null, interne: false }));

  const BRIEFS: [number, string, string, string, number, boolean][] = [
    [0, "cours", "Faire découvrir la collection course", "Montrer la tenue en conditions réelles, lumière naturelle, ton spontané.\nCiter la marque dans les trois premières secondes.\nPas de concurrent visible à l'image.", 3, true],
    [1, "cours", "Présenter le programme de reprise", "Une séance complète, puis la recette d'après entraînement.\nRappeler que le programme dure quatre semaines.", 6, false],
    [2, "attente", "Offrir une séance pour janvier", "Filmer l'arrivée au studio et l'ambiance du cours.\nTerminer sur la carte cadeau.", 10, false],
    [3, "termine", "Tester la veste sous la pluie", "Sortie longue en montagne, sans musique, avec le bruit du vent.", -4, true],
    [8, "valider", "Donner envie de cuisiner avant une course", "Filmer la recette du début à la fin, en vue de dessus.\nMontrer le produit une seule fois, sans le nommer dans le titre.", 4, false],
  ];
  const briefs = BRIEFS.map(([c, status, objectif, consignes, due, validated], i) => ({ id: uid("5", i + 1), brand: collabs[c].brand, creator: collabs[c].creator, who: collabs[c].creator, deliverables: collabs[c].deliverables, due: jour(due), status, tone: "cyan", consignes, budget: null, objectif, validated, note: null, sort_order: i, created_at: iso(-8 + i), collab_id: collabs[c].id, pdf: null, resume: i ? null : {
    faire: ["Filmer dehors, pendant une vraie sortie", "Citer la marque dans les trois premières secondes", "Montrer la tenue de près au moins une fois"], eviter: ["Un autre équipementier à l'image, même flou", "Une musique qui n'est pas libre de droits"],
    livrables: ["1 Reel de 30 à 45 secondes", "3 stories avec le lien, le même jour"], mentions: ["Collaboration commerciale", "@maisonalba.demo"], par: "agence",
  }, concept_validated_at: null }));

  const CONTACTS: [string, string, string][] = [["Maison Alba", "Claire Aubert", "Responsable influence"], ["Orizon Nutrition", "Paul Vidal", "Chef de projet"], ["Studio Velta", "Sarah Klein", "Communication"], ["Alpa Outdoor", "Romain Ruiz", "Partenariats"], ["Brise Eyewear", "Julie Moreau", "Marketing"], ["Lueur Bien-être", "Anna Tessier", "Responsable de marque"], ["Cime Équipement", "Louis Garnier", "Partenariats"]];
  const contacts = CONTACTS.map(([brand, person, r], i) => ({ id: uid("6", i + 1), brand, person, first_name: person.split(" ")[0], last_name: person.split(" ")[1], role: r, tag: "Marque", email: `${sansAccent(person)}@${sansAccent(brand)}.example`, phone: null, tone: "cyan", creator: null, instagram: null, city: null, linkedin: null, sort_order: i, created_at: iso(-60), touches: null, ig: null, sequence: null, email_check: null, origine: null, origine_detail: null, last_contacted: iso(-i - 1) }));

  const FACTURES: [string, number, string, number][] = [["TTP-042", 5, "attente", -6], ["TTP-041", 7, "attente", 9], ["TTP-040", 4, "payee", -20], ["TTP-039", 3, "payee", -34], ["TTP-038", 0, "payee", -52]];
  const invoices = FACTURES.map(([ref, c, status, j], i) => ({ id: uid("7", i + 1), ref, party: collabs[c].brand, amount: collabs[c].cachet, date: jour(j), status, creator: collabs[c].creator, sort_order: i, created_at: iso(Math.min(j, -3)), paid_at: status === "payee" ? jour(j + 15) : null, collab_id: collabs[c].id }));

  // Les factures plus anciennes de Nina : chacun de ses versements a la sienne.
  const VERSEES: [string, number][] = [["Alpa Outdoor", 1600], ["Orizon Nutrition", 2000], ["Studio Velta", 1200], ["Cime Équipement", 1800]];
  const anciennes = VERSEES.map(([party, n], i) => ({ id: uid("7", 20 + i), ref: `TTP-0${30 - i}`, party, amount: euros(n), date: jour(-85 - i * 30), status: "payee", creator: nom(0), sort_order: 20 + i, created_at: iso(-100 - i * 30), paid_at: jour(-70 - i * 30), collab_id: null }));

  const ideas = ["Trois erreurs avant une course", "Une journée d'entraînement sans filtre", "Mon sac pour un départ à 6 h"].map((text, i) => ({ id: uid("8", i + 1), text, creator: nom(0), status: ["À explorer", "Validée", "À explorer"][i], source: i === 1 ? "creator" : "agency", sort_order: i, subtasks: null, created_at: iso(-5 + i) }));
  const gifting = [["Maison Alba", "Paire de chaussures", "recu"], ["Brise Eyewear", "Lunettes de soleil", "attente"]].map(([brand, product, status], i) => ({ id: uid("9", i + 1), creator: nom(0), brand, product, value: null, contact_name: null, contact_email: null, received_on: jour(-6 - i), content_expected: "1 story", deliverables: "1 story", status, mentions: "À publier avec la mention « Produit offert ».", note: null, source: "agency", sort_order: i }));

  const FILS: Fil[] = [
    { de: "Claire Aubert", adresse: "claireaubert@maisonalba.example", objet: "Maison Alba x Nina : validation du Reel", extrait: "La vidéo est parfaite pour nous, nous validons la publication.", texte: ["Bonjour,", "La vidéo est parfaite pour nous, nous validons la publication. Pouvez-vous nous confirmer l'heure ?", "Belle journée,", "Claire Aubert, Maison Alba"], jours: 0, heure: 9, nonLu: true, createur: 0, reponse: ["Bonjour Claire,", "Voici le montage de Nina pour la collection course.", "Dites-nous si tout vous convient."] },
    { de: "Paul Vidal", adresse: "paulvidal@orizonnutrition.example", objet: "Tournage de cet après-midi", extrait: "Tout est prêt de notre côté, le studio vous attend à 14 h 30.", texte: ["Bonjour,", "Tout est prêt de notre côté, le studio vous attend à 14 h 30. Prévoyez deux tenues.", "À tout à l'heure,", "Paul"], jours: 0, heure: 8, nonLu: true, createur: 1 },
    { de: "Sarah Klein", adresse: "sarahklein@studiovelta.example", objet: "Studio Velta : dates de tournage", extrait: "Nous vous proposons deux dates, dites-nous ce qui vous arrange.", texte: ["Bonjour,", "Nous vous proposons deux dates en milieu de mois, dites-nous ce qui vous arrange.", "Merci,", "Sarah"], jours: -1, heure: 17, createur: 2 },
    { de: "Julie Moreau", adresse: "juliemoreau@briseeyewear.example", objet: "Brise Eyewear : visuels de la collection", extrait: "Les visuels arrivent en fin de semaine.", texte: ["Bonjour,", "Les visuels arrivent en fin de semaine, avec les couleurs définitives.", "Julie"], jours: -1, heure: 11, createur: 6 },
    { de: "Romain Ruiz", adresse: "romainruiz@alpaoutdoor.example", objet: "Alpa Outdoor : merci pour les statistiques", extrait: "Très belle performance, nous aimerions poursuivre au printemps.", texte: ["Bonjour,", "Très belle performance, nous aimerions poursuivre au printemps avec Hugo.", "Romain"], jours: -2, heure: 15, createur: 3 },
    { de: "Anna Tessier", adresse: "annatessier@lueurbienetre.example", objet: "Lueur Bien-être : nouvelle proposition", extrait: "Nous préparons une routine récupération et pensons à Nina.", texte: ["Bonjour,", "Nous préparons une routine récupération et pensons à Nina. Est-elle disponible le mois prochain ?", "Anna"], jours: -3, heure: 10, createur: 0 },
  ];
  const lus = new Set<string>();
  const idFil = (i: number) => `demo${i + 1}`;
  const fils = () => FILS.map((f, i) => ({ threadId: idFil(i), subject: f.objet, name: f.de, email: f.adresse, snippet: f.extrait, ts: instant(f.jours, f.heure).getTime(), count: f.reponse ? 2 : 1, direction: "in", unread: !!f.nonLu && !lus.has(idFil(i)), box: f.boite ?? "partnerships", to: ["agence@example.com"] }));
  const enHtml = (l: string[]) => l.map((x) => `<p>${x}</p>`).join("");
  const messages = (i: number) => {
    const f = FILS[i];
    const recu = { id: `${idFil(i)}-m2`, from: `${f.de} <${f.adresse}>`, to: "TTP Creators <partnerships@ttpcreators.pro>", cc: i ? "" : "Paul Vidal <paulvidal@orizonnutrition.example>", subject: f.objet, date: iso(f.jours, f.heure), html: enHtml(f.texte), text: f.texte.join("\n\n"), direction: "in", ts: instant(f.jours, f.heure).getTime(), attachments: [] };
    if (!f.reponse) return [recu];
    return [{ ...recu, id: `${idFil(i)}-m1`, from: "TTP Creators <partnerships@ttpcreators.pro>", to: `${f.de} <${f.adresse}>`, bcc: i ? "" : "Nina Valois <nina@example.com>", date: iso(f.jours - 1, 16), html: enHtml(f.reponse), text: f.reponse.join("\n\n"), direction: "out", ts: instant(f.jours - 1, 16).getTime() }, recu];
  };

  // Mesures d'engagement : trois mois par créateur, de plus en plus hautes.
  const frJour = (n: number) => jour(n).split("-").reverse().join("/");
  const mesures = CREATEURS.flatMap(([name, , abonnes, er], c) =>
    [-2, -33, -63].map((j, k) => {
      const taux = Number(er.replace(/[^\d,]/g, "").replace(",", ".")) - k * 0.4;
      const vues = Math.round(abonnes * 0.42 * (1 - k * 0.08));
      return { id: `m${c}-${k}`, date: frJour(j), creator: name, creatorId: creators[c].id, platform: "instagram", platformLabel: "Instagram", er: `${taux.toFixed(1).replace(".", ",")} %`, verdict: taux >= 6 ? "Excellent" : "Bon", detail: "30 derniers jours", vals: { views: String(vues), likes: String(Math.round((vues * taux) / 100)) }, followers: String(Math.round(abonnes * (1 - k * 0.02))) };
    }),
  );
  const agency_activity: Ligne[] = ([["Camille", "add", "todos", "Relancer Brise Eyewear sur les visuels", 0], ["Alex", "step", "collabs", "Maison Alba", 0, "Publié"], ["Alex", "done", "todos", "Envoyer la facture Lueur Bien-être", -1], ["Camille", "add", "contacts", "Louis Garnier (Cime Équipement)", -2], ["Alex", "add", "briefs", "Studio Velta", -3]] as [string, string, string, string, number, string?][])
    .map(([actor_name, verb, entity, label, j, detail], i) => ({ id: uid("d", i + 1), actor_id: actor_name === "Camille" ? COMPTE_DEMO.agency : uid("a", 99), actor_name, verb, entity, label, detail: detail ?? null, creator: null, pushed_at: null, created_at: iso(j, 9 + i) }));
  const creator_roadmap: Ligne[] = [{
    creator: nom(0), self_cadence: {}, updated_at: iso(-12),
    roadmap: { piliers: ["Séances de course", "Conseils simples", "Coulisses"], positionnement: "La course à pied accessible, sans se prendre au sérieux.", tonalite: "Spontanée et directe", plateformes: ["instagram", "tiktok"], objectifs90: "Passer 200 000 abonnés et signer deux marques de course.", cadenceReco: { reels: 3, stories: 10 } },
  }];

  // Journal d'accompagnement : un point prévu pour l'un, un long silence pour un autre.
  const echange = (c: number, j: number, prochain: string) => [nom(c).toLowerCase(), [{ id: uid("c", 90 + c), date: jour(j), type: "appel", resume: "Point sur les collabs du mois.", decisions: "", actions: "", prochainPoint: prochain }]];
  const journal = Object.fromEntries([echange(0, -6, jour(8)), echange(3, -41, ""), echange(6, -12, jour(3))]);
  // Alfred et ce qu'il a préparé : la page Agents et le bloc « Équipe » de l'accueil.
  const agents: Ligne[] = [{ id: uid("9", 1), slug: "talent-manager", nom: "Alfred", role: "Prépare les mails, les relances et les briefs.", actif: true, sort_order: 0, routines: [], vu_le: maintenant.toISOString(), passage: "point du matin", passage_le: iso(0, 9), reglages: {}, created_at: iso(-60) }];
  const mcp_grants: Ligne[] = [{ id: uid("9", 2), user_id: COMPTE_DEMO.agency, client_name: "Claude (Alfred)", agent: true, revoked_at: null }];
  const actions: Ligne[] = ([
    ["brouillon_mail", "Cime Équipement", "Répondre à leur contre-proposition", "Bonjour Louis, merci pour votre retour. Nous pouvons partir sur une vidéo et deux stories."],
    ["brouillon_mail", "Brise Eyewear", "Relance : visuels attendus depuis 5 jours", "Bonjour, avez-vous pu avancer sur les visuels ? Le tournage est prévu cette semaine."],
    ["tache", "Studio Velta", "Date de tournage à confirmer", "Proposer mardi ou jeudi matin."],
  ] as const).map(([type, cible, contexte, contenu], i) => ({ id: uid("8", i + 1), type, cible, contexte, contenu, lien_spark: null, statut: "a_valider", cree_le: iso(0, 8), traite_le: null, agent_id: agents[0].id, outil: null, cree_par: null, grant_id: null, reporte_jusqu: null }));

  const suite = role === "agency" ? donneesAgence({ uid, iso, jour, creators }) : { tables: {}, reglages: {} };
  const module_rows: Ligne[] = [
    { id: uid("b", 1), module: "__app_state__", a: JSON.stringify({ objectifs: null, engagementHistory: mesures, creatorJournal: journal, rdvMarc: { actif: true, delaiHeures: 20, horizonJours: 14, plages: [1, 2, 3, 4, 5].map((jour) => ({ jour, debut: "10:00", fin: "18:00" })) }, mailSettings: { signatureHtml: SIGNATURE_DEMO, signatureOn: true, delaySec: 10 }, ...suite.reglages }), created_at: iso(-300) },
    { id: uid("b", 2), module: "__finance_state__", a: JSON.stringify({}), created_at: iso(-300) },
  ];
  const profil = { user_id: COMPTE_DEMO[role], role, creator_name: role === "creator" ? nom(0) : null, agency_role: role === "agency" ? "founder" : null, display_name: role === "creator" ? nom(0) : "Camille", created_at: iso(-300) };
  const aMoi = (l: Ligne) => l.creator === nom(0) || l.who === nom(0);
  const NEGOS: [string, string, string, string, number, string][] = [
    ["Cime Équipement", "Louis Garnier", "2 400 €", "Négociation", 5, "1 vidéo + 2 stories"],
    ["Alpa Outdoor", "Romain Ruiz", "3 200 €", "Contact", 3, "Série de printemps, 3 Reels"],
    ["Lueur Bien-être", "Anna Tessier", "1 800 €", "Contact", 0, "1 Reel routine récupération"],
    ["Studio Velta", "Sarah Klein", "1 500 €", "Prospection", 4, "Séance découverte"],
  ];
  const memoire_createurs = ([
    [0, "envie", "Nina veut lancer une série sur la reprise du sport après une grossesse : trois épisodes tournés dehors, tôt le matin, avec une marque de vêtements techniques. Elle préfère un partenaire qui la laisse écrire ses textes et choisir sa musique. Elle a déjà refusé deux propositions parce que le script était imposé mot pour mot. Idéalement, un premier épisode en mars, puis un par mois. Elle est prête à baisser un peu son tarif si la marque s'engage sur les trois.", -6],
    [0, "disponibilite", "Absente du 8 au 15 février.", -12],
  ] as const).map(([c, categorie, info, j], i) => ({ id: uid("e", 80 + i), creatrice: nom(c), categorie, info, date: null, source: "Camille", cree_le: iso(j) }));
  const prospects = NEGOS.map(([brand, contact, value, stage, c, deliverables], i) => ({ id: uid("a", i + 1), brand, contact, value, stage, tone: "cyan", sort_order: i, created_at: iso(-9 + i), creator: nom(c), deliverables, proposal: null, contact_id: null, collab_id: null }));
  const documents = [["Contrat de représentation", "contract", "240 Ko", 0], ["Media kit 2026", "mediakit", "3,1 Mo", 0], ["Charte Maison Alba", "autre", "1,8 Mo", 0], ["Contrat Orizon Nutrition", "contract", "310 Ko", 1]].map(([name, type, size, c], i) => ({ id: uid("d", i + 1), creator: nom(Number(c)), name, type, size, path: `demo/${i + 1}.pdf`, sort_order: i, created_at: iso(-30 + i * 6) }));
  // « Donner des nouvelles » (src/lib/nouvelles.ts) : ce que les créateurs ont dit, et une réponse.
  const NOUVELLES: [number, string, string, number, number][] = [
    [0, "createur", "Maison Alba · Contenu tourné. Je monte ce soir, tu l'as demain matin.", 0, 8],
    [1, "createur", "Orizon Nutrition · A une question. Je peux garder ma musique ou il faut une piste libre de droits ?", -1, 18],
    [2, "agence", "Parfait, merci Inès !", -2, 11],
    [2, "createur", "Ça avance", -2, 10],
  ];
  const nouvelles = NOUVELLES.map(([c, sender, body, j, h], i) => ({ id: uid("e", i + 1), thread_key: `nouvelles:${nom(c).toLowerCase()}`, sender, body, creator: nom(c), created_at: iso(j, h) }));
  // DM Instagram : des conversations inventées, avec des marques et des créateurs du jeu de démonstration.
  const DMS: [string, string, string | null, number, number, number, [boolean, string][]][] = [
    ["Maison Alba", "maisonalba.demo", null, 48200, 0, 9, [[false, "Bonjour ! On prépare une collection de printemps et on pense à Nina."], [true, "Bonjour, avec plaisir. Vous avez déjà des dates ?"], [false, "Mi-mars. Je peux vous envoyer le brief aujourd'hui ?"]]],
    ["Inès Garance", "ines.garance.demo", null, 12900, 0, 8, [[true, "Salut Inès, tu as reçu le colis de Studio Velta ?"], [false, "Oui, ce matin ! Je filme le déballage ce soir."]]],
    ["Lueur Bien-être", "lueur.demo", "contact@example.com", 23100, -1, 18, [[false, "Voici mon adresse : contact@example.com"], [true, "Merci, je vous écris tout de suite."]]],
    ["Trail des Cimes", "traildescimes.demo", null, 8700, -2, 14, [[false, "Hugo serait partant pour courir avec nous en juin ?"], [true, "Je lui en parle et je reviens vers vous demain."]]],
    ["Brise Eyewear", "brise.demo", null, 31400, -4, 11, [[true, "Les visuels sont superbes, merci !"], [false, "Avec plaisir. On vous envoie la paire définitive lundi."]]],
    ["Paul Vidal", "paulvidal.demo", null, 1900, -9, 16, [[false, "Tout est prêt de notre côté."], [true, "Parfait, à demain."]]],
  ];
  const ig_threads = DMS.map(([name, username, email, followers, j, h, l], i) => ({ id: `dm${i + 1}`, name, username, picture: null, followers, updated_at: iso(j, h), last_text: l[l.length - 1][1], last_from_me: l[l.length - 1][0], emails: email ? [email] : [], contact_id: null, hidden: false }));
  const ig_messages = DMS.flatMap(([, , , , j, h, l], i) => l.map(([me, text], k) => ({ id: `dm${i + 1}-${k}`, thread_id: `dm${i + 1}`, at: new Date(Date.parse(iso(j, h)) - (l.length - 1 - k) * 420_000).toISOString(), me, text, media: null })));
  const ig_sync_state = [{ key: "inbox", data: { ok: true, threads: DMS.length, left: 0, me: "agence.demo" }, at: iso(0, 9) }];
  const creator_mail_settings = [{ creator: nom(0), alias: "nina@example.com", aliases: null, label_id: null, label_name: null, enabled: true }];
  // Les mails partis de l'agence depuis un mois : seul leur nombre sert, dans un widget.
  const email_activity = Array.from({ length: 128 }, (_, i) => ({ id: uid("e", i + 1), direction: "out", source: "manual", contact_email: null, thread_id: null, subject: null, created_at: iso(-(i % 30)) }));
  // La page « Envois » : ce qui est parti par lien, et qui l'a bien reçu.
  const ENVOIS: [Ligne["type"], string | null, number, string, string, string, number, number | null, string | null][] = [
    ["facture", "TTP-042", 5, invoices[0].id, "marque", "Sarah Klein", -5, null, null],
    ["facture", "TTP-041", 7, invoices[1].id, "marque", "Paul Roche", -1, 0, "Paul Roche"],
    ["contrat", "TTP-2026-103", 1, "demo-contrat-2", "marque", "Julie Martin", -2, -1, "Julie Martin"],
    ["brief", null, 0, briefs[0].id, "createur", "Nina", -4, -4, "Nina Valois"],
    ["brief", null, 2, briefs[2].id, "createur", "Inès", -4, null, null],
    ["bilan", null, 3, "demo-bilan", "marque", "Romain Ruiz", -1, null, null],
    ["facture", "TTP-040", 4, invoices[2].id, "marque", "Anna Tessier", -30, null, null],
  ];
  const envois = ENVOIS.map(([type, ref, c, objet_id, vers, nom_attendu, j, recu, recu_par], i) => ({
    id: uid("e", 300 + i), jeton: String(i + 1).repeat(24), type, titre: ref ?? String(type), ref, marque: collabs[c].brand, createur: collabs[c].creator, objet_id, vers, nom_attendu, langue: "fr", chemin: `doc/${uid("e", 300 + i)}.pdf`,
    destinataire: `${sansAccent(nom_attendu).toLowerCase().replace(/[^a-z]/g, "")}@example.com`, envoye_le: iso(j, 9), recu_le: recu === null ? null : iso(recu, 8), recu_par, relance_le: null, ferme_le: null, expire_le: iso(j + 60), created_at: iso(j, 9),
  }));
  // Les media kits envoyés par mail, et qui les a ouverts (page Envois, fiche d'un contact).
  const suivi_resume = contacts.slice(0, 7).flatMap((c, i) => [["mediakit/nina-valois", i % 3 === 0 ? 0 : i], ["mediakit/agence", i === 2 ? 1 : 0]].map(([page, n]) => ({
    email: c.email, page, premier_envoi: iso(-20 - i, 9), dernier_envoi: iso(-20 - i, 9), envois: 1, ouvertures: n, premiere: n ? iso(-12 - i, 10) : null, derniere: n ? iso(-i, 11) : null,
  })));
  const tous: Tables = { ...suite.tables, envois, suivi_resume, memoire_createurs, email_activity, creator_mail_settings, agents, mcp_grants, actions, ig_threads, ig_messages, ig_sync_state, messages: nouvelles, profiles: [profil], creators, collabs, todos, events, briefs, contacts, invoices, ideas, gifting, module_rows, prospects, documents, agency_activity, creator_roadmap };
  // Côté créateur, les règles de la base ne laissent voir que ses lignes : même chose ici.
  const tables: Tables = role === "agency" ? tous : {
    ...tous, envois: [], suivi_resume: [], creators: creators.slice(0, 1), collabs: collabs.filter(aMoi), events: events.filter(aMoi), briefs: briefs.filter(aMoi), messages: nouvelles.filter(aMoi), invoices: invoices.filter(aMoi), documents: documents.filter(aMoi), memoire_createurs: [], agents: [], actions: [], ig_threads: [], ig_messages: [], ig_sync_state: [], prospects: [], contacts: [], module_rows: [], agency_activity: [], email_activity: [],
    public_mediakit: [{ name: nom(0), mediakit: creators[0].mediakit, sort_order: 0 }],
    // Sa cloche : ce que l'agence vient de faire pour elle.
    activity_events: [["todo", todos[1].id, "Envoyer deux idées de miniature", "new", 0, 9], ["todo", todos[0].id, "Filmer la séance de fractionné pour Maison Alba", "progress", 0, 8], ["brief", briefs.find(aMoi)?.id, "Maison Alba", "text", -1, 17]].map(([object_type, object_id, object_title, what, j, h], i) => ({
      id: uid("e", 50 + i), target: "creator", creator: nom(0), object_type, object_id, object_title, what, actor: "Camille", excerpt: null, count: 1, read_at: null, updated_at: iso(j as number, h as number),
    })),
    // Le statut rangé par l'agence : sans cette ligne, « À valider » redevenait « Nouvelle demande ».
    creator_mail_threads: [{ creator: nom(0), thread_id: idFil(0), status: "a_valider", brand: "Maison Alba", decided_by: "agency", decided_at: iso(0), updated_at: iso(0) }],
  };

  /** Fonctions du serveur : les mails ; pour le reste, un simple « d'accord ». */
  const fonction = (f: string, c: Ligne): unknown => {
    if (f === "gmail-history") {
      if (c.peek) return { ok: true, boxes: { partnerships: { historyId: "1", unread: fils().filter((x) => x.unread).length }, talent: { historyId: "1", unread: 0 } } };
      if (c.folder === "drafts") return { ok: true, folder: "drafts", threads: [] };
      if (c.contact) return { ok: true, messages: FILS.flatMap((x, i) => (x.adresse === c.contact ? messages(i).map((m) => ({ ...m, threadId: idFil(i), snippet: x.extrait })) : [])) };
      const q = String(c.q ?? "").toLowerCase();
      const recherche = q && q !== "is:unread";
      return { ok: true, folder: c.folder, q: c.q, threads: c.folder === "sent" ? fils().filter((_, i) => FILS[i].reponse).map((x, i) => ({ ...x, direction: "out", unread: false, ts: x.ts - 86400_000, to: [x.email, ...(i ? [] : ["paulvidal@orizonnutrition.example"])] })) : fils().filter((x) => (q === "is:unread" ? x.unread : !recherche || `${x.subject} ${x.name} ${x.snippet}`.toLowerCase().includes(q))), nextPageTokens: {} };
    }
    if (f === "gmail-thread") {
      const i = FILS.findIndex((_, k) => idFil(k) === c.threadId);
      if (c.action === "read") lus.add(String(c.threadId));
      if (c.action === "unread") lus.delete(String(c.threadId));
      return c.action ? { ok: true, action: c.action } : { ok: true, messages: i < 0 ? [] : messages(i) };
    }
    // Les adresses d'envoi : la boîte, puis celle d'un créateur (menu « De »).
    if (f === "gmail-send" && c.action === "sendas") return { ok: true, list: [{ email: "partnerships@example.com", name: "TTP Creators", primary: true }, { email: "nina@example.com", name: nom(0) }] };
    if (f === "creator-mail") return mailsCreateur(c);
    if (f === "debrief-history") return { debriefs: role === "creator" ? [bilanDemo(nom(0))] : [] };
    if (f === "creator-history") return { entries: mesures.filter(aMoi) };
    if (f === "creator-report") {
      const releves = creators[0].followers_history.map((h) => ({ d: h.date, f: h.ig }));
      const mes = <T extends Ligne>(l: T[]) => l.filter(aMoi);
      return {
        money: true, creator: { name: nom(0), commission: "20 %", ig: { history: releves, insights: { at: iso(-1), reach: 412_000, views: 986_000, interactions: 38_400 } }, tt: null, yt: null },
        invoices: [...mes(invoices), ...anciennes], details: {}, payouts: [1920, 1280, 1600, 960, 1440].map((amount, i) => ({ id: `v${i + 1}`, date: jour(-30 * (i + 1)), amount })).reverse(), collabs: mes(collabs), steps: [], gifting, engagement: [{ date: jour(-33), platform: "instagram", platformLabel: "Instagram", er: "4,9 %" }, { date: jour(-2), platform: "instagram", platformLabel: "Instagram", er: "5,2 %" }],
      };
    }
    return { ok: true };
  };
  const mailsCreateur = (c: Ligne): unknown => {
    const aNina = FILS.map((x, i) => ({ x, i })).filter(({ x }) => x.createur === 0);
    const tete = ({ x, i }: { x: Fil; i: number }) => ({ id: idFil(i), subject: x.objet, brand: CONTACTS.find(([, p]) => p === x.de)?.[0] ?? x.de, excerpt: x.extrait, ts: instant(x.jours, x.heure).getTime(), count: x.reponse ? 2 : 1, status: i ? "nouvelle" : "a_valider", notes: 0, brandEmail: x.adresse, sent: !!x.reponse, decidedBy: null, decidedAt: null });
    if (c.action === "thread") {
      const t = aNina.find(({ i }) => idFil(i) === c.threadId);
      return t ? { thread: { ...tete(t), notes: [], messages: messages(t.i).map((m) => ({ id: m.id, from: m.direction === "out" ? "TTP Creators" : t.x.de, fromEmail: m.direction === "out" ? "" : t.x.adresse, fromAgency: m.direction === "out", to: m.to, cc: "", ts: m.ts, html: m.html, text: m.text, attachments: [] })) } } : { error: "introuvable" };
    }
    if (c.action === "note") return { note: { id: crypto.randomUUID(), body: String(c.body ?? ""), created_at: new Date().toISOString(), agency_read_at: null, by_role: "creator", author_name: nom(0) } };
    if (c.action === "decision") return { status: c.decision === "annuler" ? "nouvelle" : c.decision, decidedBy: "creator", decidedAt: new Date().toISOString(), logged: true };
    if (c.action === "reply") return { to: "la marque" };
    return { configured: true, alias: "nina@example.com", aliases: [], threads: aNina.map(tete) };
  };
  return { tables, fonction };
}

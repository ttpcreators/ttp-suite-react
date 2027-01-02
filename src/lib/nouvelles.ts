import { frDate, toISODate } from "./dates";

/*
 * « Donner des nouvelles » : le créateur dit où il en est en deux touches, l'agence lui répond.
 * Logique pure, testée. Rangé dans la table `messages` (fil `nouvelles:<nom>`), qu'Alfred lit déjà
 * dans le dossier du créateur : le texte enregistré se lit donc sans l'app
 * (« Maison Alba · Contenu tourné. Je monte demain »).
 */
export type EtatNouvelle = "avance" | "tourne" | "publie" | "retard" | "question" | "bloque" | "absent";

/** Dans l'ordre d'une collab ; `attend` : le créateur attend une réponse de l'agence. */
export const ETATS_NOUVELLE: { id: EtatNouvelle; choix: string; phrase: string; attend?: boolean }[] = [
  { id: "avance", choix: "Ça avance", phrase: "Ça avance" },
  { id: "tourne", choix: "C'est tourné", phrase: "Contenu tourné" },
  { id: "publie", choix: "C'est publié", phrase: "Contenu publié" },
  { id: "retard", choix: "J'aurai du retard", phrase: "Aura du retard", attend: true },
  { id: "question", choix: "J'ai une question", phrase: "A une question", attend: true },
  { id: "bloque", choix: "Je suis bloqué", phrase: "Est bloqué", attend: true },
  { id: "absent", choix: "Je serai absent", phrase: "Sera absent" },
];

export type Nouvelle = { id: string; sender: string; body: string; creator: string | null; created_at: string };

export const filNouvelles = (creator: string) => `nouvelles:${creator.trim().toLowerCase()}`;

const net = (s: string) => s.replace(/\s+/g, " ").trim();

export function ecrireNouvelle(o: { sujet?: string | null; etat: EtatNouvelle | null; texte?: string }): string {
  const etat = ETATS_NOUVELLE.find((e) => e.id === o.etat)?.phrase ?? "";
  const tete = [net(o.sujet ?? ""), etat].filter(Boolean).join(" · ");
  const texte = (o.texte ?? "").trim();
  return [tete, texte].filter(Boolean).join(". ").slice(0, 2000);
}

/** Ses dates d'absence : la fin est facultative, et jamais avant le début. */
export const absenceValide = (du: string, au: string) => /^\d{4}-\d{2}-\d{2}$/.test(du) && (!au || au >= du);

/** La note d'une absence au planning : ses deux dates d'abord, pour que le calendrier la montre chaque jour, puis son mot. */
export const descriptionAbsence = (du: string, fin: string | null, mot: string) =>
  [fin ? `Du ${frDate(du)} au ${frDate(fin)}` : "", mot.trim()].filter(Boolean).join("\n");

/** Le dernier jour d'une absence, relu dans sa note ; vide pour tout autre rendez-vous. */
export const finAbsence = (note?: string | null) => toISODate(/^Du \d\d\/\d\d\/\d{4} au (\d\d\/\d\d\/\d{4})/.exec(note ?? "")?.[1]);

/** Retrouve la collab, l'état et le mot du créateur dans le texte enregistré. */
export function lireNouvelle(body: string): { sujet: string | null; etat: EtatNouvelle | null; texte: string } {
  for (const e of ETATS_NOUVELLE) {
    const i = body.indexOf(e.phrase);
    if (i < 0 || (i > 0 && !body.slice(0, i).endsWith(" · "))) continue;
    const suite = body.slice(i + e.phrase.length);
    if (suite && !suite.startsWith(". ")) continue;
    return { sujet: i > 0 ? body.slice(0, i - 3) : null, etat: e.id, texte: suite.slice(2) };
  }
  return { sujet: null, etat: null, texte: body };
}

export type FilNouvelles = { creator: string; derniere: Nouvelle; attend: boolean };

/**
 * Un fil par créateur, le dernier message de chacun. D'abord ceux qui attendent une réponse (le plus
 * ancien en tête), puis les autres nouvelles, la plus récente en tête. Un fil où l'agence a eu le
 * dernier mot n'est plus montré.
 */
export function rangerNouvelles(messages: readonly Nouvelle[]): FilNouvelles[] {
  const par = new Map<string, Nouvelle>();
  for (const m of messages) {
    if (!m.creator) continue;
    const deja = par.get(m.creator);
    if (!deja || deja.created_at < m.created_at) par.set(m.creator, m);
  }
  const fils = [...par.values()]
    .filter((m) => m.sender === "createur")
    .map((m) => {
      const { etat } = lireNouvelle(m.body);
      return { creator: m.creator!, derniere: m, attend: etat === null || !!ETATS_NOUVELLE.find((e) => e.id === etat)?.attend };
    });
  return fils.sort((a, b) =>
    a.attend !== b.attend ? (a.attend ? -1 : 1) : a.attend ? a.derniere.created_at.localeCompare(b.derniere.created_at) : b.derniere.created_at.localeCompare(a.derniere.created_at));
}

// ============================================================================
// _shared/tauxReponse.ts : ce qui fait répondre les marques (demande de Marc, 1er décembre 2026).
// Chaque premier mail de prospection porte son angle (creer_brouillon_mail, `angle`) ; on mesure
// lesquels sont vraiment partis (un mail envoyé à cette adresse dans les 3 jours) et lesquels ont
// eu une réponse (un mail reçu de cette adresse dans les 21 jours). Au bout de quelques semaines,
// la prospection sait quel angle marche. Calcul PUR, testé par tauxReponse.test.ts.
// ============================================================================

export const ANGLES = ["idee_video", "chiffre", "concurrent", "temps_fort", "resultat_passe", "recommandation", "autre"] as const;
export const NOM_ANGLE: Record<string, string> = {
  idee_video: "une idée de vidéo concrète", chiffre: "un chiffre fort du créateur", concurrent: "un concurrent qui travaille déjà avec des créateurs",
  temps_fort: "un temps fort (lancement, saison)", resultat_passe: "un résultat d'une collab passée", recommandation: "une recommandation ou un contact commun", autre: "autre",
};

export type Brouillon = { at: string; a: string[]; angle: string; objet?: string };
export type Echange = { contact_email: string; direction: string; created_at: string };
export type ParAngle = { angle: string; partis: number; reponses: number };

const J = 86400000;

export function tauxParAngle(brouillons: Brouillon[], echanges: Echange[]): ParAngle[] {
  const parAdresse = new Map<string, Echange[]>();
  for (const e of echanges) {
    const k = String(e.contact_email ?? "").toLowerCase();
    if (!parAdresse.has(k)) parAdresse.set(k, []);
    parAdresse.get(k)!.push(e);
  }
  const stats = new Map<string, ParAngle>();
  const vus = new Set<string>();
  for (const b of [...brouillons].sort((x, y) => x.at.localeCompare(y.at))) {
    const t0 = Date.parse(b.at);
    for (const adr of b.a.map((x) => x.toLowerCase())) {
      // Un seul premier mail par adresse : les brouillons refaits ne comptent pas deux fois.
      if (vus.has(adr)) continue;
      const e = parAdresse.get(adr) ?? [];
      const envoi = e.filter((x) => x.direction === "out" && Date.parse(x.created_at) >= t0 - 3600000 && Date.parse(x.created_at) <= t0 + 3 * J).sort((x, y) => x.created_at.localeCompare(y.created_at))[0];
      if (!envoi) continue;
      vus.add(adr);
      const t1 = Date.parse(envoi.created_at);
      const repondu = e.some((x) => x.direction === "in" && Date.parse(x.created_at) > t1 && Date.parse(x.created_at) <= t1 + 21 * J);
      const s = stats.get(b.angle) ?? { angle: b.angle, partis: 0, reponses: 0 };
      s.partis++;
      if (repondu) s.reponses++;
      stats.set(b.angle, s);
    }
  }
  return [...stats.values()].sort((x, y) => y.reponses / (y.partis || 1) - x.reponses / (x.partis || 1) || y.partis - x.partis);
}

export function texteTaux(stats: ParAngle[], jours: number): string {
  const total = stats.reduce((t, s) => t + s.partis, 0);
  if (!total) return `Aucun premier mail de prospection avec un angle noté sur ${jours} jours : donne \`angle\` à creer_brouillon_mail pour commencer à mesurer.`;
  const lignes = [`# Ce qui fait répondre les marques (${jours} derniers jours, ${total} premiers mails partis)`];
  for (const s of stats) lignes.push(`- ${NOM_ANGLE[s.angle] ?? s.angle} : ${s.reponses} réponse(s) sur ${s.partis} (${Math.round((s.reponses / s.partis) * 100)} %)${s.partis < 5 ? " · trop peu pour conclure" : ""}`);
  lignes.push("", "Un angle compte à partir de 5 mails partis. Réponse = un mail reçu de la même adresse dans les 21 jours.");
  return lignes.join("\n");
}

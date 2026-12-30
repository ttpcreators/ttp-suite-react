import { absoluteDeepLink } from "./deepLink";

/*
 * « Ajouter à l'agenda » de l'iPhone : un rendez-vous, une tâche ou une échéance, avec son contexte
 * dans les notes et le lien qui ramène à l'app. Logique pure ; l'ouverture est dans agendaDb.ts.
 */
export type PourAgenda = { titre: string; date: string; heure?: string | null; minutes?: number; notes?: string; vers?: string };
export type EvenementAgenda = { titre: string; notes: string; debut: number; fin: number; journee: boolean; lien?: string };

/** null : pas de date, rien à ajouter. Sans heure lisible, l'événement dure la journée. */
export function preparerAgenda(o: PourAgenda, origine: string): EvenementAgenda | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})/.exec(o.date);
  if (!d) return null;
  const h = /^(\d{1,2})[:h](\d{2})?/.exec((o.heure ?? "").trim());
  const journee = !h;
  const debut = new Date(+d[1], +d[2] - 1, +d[3], h ? +h[1] : 0, h?.[2] ? +h[2] : 0).getTime();
  const lien = o.vers ? absoluteDeepLink(o.vers, origine) : undefined;
  return {
    titre: o.titre.trim() || "TTP",
    notes: [o.notes?.trim(), lien].filter(Boolean).join("\n\n"),
    debut,
    fin: journee ? debut : debut + (o.minutes ?? 60) * 60_000,
    journee,
    ...(lien ? { lien } : {}),
  };
}

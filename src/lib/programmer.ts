import { requestIntent } from "./openIntent";

/*
 * Un rendez-vous déjà rempli, avec son contexte : depuis un contact, une collab, un mail ou une
 * tâche, « Rendez-vous » ouvre le formulaire du Planning, il ne reste qu'à vérifier l'heure.
 */
export type RdvPrepare = { title?: string; date?: string; time?: string; type?: string; who?: string; description?: string; collabId?: string };

export function lireRdvPrepare(data?: string): RdvPrepare {
  if (!data) return {};
  try {
    const o = JSON.parse(data) as Record<string, unknown>;
    const s = (k: string, max: number) => (typeof o[k] === "string" && (o[k] as string).trim() ? (o[k] as string).trim().slice(0, max) : undefined);
    const date = s("date", 10);
    const time = s("time", 5);
    return {
      title: s("title", 120),
      date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined,
      time: time && /^\d{2}:\d{2}$/.test(time) ? time : undefined,
      type: s("type", 20),
      who: s("who", 120),
      description: s("description", 2000),
      collabId: s("collabId", 60),
    };
  } catch {
    return {};
  }
}

/** Des lignes « Libellé : valeur », sans les valeurs vides : le contexte recopié dans la description. */
export function contexte(...lignes: [string, string | null | undefined][]): string {
  return lignes.filter(([, v]) => v?.trim()).map(([k, v]) => (k ? `${k} : ${v!.trim()}` : v!.trim())).join("\n");
}

export function programmer(r: RdvPrepare): void {
  requestIntent("event:new", JSON.stringify(r));
  window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: "planning:agenda" }));
}

import { todayISO } from "@/lib/dates";
import { notifyCreator, notifyCreatorMot } from "@/lib/push";
import { avisRdv, texteAvisRdv, type RdvNotif } from "@/lib/rdvNotif";
import { evenementInterne } from "@/lib/todoVisibility";

/** L'agence a déplacé, annulé ou confié un rendez-vous : prévient les créateurs concernés. `apres` null : supprimé. */
export function prevenirRdv(avant: RdvNotif | undefined, apres: RdvNotif | null): void {
  if (!avant || evenementInterne(apres ?? avant)) return;
  for (const { createur, genre } of avisRdv(avant, apres, todayISO())) {
    if (genre === "nouveau") notifyCreator("event", createur, (apres ?? avant).title ?? "", avant.id);
    else void notifyCreatorMot(createur, (lang) => texteAvisRdv(genre, genre === "annule" ? avant : (apres ?? avant), lang), genre === "annule" ? undefined : avant.id, "planning");
  }
}

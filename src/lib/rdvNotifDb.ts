import { todayISO } from "@/lib/dates";
import { notifyAgency, notifyCreator, notifyCreatorMot } from "@/lib/push";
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

/** Un créateur a déplacé ou annulé un rendez-vous depuis son espace : l'agence l'apprend tout de suite. */
export function prevenirAgenceRdv(createur: string, avant: RdvNotif, apres: RdvNotif | null): void {
  const avis = avisRdv({ ...avant, who: createur }, apres && { ...apres, who: createur }, todayISO())[0];
  if (!avis || avis.genre === "nouveau") return;
  notifyAgency("nouvelle", createur, texteAvisRdv(avis.genre, apres ?? avant, "fr"), apres ? avant.id : undefined, "planning");
}

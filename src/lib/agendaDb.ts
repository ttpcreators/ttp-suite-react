import { toast } from "@/components/ui/toast";
import { preparerAgenda, type PourAgenda } from "./agenda";
import { estAppNative } from "./appNative";
import { haptic } from "./haptics";
import { natif } from "./natif";

/** L'agenda de l'iPhone n'existe que dans l'app : ailleurs, le bouton n'est pas montré. */
export const agendaPossible = (): boolean => estAppNative();

const ORIGINE = "https://app.ttpcreators.pro";

/** Ouvre la fiche d'événement d'iOS, déjà remplie. La personne choisit le calendrier et valide. */
export async function ajouterAgenda(o: PourAgenda, t: (cle: string) => string = (c) => c): Promise<void> {
  const e = preparerAgenda(o, ORIGINE);
  if (!e) return;
  const r = await natif((p) => p.agenda(e));
  if (!r) return toast(t("Agenda fermé : autorise-le dans Réglages › TTP Suite"));
  if (!r.ajoute) return;
  haptic("succes");
  toast(t("Ajouté à ton agenda ✓"));
}

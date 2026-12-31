import { addDaysISO, localISO } from "./aujourdhui";
import { dbUpdate } from "./db";
import { collabDeepLink, lienNotif, openDeepLink, parseDeepLink } from "./deepLink";
import { markActivity } from "./mailReadSync";
import { natif, type OuvertureNative } from "./natif";
import { suivreRaccourci } from "./raccourcis";
import { supabase } from "./supabase";
import { writeTodoStatus } from "./todoStatus";
import { toast } from "@/components/ui/toast";
import { nouvelleRecue } from "./useLive";

/**
 * App iPhone : une notification ou un widget touché ouvre la page visée, comme une notification du
 * site. Les boutons de l'appui long (« Marquer lu », « C'est fait »…) font leur action ici : l'app
 * a la session, iOS non. Une action ratée ouvre la page, pour finir à la main.
 */
export async function ouvrirDepuisIphone({ url, action }: OuvertureNative): Promise<void> {
  if (action.startsWith("raccourci:")) return suivreRaccourci(action.slice("raccourci:".length));
  const l = parseDeepLink(url);
  if (action && l && (await agir(action, l))) return;
  openDeepLink(lienNotif(url));
}

type Lien = NonNullable<ReturnType<typeof parseDeepLink>>;

/** Fait l'action ; false : rien n'a été fait, on ouvre la page. */
async function agir(action: string, l: Lien): Promise<boolean> {
  if ((action === "lu" || action === "archiver") && l.open === "mails" && l.thread) {
    const geste = action === "lu" ? "read" : "archive";
    const { data, error } = await supabase.functions.invoke("gmail-thread", { body: { threadId: l.thread, box: l.box, action: geste } });
    if (error || !data?.ok || data.action !== geste) {
      toast("Mail non modifié, réessaie");
      return false;
    }
    if (action === "lu") void markActivity([l.thread], true);
    toast(action === "lu" ? "Mail lu ✓" : "Mail archivé ✓");
    return true;
  }
  if ((action === "fait" || action === "demain") && l.open === "view" && l.view === "todo" && l.item) {
    const ok = action === "fait" ? await writeTodoStatus(l.item, "Fait") : await dbUpdate("todos", l.item, { due: addDaysISO(localISO(new Date()), 1) });
    if (!ok) {
      toast("Tâche non modifiée, réessaie");
      return false;
    }
    toast(action === "fait" ? "Tâche terminée ✓" : "Reportée à demain ✓");
    return true;
  }
  // « Valider » un contenu : la fiche de sa collab, où l'étape se valide. Jamais d'étape avancée
  // d'un seul toucher depuis l'écran verrouillé.
  if (action === "valider" && l.open === "view" && l.view === "documents" && l.item) {
    const { data } = await supabase.from("documents").select("collab_id").eq("id", l.item).maybeSingle<{ collab_id: string | null }>();
    return !!data?.collab_id && openDeepLink(collabDeepLink(data.collab_id));
  }
  return false;
}

/** À appeler une fois au démarrage. Le lien touché app fermée est gardé par iOS jusqu'ici. */
export function initNotifsNatives(): void {
  void natif((p) => p.addListener("ouvrir", (o) => void ouvrirDepuisIphone(o)));
  void natif((p) => p.addListener("recue", nouvelleRecue));
}

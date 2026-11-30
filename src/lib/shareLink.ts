// ============================================================================
// shareLink.ts : partager un lien de l'app (fiche créateur…).
// ----------------------------------------------------------------------------
// Téléphone : le menu de partage du système (WhatsApp, Messages, Mail…). Ordinateur :
// copie dans le presse-papiers, l'écran dit « Lien copié ». À appeler DANS le clic : sur
// iPhone, le menu de partage exige le geste de l'utilisateur (aucun await avant).
// Partie pure (shareMode) testée par shareLink.test.ts.
// ============================================================================

/** shared : menu de partage utilisé ; copied : dans le presse-papiers ; shown : affiché pour copie à la main ; cancelled : rien. */
export type ShareOutcome = "shared" | "copied" | "shown" | "cancelled";

/** Menu de partage sur un écran tactile qui l'a ; sinon copie (ordinateur, ou navigateur sans partage). */
export function shareMode(env: { coarse: boolean; canShare: boolean }): "share" | "copy" {
  return env.coarse && env.canShare ? "share" : "copy";
}

function coarsePointer(): boolean {
  try {
    return typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  } catch {
    return false;
  }
}

export async function shareLink(url: string, title: string): Promise<ShareOutcome> {
  if (typeof navigator === "undefined") return "cancelled";
  const nav = navigator;
  if (shareMode({ coarse: coarsePointer(), canShare: typeof nav.share === "function" }) === "share") {
    try {
      await nav.share({ title, url });
      return "shared";
    } catch (e) {
      // Menu fermé sans choisir : on n'insiste pas. Partage refusé : on copie.
      if ((e as { name?: string } | null)?.name === "AbortError") return "cancelled";
    }
  }
  try {
    await nav.clipboard.writeText(url);
    return "copied";
  } catch {
    try {
      window.prompt("Copie ce lien :", url);
      return "shown";
    } catch {
      return "cancelled";
    }
  }
}

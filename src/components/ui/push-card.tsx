import { useState } from "react";
import { BellRing, ChevronRight, HelpCircle, Check, Smartphone, Bell, Shield } from "@/components/icons";
import { estAppNative } from "@/lib/appNative";
import { notifsAutorisees, usePush } from "@/lib/push";
import { reglagesNotifsIphone } from "@/lib/pushNatif";
import { toast } from "@/components/ui/toast";
import { WelcomeModal } from "@/components/ui/welcome-modal";
import { IconeLigne } from "@/components/ui/icone-ligne";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";

/**
 * Notifications (portail créateur) — compact : une barre + DEUX modales
 * (activation & « comment recevoir »), pour ne pas occuper tout l'écran.
 * Toute la logique d'états (iOS écran d'accueil, refus, activé + test) est
 * préservée via usePush.
 * `mails` : le Mail du créateur est activé → ses nouveaux mails sont notifiés aussi
 * (gmail-poll ; pas de réglage à part pour l'instant, activé par défaut).
 * Ne promettre que les push que l'app envoie vraiment : jamais pour le brief créé avec la
 * collab, ni pour ce qu'écrit Alfred. Même phrase que le guide (CreatorGuide.tsx). Les
 * paiements : « brand-paid » (la marque a payé, Facturation) et « payout » (versement envoyé,
 * Reversements), push.ts `notifyCreator`.
 * Depuis le 30/11, cette barre n'est plus sur l'Accueil (seulement Menu › Réglages) : tant que
 * les notifications ne sont pas actives, l'Accueil montre NotifIncitationCarte.
 */
export function PushCard({ mails = false }: { mails?: boolean }) {
  const { state, busy, enable, disable, sendTest } = usePush();
  const [testing, setTesting] = useState(false);
  const [actOpen, setActOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const t = useT();
  if (state === "unsupported") return null;
  // iPhone dont le compte a aussi l'app : rien à activer ici (src/lib/ancienneIcone.ts).
  if (state === "dans-app") {
    return (
      <div className="flex min-h-[60px] flex-col justify-center rounded-[20px] border border-border bg-surface px-3.5 py-2 shadow-card">
        <span className="text-[15px] text-foreground">{t("Notifications")}</span>
        <span className="text-[13px] text-muted-foreground">{t("Elles arrivent dans l'app iPhone.")}</span>
      </div>
    );
  }

  const enabled = state === "enabled";
  const etatTexte = enabled ? t("Activées") : state === "discret" ? t("Sans bruit") : state === "denied" ? t("Bloquées") : t("Désactivées");
  // Bloquées dans l'iPhone : seule la page des Réglages peut les autoriser.
  const versReglages = state === "denied" && estAppNative();

  const runTest = async () => {
    if (testing) return;
    setTesting(true);
    try {
      const r = await sendTest();
      if (!r.ok) toast(r.detail ? t("Échec : {detail}", { detail: r.detail }) : t("Échec, réessaie"));
      else if (r.total === 0) toast(t("Aucun appareil abonné, active d'abord ici"));
      else if (r.sent === 0) toast(t("Envoi refusé"));
      else toast(t("Notification test envoyée ✓"));
    } finally {
      setTesting(false);
    }
  };
  const doEnable = async () => {
    const ok = await enable();
    if (ok) setActOpen(false);
    else if (notifsAutorisees()) toast(t("Activation échouée, réessaie"));
  };

  // Label + action du bouton principal de la modale d'activation, selon l'état.
  const peutDemander = state === "default" || state === "disabled" || state === "discret";
  const primaryLabel = enabled ? (testing ? t("Envoi…") : t("Envoyer un test")) : peutDemander ? (busy ? t("Activation…") : t("Activer sur ce téléphone")) : versReglages ? t("Autoriser") : undefined;
  const onPrimary = enabled ? runTest : versReglages ? reglagesNotifsIphone : doEnable;
  // Un seul toucher quand le téléphone peut demander ; sinon la fenêtre explique.
  const boutonTexte = enabled ? t("Gérer") : versReglages ? t("Autoriser") : t("Activer");
  const onBouton = versReglages ? reglagesNotifsIphone : peutDemander ? () => void doEnable() : () => setActOpen(true);

  return (
    <>
      {/* Téléphone : deux lignes simples (l'état et l'action, puis l'aide). */}
      <div className="overflow-hidden rounded-[20px] border border-border bg-surface shadow-card md:hidden">
        <div className="flex min-h-[60px] items-center gap-3 px-3.5 py-2 iphone:px-4">
          <IconeLigne icon={Bell} className="hidden iphone:grid" />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] text-foreground">{t("Notifications")}</span>
            <span className="block text-[13px] text-muted-foreground">{etatTexte}</span>
          </span>
          <button type="button" onClick={onBouton} disabled={busy} className={cn("h-11 shrink-0 rounded-full px-5 text-[15px] font-medium disabled:opacity-60", enabled ? "bg-field text-foreground" : "bg-primary text-primary-foreground")}>
            {boutonTexte}
          </button>
        </div>
        <button type="button" onClick={() => setHelpOpen(true)} className="flex min-h-[46px] w-full items-center border-t border-border/70 px-3.5 text-left text-[15px] text-foreground iphone:ml-[58px] iphone:w-auto! iphone:pl-0">
          <span className="min-w-0 flex-1">{t("Comment ça marche ?")}</span>
          <ChevronRight aria-hidden className="h-[18px] w-[18px] shrink-0 text-faint" />
        </button>
      </div>

      {/* Ordinateur : barre compacte */}
      <div className="hidden md:flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-border bg-surface p-3.5 shadow-card">
        <div className="flex items-center gap-2 text-[13px] font-medium text-foreground">
          <BellRing className="h-4 w-4 text-primary" /> {t("Notifications")}
          <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-medium", enabled ? "bg-signal/10 text-signaltext" : "bg-panel text-faint")}>
            {etatTexte}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setHelpOpen(true)} className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground">
            <HelpCircle className="h-3.5 w-3.5" /> {t("Comment ça marche ?")}
          </button>
          <button type="button" onClick={onBouton} disabled={busy} className="rounded-full bg-primary px-3.5 py-2 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60">
            {boutonTexte}
          </button>
        </div>
      </div>

      {/* Modale 1 — activation */}
      <WelcomeModal
        open={actOpen}
        onClose={() => setActOpen(false)}
        icon={<BellRing className="h-5 w-5 text-primary" />}
        title={t("Reste au courant en temps réel")}
        description={t("Tu reçois une alerte quand ton agence te confie une tâche, ajoute un rendez-vous ou un document, et quand la marque a payé.")}
        primaryLabel={primaryLabel}
        onPrimary={onPrimary}
        primaryDisabled={busy || testing}
      >
        <ul className="flex flex-col gap-2">
          {[...(mails ? ["Nouveaux mails des marques"] : []), "Tâches et documents ajoutés", "Rendez-vous ajoutés", "Paiement de la marque, versement de ta part", "Cadeaux / gifting reçus"].map((line) => (
            <li key={line} className="flex items-center gap-2 text-[13px] text-muted-foreground">
              <Check className="h-4 w-4 shrink-0 text-signaltext" /> {t(line)}
            </li>
          ))}
        </ul>
        {enabled && (
          <div className="mt-4 flex items-center justify-between gap-2 rounded-lg bg-panel/50 px-3 py-2.5">
            <span className="text-[12px] font-medium text-signaltext">✓ {t("Activées sur ce téléphone")}</span>
            <button type="button" onClick={disable} disabled={busy} className="text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50">
              {t("Désactiver")}
            </button>
          </div>
        )}
        {state === "needs-install" && (
          <p className="mt-4 rounded-lg bg-foreground/[0.06] px-3 py-2.5 text-[12px] leading-relaxed text-amber">
            {t("Sur iPhone :")} <span className="font-medium">{t("Partager → Ajouter à l'écran d'accueil")}</span>{t(", puis ouvre l'app depuis son icône et reviens ici pour activer.")}
          </p>
        )}
        {state === "denied" && (
          <p className="mt-4 rounded-lg bg-foreground/[0.06] px-3 py-2.5 text-[12px] leading-relaxed text-amber">
            {t("Notifications bloquées. Autorise-les dans")} <span className="font-medium">{t("Réglages → Notifications → TTP Suite")}</span>{t(", puis reviens.")}
          </p>
        )}
      </WelcomeModal>

      {/* Modale 2 — comment recevoir */}
      <WelcomeModal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        icon={<HelpCircle className="h-5 w-5 text-primary" />}
        title={t("Comment recevoir mes notifications")}
        description={estAppNative() ? undefined : t("En 3 étapes selon ton appareil.")}
        primaryLabel={t("J'ai compris")}
        onPrimary={() => setHelpOpen(false)}
      >
        <ol className="flex flex-col gap-3">
          {!estAppNative() && <li className="flex gap-3">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"><Smartphone className="h-4 w-4" /></span>
            <div><span className="font-medium text-foreground">{t("iPhone d'abord :")}</span> {t("Partager → « Ajouter à l'écran d'accueil », puis ouvre l'app")} <span className="font-medium text-foreground">{t("depuis son icône")}</span> {t("(obligatoire pour les notifs iOS).")}</div>
          </li>}
          <li className="flex gap-3">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"><Bell className="h-4 w-4" /></span>
            <div>{t("Reviens ici")} → <span className="font-medium text-foreground">{t("Activer")}</span> → <span className="font-medium text-foreground">{t("Autoriser")}</span> {t("quand le téléphone le demande.")}</div>
          </li>
          <li className="flex gap-3">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"><Shield className="h-4 w-4" /></span>
            <div>{t("Si tu avais refusé :")} <span className="font-medium text-foreground">{t("Réglages → Notifications → TTP Suite")}</span> → {estAppNative() ? t("autorise.") : t("autorise. (Sur Android / ordinateur : clique « Activer » et autorise.)")}</div>
          </li>
        </ol>
      </WelcomeModal>
    </>
  );
}

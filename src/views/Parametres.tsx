import { IconeLigne } from "@/components/ui/icone-ligne";
import { glisser } from "@/lib/glisser";
import { telechargerFichier } from "@/lib/fichierNavigateur";
import { AlfredMark } from "@/components/ui/alfred-mark";
import { reglerAssistant } from "@/components/parler-alfred";
import { useAssistant } from "@/lib/useAssistant";
import { CleMuse } from "@/components/cle-muse";
import { MCP_URL } from "@/lib/cleAgentDb";
import { longueurTitre } from "@/components/ui/page-header";
import { estAppNative, estMiseEnPageIphone } from "@/lib/appNative";
import { RetourFiche } from "@/components/mobile/retour-fiche";
import { useEdgeSwipeBack } from "@/lib/useEdgeSwipeBack";
import { roleDemo } from "@/lib/demo/role";
import { askConfirm } from "@/components/ui/action-menu";
import { fmtDay, fmtDayTime } from "@/lib/dates";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { SIGNATURE_KEY, scribble, validSig, type SignatureData } from "@/lib/agencySignature";
import { SignaturePad } from "@/components/signature-pad";
import { PasswordSettings } from "@/components/password-form";
import { DoubleAuthSettings } from "@/components/double-auth";
import {
  BellRing, Smartphone, Sunrise, History, LogOut, Palette, MessageCircle, Bot, Copy, Unplug, PenLine,
  Search, ChevronRight, X, KeyRound, Users, type LucideIcon,
} from "@/components/icons";
import { useIsFounder } from "@/lib/useFounder";
import { FreelancesReglages } from "@/components/freelances-reglages";
import { lireConnexionsClaude, lireFondateurs, reglerConnexionClaude, type ReglageConnexion } from "@/lib/connexionsClaudeDb";
import { secondAgent, titreConnexion, type ConnexionClaude } from "../../supabase/functions/_shared/connexionsClaude.ts";
import { HelpTip } from "@/components/ui/help-tip";
import { supabase, SUPABASE_URL, SUPABASE_KEY } from "@/lib/supabase";
import { useTheme } from "@/lib/theme";
import { THEME_CHOICES, type ThemeChoice } from "@/lib/accent";
import { teintes } from "@/lib/couleurPrincipale";
import { ChoixCouleur, useCouleur } from "@/components/choix-couleur";
import { NOTIF_TEXTS_CREATOR, NOTIF_TEXTS_AGENCY, type NotifTextField } from "@/lib/notifTexts";
import { useAppState, saveAppStateKeyIf, updateAppStateKey, mergeAppStateKey, cachedAppStateValue, refreshAppState, type AppState } from "@/lib/appState";
import { reglageCreateurPret } from "@/lib/rappelsMatinDb";
import { BACKUP_STATUS_KEY, backupStatusLine, latestStatus } from "../../supabase/functions/_shared/backupStatus.ts";
import { SAUVEGARDE_SEMAINE_KEY, ligneEtatSemaine, nomFichierSemaine } from "../../supabase/functions/_shared/sauvegardeLisible.ts";
import { COPIE_FICHIERS_KEY, etatRecent, ligneEtatCopie } from "../../supabase/functions/_shared/copieFichiers.ts";
import { WIDGET_KEY, sha256Hex, widgetKeyOf } from "../../supabase/functions/_shared/widget.ts";
import { SCRIPTABLE_APP_STORE, nouvelleCle, widgetScript } from "@/lib/widgetScript";
import { haptic, hapticsEnabled, setHapticsEnabled } from "@/lib/haptics";
import { RDV_KEY, RDV_URL, lireRdv, type Plage, type RdvConfig } from "../../supabase/functions/_shared/rdv.ts";
import { RELANCE_DAYS, type ProspectSettings, type WaMode } from "@/lib/touches";
import { notifsAutorisees, seDeconnecter, usePush } from "@/lib/push";
import { CreateursPrevenus } from "@/components/createurs-prevenus";
import { useCreators } from "@/lib/useCreators";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { Tabs } from "@/components/ui/animated-tabs";
import { myDisplayName, saveMyDisplayName } from "@/lib/team";
import { NAV, type ViewId } from "@/lib/nav";
import { ALWAYS_SHOWN, HIDDEN_PAGES_EVENT, HIDDEN_PAGES_KEY, hiddenPagesOf } from "@/lib/hiddenPages";
import { TONE_SOLID } from "@/lib/statusTone";
import { readSticky, useStickyState } from "@/lib/useStickyState";
import { FolderTabs } from "@/components/ui/folder-tabs";
import { useNavSub } from "@/lib/navSub";
import { bestHit, entriesOfTab, entryAnchor, entryForTarget, groupHits, pagesVisibility, searchSettings, sectionAnchor, settingsTabs, settingsTarget, settingsTargetFor, type SettingsEntry } from "@/lib/settingsSearch";
import { couper } from "../../supabase/functions/_shared/texteSur.ts";
import fondVerre from "@/assets/verre/fond-flou.webp";
import fondVerreNet from "@/assets/verre/fond.webp";
import type { FondVerre } from "@/lib/fondVerre";
import { changerFondVerre, fondVerreDe, remettreFondOrigine } from "@/lib/fondVerreEquipe";
import { Spin } from "@/components/ui/loader";
import { TitreChamp } from "@/components/ui/titre-champ";

/**
 * Préférences de notifications (agence) — stockées dans le blob `notifPrefs`.
 * Tout est activé par défaut ; un interrupteur éteint = catégorie coupée.
 * Lues par : l'Edge Function daily-digest (résumé du matin + activité créateur)
 * et par la cloche (useNotifications).
 */
export type NotifPrefs = {
  pushCreatorActivity?: boolean; // push immédiat quand un créateur ajoute qqch
  pushCreatorUpdates?: boolean; // push quand un créateur écrit sur une tâche / idée existante
  bellCreatorActivity?: boolean; // activité créateurs dans la cloche
  digestEvents?: boolean; // résumé matin : évènements du jour
  digestTasks?: boolean; // résumé matin : tâches & briefs à échéance
  digestLivraisons?: boolean; // résumé matin : contenus attendus aujourd'hui, rien de déposé
  digestEnvois?: boolean; // notification du matin : envois de son agent qui attendent sa validation (idée 18 du 13/12)
  digestContracts?: boolean; // résumé matin : contrats ≤ 60 j
  digestInvoices?: boolean; // résumé matin : factures en retard
  digestRdvTomorrow?: boolean; // résumé matin : RDV prévus demain (rappel la veille)
  digestPayouts?: boolean; // résumé matin : reversements à faire aux créateurs
  digestBirthdays?: boolean; // résumé matin : anniversaires créateurs du jour
  digestMonthly?: boolean; // résumé matin du 1er : récap CA du mois précédent
  digestWeekly?: boolean; // résumé du lundi : tâches & évènements de la semaine
  pushCarteVendredi?: boolean; // vendredi 17 h : push « Ce que l'agence a fait pour toi » à chaque créateur
  pushRappelsCreateurs?: boolean; // 8 h : le rappel du matin de chaque créateur (au plus un, daily-digest)
  mailDuSoir?: boolean; // 18 h : le mail aux créateurs sans notifications (au plus un par jour, gmail-poll)
  digestAfternoon?: boolean; // point de mi-journée (14h) : ce qu'il reste à traiter
  digestStats?: boolean; // rappel quotidien : données créateurs à mettre à jour ce mois
  emailReceivedBell?: boolean; // cloche : mail reçu sur la boîte agence
  emailReceivedPush?: boolean; // push : mail reçu sur la boîte agence
  mailTasks?: boolean; // tâches de la To-do créées toutes seules à partir des demandes des mails (gmail-poll)
  dmReceivedPush?: boolean; // push : DM Instagram reçu sur le compte de l'agence
  pushErrors?: boolean; // push : un bug (crash de rendu) est survenu dans l'app
  pushTeamActivity?: boolean; // push : un autre compte agence a ajouté / terminé / supprimé qqch
  bellTeamActivity?: boolean; // cloche : actions des autres comptes agence
  bellMediakits?: boolean; // cloche : media kits ouverts hier (compteur anonyme)
};

const on = (v: boolean | undefined) => v !== false; // défaut = activé

/*
 * Colonne de gauche : entrées groupées façon Réglages d'iOS. Chaque entrée ouvre un
 * volet (une ou plusieurs cartes). Les titres de cartes gardent les anciennes ancres
 * « reglage-… » (sectionAnchor) : une ancre ou une sous-page de nav ouvre la bonne entrée.
 * Pastilles : jetons uniquement (accent, encre, statuts), jamais le rouge.
 */
type Entry = SettingsEntry & { icon: LucideIcon; tile: string; hint: string };
const INK_TILE = "bg-muted text-foreground";
const ENTRIES: Entry[] = [
  {
    id: "apparence", label: "Apparence", group: "Général", icon: Palette, tile: "bg-primary text-primary-foreground",
    hint: "Thème et couleur de cet appareil. Photo du Verre et pages du menu de toute l'équipe.",
    keywords: ["thème", "look", "couleur"],
    sections: [
      { title: "Apparence", keywords: ["thème", "clair", "verre", "glass", "translucide", "noir", "sombre", "auto", "mode nuit", "photo", "fond", "image", "fond d'écran", "ambiance"] },
      { title: "Couleur", keywords: ["couleur principale", "accent", "bleu", "bouton", "boutons", "liens", "bordeaux", "violet", "rose", "orange", "vert", "personnaliser"] },
      { title: "Pages affichées", keywords: ["menu", "masquer", "ranger", "cacher", "pages"] },
    ],
  },
  {
    id: "signature", label: "Signature", group: "Général", icon: PenLine, tile: INK_TILE,
    hint: "Ajoutée toute seule dans tous les contrats, côté TTP Creators.",
    sections: [{ title: "Signature", keywords: ["contrat", "signer", "gribouiller"] }],
  },
  {
    id: "prospection", label: "Prospection", group: "Prospection et IA", icon: MessageCircle, tile: TONE_SOLID.ok,
    hint: "Le rythme des relances (page À contacter) et la façon d'ouvrir WhatsApp.",
    sections: [{ title: "Prospection", keywords: ["relance", "recontact", "rythme", "jours", "whatsapp"] }],
  },
  {
    id: "claude", label: "Assistants IA", group: "Prospection et IA", icon: Bot, tile: TONE_SOLID.wait,
    hint: "Relie Claude, ChatGPT ou Muse : il lit tes données et agit avec ton accord.",
    sections: [{ title: "Assistants IA", keywords: ["claude", "chatgpt", "openai", "muse", "meta", "clé", "connecteur", "assistant", "ia", "agent", "mcp", "accès", "connexion"] }],
  },
  {
    // Fondateurs seulement (FONDATEURS_SEULEMENT) : toutes les connexions de l'agence.
    id: "connexions", label: "Connexions Claude", group: "Prospection et IA", icon: KeyRound, tile: INK_TILE,
    hint: "Qui a relié Claude à l'app. Tu peux couper une connexion.",
    keywords: ["connecteur", "agent autonome", "verrou", "couper", "accès"],
    sections: [{ title: "Connexions Claude", keywords: ["claude", "connecteur", "agent", "autonome", "verrou", "valideur", "couper", "accès", "alfred"] }],
  },
  {
    id: "appareil", label: "Cet appareil", group: "Notifications", icon: Smartphone, tile: TONE_SOLID.progress,
    hint: "Réception des notifications push sur l'appareil que tu utilises en ce moment.",
    keywords: ["push", "notifications", "activer", "test"],
    sections: [
      { title: "Cet appareil", keywords: ["push", "activer", "test", "téléphone"] },
      { title: "Vibrations", keywords: ["vibration", "vibrer", "haptique", "tic", "retour"] },
    ],
  },
  {
    id: "resumes", label: "Résumés et rappels", group: "Notifications", icon: Sunrise, tile: TONE_SOLID.info,
    hint: "Quand l'app te prévient, et de quoi.",
    keywords: ["résumé", "digest"],
    sections: [
      { title: "Résumé du matin", keywords: ["8h", "évènements", "tâches", "briefs", "contrats", "factures", "rdv", "reversements", "anniversaires", "récap mensuel"] },
      { title: "Point de mi-journée", keywords: ["14h", "après-midi", "rappel"] },
      { title: "Résumé de la semaine", keywords: ["lundi", "semaine"] },
      { title: "Rappels du matin aux créateurs", keywords: ["rappel", "créateurs", "rendu", "brief", "stats", "notification"] },
      { title: "Mail du soir aux créateurs", keywords: ["mail", "18h", "créateurs", "sans notification", "nouveautés", "à rendre demain", "échéance"] },
      { title: "Données créateurs à jour", keywords: ["stats", "roster", "mensuel", "abonnés"] },
      { title: "Sauvegarde mensuelle", keywords: ["sauvegarde", "backup", "csv", "export", "media kit", "crash"] },
      { title: "Sauvegarde de la semaine", keywords: ["sauvegarde", "excel", "xlsx", "lundi", "drive", "créateurs", "collabs", "factures", "export"] },
      { title: "Copie des fichiers", keywords: ["sauvegarde", "copie", "drive", "google", "pdf", "contrats", "factures", "devis", "captures", "fichiers", "documents"] },
      { title: "Rendez-vous (page publique)", keywords: ["rendez-vous", "rdv", "visio", "calendly", "réserver", "demi-journée", "agenda"] },
      // L'app iPhone a ses propres widgets : la carte Scriptable ne sert qu'au site.
      ...(estAppNative() ? [] : [{ title: "Widget iPhone", keywords: ["widget", "iphone", "écran d'accueil", "scriptable", "écran verrouillé", "mails"] }]),
    ],
  },
  {
    id: "activite", label: "Activité et alertes", group: "Notifications", icon: History, tile: TONE_SOLID.ok,
    hint: "Ce que font l'équipe et les créateurs, les mails reçus et les bugs.",
    sections: [
      { title: "Équipe agence", keywords: ["prénom", "collègue", "équipe", "cloche"] },
      { title: "Activité des créateurs", keywords: ["créateur", "cloche"] },
      { title: "Créateurs prévenus", keywords: ["créateur", "notification", "téléphone", "activées"] },
      { title: "Mails", keywords: ["mail", "gmail", "boîte"] },
      { title: "Alertes techniques", keywords: ["bug", "erreur", "diagnostic"] },
    ],
  },
  {
    id: "textes", label: "Textes des notifications", group: "Notifications", icon: BellRing, tile: INK_TILE,
    hint: "Change le titre des notifications. Vide : le texte de base.",
    sections: [{ title: "Textes des notifications", keywords: ["titre", "personnaliser", "message"] }],
  },
  {
    // Fondateurs seulement (FONDATEURS_SEULEMENT) : accès des talent managers externes (20/12).
    id: "freelances", label: "Freelances", group: "Compte", icon: Users, tile: INK_TILE,
    hint: "Invite un freelance et choisis ses créateurs. Tu valides ses messages.",
    keywords: ["freelance", "talent manager", "accès", "inviter", "équipe", "externe"],
    sections: [{ title: "Freelances", keywords: ["freelance", "talent manager", "inviter", "créateurs", "retirer", "brouillon", "journal", "valider"] }],
  },
  {
    id: "compte", label: "Compte", group: "Compte", icon: LogOut, tile: TONE_SOLID.closed,
    hint: "Changer ton mot de passe, ou te déconnecter de cet appareil.",
    keywords: ["déconnexion", "mot de passe"],
    sections: [{ title: "Compte", keywords: ["déconnecter", "déconnexion", "sortir", "mot de passe", "changer"] }],
  },
];
const ENTRY_IDS = ENTRIES.map((e) => e.id);
/** Entrées montrées aux fondateurs seulement (la fonction SQL refuse aussi les autres comptes). */
const FONDATEURS_SEULEMENT = ["connexions", "freelances"];
/** Onglets « dossier » : un par groupe de la liste ci-dessus. */
const TABS = settingsTabs(ENTRIES);
const TAB_IDS = TABS.map((t) => t.value);

const reducedMotion = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn("relative h-5 w-9 shrink-0 rounded-full transition-colors", checked ? "bg-primary" : "bg-faint/40")}
    >
      <span className={cn("absolute top-0.5 h-4 w-4 rounded-full transition-all", checked ? "left-[18px] bg-primary-foreground" : "left-0.5 bg-white")} />
    </button>
  );
}

function PrefRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-border py-3 first:pt-0 last:border-b-0 last:pb-0">
      <div className="min-w-0">
        <div className="text-[13px] font-medium text-foreground">{label}</div>
        {hint && <div className="mt-0.5 text-[12px] leading-snug text-muted-foreground">{hint}</div>}
      </div>
      <Toggle checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

const JOURS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];

/**
 * Page publique « Réserver une visio avec Marc » (/rdv/, fonction rdv) : les demi-journées
 * fixes de Marc, la durée, et l'interrupteur qui ouvre la page (organisation Gianni / Marc).
 */
function RdvCard() {
  const { data: saved } = useAppState((s) => s[RDV_KEY]);
  const [c, setC] = useState<RdvConfig | null>(null);
  const [busy, setBusy] = useState(false);
  // Valeur en base au début de la modification : l'écriture est refusée si elle a changé depuis.
  const base = useRef<unknown>(undefined);
  useEffect(() => {
    if (c === null) base.current = cachedAppStateValue(RDV_KEY);
  }, [c, saved]);
  const cur = c ?? lireRdv(saved);
  const edit = (patch: Partial<RdvConfig>) => setC({ ...cur, ...patch });
  const setPlage = (i: number, patch: Partial<Plage>) => edit({ plages: cur.plages.map((p, j) => (j === i ? { ...p, ...patch } : p)) });
  const save = async (next: RdvConfig) => {
    setBusy(true);
    const r = await saveAppStateKeyIf(RDV_KEY, next, base.current);
    setBusy(false);
    if (r !== "erreur") setC(null); // enregistré, ou changé ailleurs : la version à jour s'affiche
    if (r === "conflit") return;
    toast(r === "ok" ? (next.actif ? "Page de rendez-vous ouverte ✓" : "Réglages enregistrés ✓") : "Erreur, réessaie");
  };
  const field = "h-9 rounded-xl bg-field px-2.5 text-[13px] text-foreground";
  return (
    <Card
      title="Rendez-vous (page publique)"
      hint="Un lien pour réserver une visio avec toi. Seules tes heures libres s'affichent, et l'invitation part toute seule."
      right={<Toggle checked={cur.actif} onChange={(v) => void save({ ...cur, actif: v })} label="Page ouverte" />}
    >
      <div className="space-y-3">
        {cur.plages.map((p, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2 text-[13px]">
            <select value={p.jour} onChange={(e) => setPlage(i, { jour: Number(e.target.value) })} className={field} aria-label="Jour">
              {JOURS.map((j, k) => <option key={j} value={k + 1}>{j}</option>)}
            </select>
            <span className="text-muted-foreground">de</span>
            <input type="time" value={p.debut} onChange={(e) => setPlage(i, { debut: e.target.value })} className={field} aria-label="Début" />
            <span className="text-muted-foreground">à</span>
            <input type="time" value={p.fin} onChange={(e) => setPlage(i, { fin: e.target.value })} className={field} aria-label="Fin" />
            <button type="button" onClick={() => edit({ plages: cur.plages.filter((_, j) => j !== i) })} className="text-[12px] text-muted-foreground hover:text-foreground">Retirer</button>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <button type="button" onClick={() => edit({ plages: [...cur.plages, { jour: 5, debut: "14:00", fin: "17:00" }] })} className="text-[12px] font-medium text-primary">+ Une demi-journée</button>
          <span className="ml-auto text-muted-foreground"><TitreChamp>Durée</TitreChamp></span>
          <select value={cur.duree} onChange={(e) => edit({ duree: Number(e.target.value) })} className={field} aria-label="Durée">
            {[15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{m} min</option>)}
          </select>
        </div>
        {c && (
          <button type="button" disabled={busy} onClick={() => void save(cur)} className="h-9 rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50">
            {busy ? "Enregistrement…" : "Enregistrer"}
          </button>
        )}
        <p className="text-[12px] leading-snug text-muted-foreground">
          Lien à donner : <a href={RDV_URL} target="_blank" rel="noreferrer" className="font-medium text-foreground underline underline-offset-2">{RDV_URL}</a>
          {cur.actif ? "" : " (fermé pour l'instant)"}
          <span className="mt-1 flex gap-4">
            {[["Copier", RDV_URL], ["Copier en anglais", `${RDV_URL}?l=en`]].map(([nom, lien]) => (
              <button key={nom} type="button" onClick={() => void navigator.clipboard.writeText(lien).then(() => toast("Lien copié ✓"), () => {})} className="py-1 font-medium text-primary">{nom}</button>
            ))}
          </span>
        </p>
      </div>
    </Card>
  );
}

/** Vibrations de cet appareil (haptics.ts) : réglage local, comme les notifications push. */
function VibrationsCard() {
  const [on, setOn] = useState(hapticsEnabled);
  return (
    <Card title="Vibrations" hint="Une petite vibration quand tu touches, coches ou supprimes.">
      <PrefRow
        label="Vibrer sur les actions"
        hint="Réglé pour cet appareil seulement."
        checked={on}
        onChange={(v) => {
          setHapticsEnabled(v);
          setOn(v);
          if (v) haptic("succes");
        }}
      />
    </Card>
  );
}

/** Carte du volet de droite. `anchor` = titre d'origine de la section (ancre « reglage-… »). */
/**
 * Sauvegarde mensuelle par mail (fonction monthly-backup, cron le 1er du mois) : les
 * fondateurs reçoivent une archive avec les CSV, les réglages (sans le coffre) et les
 * media kits. Bouton pour l'envoyer tout de suite. Sous le titre : l'état du dernier
 * passage (clé `backupStatus` du blob, écrite par la fonction à chaque passage).
 */
function BackupCard() {
  const [busy, setBusy] = useState(false);
  const { data: saved } = useAppState((s) => s[BACKUP_STATUS_KEY]);
  // État relu juste après « Envoyer maintenant » (sans attendre le prochain tick).
  const [fresh, setFresh] = useState<unknown>(null);
  const line = backupStatusLine(latestStatus(saved, fresh));
  const run = async () => {
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("monthly-backup", { body: {}, timeout: 150_000 });
      if (error) {
        const ctx = (error as { context?: { json?: () => Promise<unknown>; status?: number } }).context;
        const j = ctx && typeof ctx.json === "function" ? ((await ctx.json().catch(() => null)) as { error?: string; code?: string } | null) : null;
        toast(
          j?.code === "NOT_FOUND" ? "Sauvegarde pas encore installée : la fonction monthly-backup n'est pas déployée."
            : j?.error === "unauthorized" ? "Réservé aux fondateurs."
            : j?.error === "google_non_connecte" ? "Reconnecte Google (Planning) : l'envoi passe par partnerships@."
            : j?.error === "aucun_destinataire" ? "Aucun fondateur avec une adresse mail trouvé."
            : "Sauvegarde non envoyée, réessaie dans un instant.",
        );
        return;
      }
      const d = (data ?? {}) as { recipients?: number; attached?: boolean; bytes?: number; link?: boolean; drive?: string };
      const mb = ((d.bytes ?? 0) / 1024 / 1024).toFixed(1).replace(".", ",");
      // `link` absent : ancienne version de la fonction, qui mettait toujours un lien.
      const ou = d.attached ? ", jointe au mail"
        : d.link !== false ? ", lien dans le mail"
          : d.drive === "ok" ? ", rangée dans Google Drive"
            : ", trop lourde pour le mail et pas rangée : réessaie";
      toast(`Sauvegarde envoyée ✓ (${mb} Mo${ou})`);
    } finally {
      setBusy(false);
      // Succès ou échec, la fonction a laissé son état : on le relit tout de suite.
      void refreshAppState()
        .then((s) => setFresh(s[BACKUP_STATUS_KEY] ?? null))
        .catch(() => {});
    }
  };
  return (
    <Card
      title="Sauvegarde mensuelle"
      hint="Le 1er de chaque mois, tu reçois par mail une copie de tout : listes, réglages et media kits."
      right={
        <button
          type="button"
          onClick={() => void run()}
          disabled={busy}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {busy ? "Envoi en cours…" : "Envoyer maintenant"}
        </button>
      }
    >
      <p className={cn("text-[12px] leading-snug", line.tone === "fail" ? "text-danger" : "text-muted-foreground")}>{line.text}</p>
    </Card>
  );
}

/**
 * Sauvegarde lisible de la semaine (fonction sauvegarde-semaine, cron le lundi) : un fichier
 * Excel avec les créateurs, les collabs et les factures, rangé dans Google Drive. Sous le
 * titre : l'état du dernier lundi (clé `sauvegardeSemaine` du blob). « Télécharger » le
 * prépare tout de suite et l'enregistre sur l'appareil (fondateurs), sans rien ranger.
 */
function SauvegardeSemaineCard() {
  const [busy, setBusy] = useState(false);
  const { data: saved } = useAppState((s) => s[SAUVEGARDE_SEMAINE_KEY]);
  const ligne = ligneEtatSemaine(saved, (iso) => fmtDay(iso));
  const telecharger = async () => {
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("sauvegarde-semaine", { body: { telecharger: true }, timeout: 120_000 });
      if (error || !(data instanceof Blob)) {
        const ctx = (error as { context?: { status?: number } } | null)?.context;
        toast(ctx?.status === 404 ? "Pas encore installée : la fonction sauvegarde-semaine n'est pas déployée." : ctx?.status === 401 ? "Réservé aux fondateurs." : "Fichier pas prêt, réessaie dans un instant.");
        return;
      }
      // Type forcé en binaire : le fichier est enregistré, jamais ouvert par la page.
      telechargerFichier(new File([data], nomFichierSemaine(new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Paris" })), { type: "application/octet-stream" }));
      toast("Fichier Excel téléchargé ✓");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card
      title="Sauvegarde de la semaine"
      hint="Chaque lundi, un fichier Excel de tes créateurs, collabs et factures arrive dans ton Google Drive."
      right={
        <button
          type="button"
          onClick={() => void telecharger()}
          disabled={busy}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-muted px-4 text-[13px] font-semibold text-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {busy ? "Préparation…" : "Télécharger"}
        </button>
      }
    >
      <p className={cn("text-[12px] leading-snug", ligne.echec ? "text-danger" : "text-muted-foreground")}>{ligne.texte}</p>
    </Card>
  );
}

/**
 * Copie des fichiers dans Google Drive (fonction copie-fichiers, chaque nuit ; tout de suite pour une
 * facture émise ou un contrat signé, src/lib/driveDb.ts), rangés par créateur. Sous le titre : l'état du dernier passage (clé
 * `copieFichiers` du blob). « Copier » lance un passage tout de suite (fondateurs) : il avance d'un
 * morceau, la nuit fait le reste.
 */
function CopieFichiersCard() {
  const [busy, setBusy] = useState(false);
  const { data: saved } = useAppState((s) => s[COPIE_FICHIERS_KEY]);
  // État rendu par le passage lancé ici (sans attendre la prochaine lecture du blob).
  const [frais, setFrais] = useState<unknown>(null);
  const ligne = ligneEtatCopie(etatRecent(saved, frais), (iso) => fmtDay(iso));
  const copier = async () => {
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("copie-fichiers", { body: {}, timeout: 150_000 });
      if (error) {
        const statut = (error as { context?: { status?: number } }).context?.status;
        toast(statut === 404 || statut === 503 ? "La copie n'est pas encore installée." : statut === 401 ? "Réservé aux fondateurs." : "Copie pas finie, réessaie dans un instant.");
        return;
      }
      const d = (data ?? {}) as { ok?: boolean; etat?: unknown };
      setFrais(d.etat ?? null);
      toast(d.ok ? "Fichiers copiés ✓" : "La copie s'est arrêtée, la raison est écrite ici.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card
      title="Copie des fichiers"
      hint="Tes factures et tes contrats signés arrivent dans ton Google Drive tout de suite, les PDF de tes mails chaque nuit."
      right={
        <button
          type="button"
          onClick={() => void copier()}
          disabled={busy}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-muted px-4 text-[13px] font-semibold text-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {busy ? "Copie en cours…" : "Copier maintenant"}
        </button>
      }
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] leading-snug">
        <p className={ligne.echec ? "text-danger" : "text-muted-foreground"}>{ligne.texte}</p>
        {ligne.lien && (
          <span className="inline-flex items-center gap-1">
            <a href={ligne.lien} target="_blank" rel="noreferrer" className="font-semibold text-primary">Ouvrir Drive</a>
            <HelpTip title="Copie des fichiers">
              Tu peux déplacer ou renommer ce dossier dans Drive : la copie continue dedans. Un fichier supprimé dans l'app reste ici. Les vidéos ne sont pas copiées.
            </HelpTip>
          </span>
        )}
      </div>
    </Card>
  );
}

/**
 * Widget iPhone (Scriptable) : crée une clé, en garde l'empreinte (blob `widgetKey`) et
 * donne le script à coller dans Scriptable. La clé n'est montrée qu'une fois : sans elle,
 * « Nouvelle clé » refait un script (l'ancien widget s'arrête).
 */
function WidgetCard() {
  const { data: saved } = useAppState((s) => s[WIDGET_KEY]);
  const etat = widgetKeyOf(saved);
  const [script, setScript] = useState("");
  const [busy, setBusy] = useState(false);
  const [voir, setVoir] = useState(false);
  const creer = async () => {
    const avant = cachedAppStateValue(WIDGET_KEY); // la clé que montre la carte
    if (etat && !(await askConfirm({ title: "Créer une nouvelle clé ?", message: "Ton widget actuel s'arrêtera : il faudra coller le nouveau script dans Scriptable.", confirmLabel: "Créer la clé", danger: true }))) return;
    setBusy(true);
    try {
      const cle = nouvelleCle();
      // Refusée si une autre clé a été créée entre-temps (rechargée, et une ligne prévient).
      const r = await saveAppStateKeyIf(WIDGET_KEY, { hash: await sha256Hex(cle), ts: Date.now() }, avant);
      if (r !== "ok") {
        if (r === "erreur") toast("Clé non enregistrée, réessaie dans un instant.");
        return;
      }
      setScript(widgetScript({ supabaseUrl: SUPABASE_URL, anonKey: SUPABASE_KEY, cle }));
      setVoir(false);
    } finally {
      setBusy(false);
    }
  };
  const copier = async () => {
    try {
      await navigator.clipboard.writeText(script);
      toast("Script copié ✓ Colle-le dans Scriptable.");
    } catch {
      setVoir(true);
      toast("Copie impossible ici : sélectionne le script ci-dessous et copie-le.");
    }
  };
  const btn = "inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition-opacity hover:opacity-90 disabled:opacity-50";
  return (
    <Card
      title="Widget iPhone"
      hint="Tes tâches, ton planning et tes mails non lus sur l'écran d'accueil, avec l'app gratuite Scriptable."
      right={
        script ? null : (
          <button type="button" onClick={() => void creer()} disabled={busy} className={cn(btn, etat ? "bg-muted text-foreground" : "bg-primary text-primary-foreground")}>
            {busy ? "Création…" : etat ? "Nouvelle clé" : "Créer le widget"}
          </button>
        )
      }
    >
      {script ? (
        <div className="space-y-3">
          <ol className="list-decimal space-y-1.5 pl-5 text-[13px] leading-snug text-foreground">
            <li>
              Sur ton iPhone, installe{" "}
              <a href={SCRIPTABLE_APP_STORE} target="_blank" rel="noreferrer" className="font-medium underline underline-offset-2">Scriptable</a>{" "}
              (gratuit).
            </li>
            <li>Copie le script, puis dans Scriptable : <b>+</b> en haut à droite, colle, et touche le titre pour le nommer « TTP ».</li>
            <li>Écran d'accueil : appui long › <b>+</b> › Scriptable › choisis la taille › touche le widget › Script : TTP.</li>
            <li>
              Pour choisir ce qu'il montre, touche le widget en mode édition, champ <b>Parameter</b> : vide (tâches et planning), <b>mails</b>, <b>taches</b> ou{" "}
              <b>planning</b>. Pose-en plusieurs si tu veux.
            </li>
          </ol>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void copier()} className={cn(btn, "bg-primary text-primary-foreground")}>Copier le script</button>
            <button type="button" onClick={() => setVoir((v) => !v)} className={cn(btn, "bg-muted text-foreground")}>{voir ? "Masquer" : "Voir le script"}</button>
          </div>
          {voir && (
            <textarea readOnly value={script} onFocus={(e) => e.currentTarget.select()} rows={8} className="w-full rounded-xl bg-muted p-3 font-mono text-[11px] leading-snug text-foreground" />
          )}
          <p className="text-[12px] leading-snug text-muted-foreground">Ne partage pas ce script, il contient ta clé. Il s'affiche une seule fois.</p>
        </div>
      ) : etat ? (
        <p className="text-[12px] leading-snug text-muted-foreground">Clé créée : {fmtDayTime(new Date(etat.ts).toISOString())}. Pour le poser sur un autre téléphone ou si tu as perdu le script : « Nouvelle clé ».</p>
      ) : null}
    </Card>
  );
}

function Card({ anchor, title, hint, right, children }: { anchor?: string; title?: string; hint?: ReactNode; right?: ReactNode; children?: ReactNode }) {
  const id = anchor ?? title;
  return (
    <section id={id ? sectionAnchor(id) : undefined} className="scroll-mt-6 rounded-[24px] bg-surface p-5">
      {(title || hint || right) && (
        <div className={cn("flex flex-wrap items-center justify-between gap-x-4 gap-y-3", children != null && "mb-4")}>
          <div className="min-w-0">
            {title && <h3 className="text-[15px] font-semibold text-foreground">{title}</h3>}
            {hint && <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{hint}</p>}
          </div>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

function CreateursPrevenusCard() {
  const noms = useCreators().map((c) => c.name);
  return (
    <CreateursPrevenus noms={noms}>
      {(compte, liste) => (
        <Card title="Créateurs prévenus" hint="Ceux dont l'appareil reçoit ce que tu fais pour eux." right={<span className="text-[13px] tabular-nums text-muted-foreground">{compte}</span>}>
          {liste}
        </Card>
      )}
    </CreateursPrevenus>
  );
}

/**
 * Pastille d'icône des réglages. Direction « sobre » (choix de Marc) : carré gris et
 * icône d'encre pour toutes les entrées. `entry.tile` (anciennes couleurs façon iOS)
 * n'est plus utilisé.
 */
function EntryIcon({ entry }: { entry: Entry }) {
  const Icon = entry.icon;
  return (
    <span aria-hidden className="grid size-[29px] shrink-0 place-items-center rounded-[12px] bg-field text-foreground/75">
      <Icon className="size-[17px]" strokeWidth={2.1} />
    </span>
  );
}

/** « Ton prénom » : affiché dans l'activité de l'équipe et ses notifications. */
function TeamNameField() {
  const [name, setName] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void myDisplayName().then((n) => {
      setName(n);
      setSaved(n);
    });
  }, []);
  const save = async () => {
    const v = name.trim();
    if (!v || v === saved || busy) return;
    setBusy(true);
    const ok = await saveMyDisplayName(v);
    setBusy(false);
    if (ok) {
      setSaved(v);
      toast("Prénom enregistré ✓");
    } else toast("Prénom non enregistré : pas encore activé (mise à jour en attente).");
  };
  return (
    <div className="flex flex-col gap-2 border-b border-border pb-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <div className="text-[13px] font-medium text-foreground">Ton prénom</div>
        <div className="text-[12px] text-muted-foreground">Affiché dans l'activité et les notifications : « {saved || "Marc"} a terminé la tâche… ».</div>
      </div>
      <div className="flex shrink-0 gap-2">
        <input
          value={name}
          onChange={(e) => setName(couper(e.target.value, 40))}
          onKeyDown={(e) => e.key === "Enter" && void save()}
          className="h-9 w-40 min-w-0 rounded-[14px] bg-field px-3 text-[13px] text-foreground outline-none focus:ring-2 focus:ring-primary/30"
          placeholder="Ton prénom"
          aria-label="Ton prénom"
        />
        <button type="button" onClick={() => void save()} disabled={busy || !name.trim() || name.trim() === saved}
          className="h-9 rounded-full bg-primary px-3 text-[13px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40">
          Enregistrer
        </button>
      </div>
    </div>
  );
}

/*
 * Aperçus de thème : mini fenêtres (barre latérale + lignes de contenu) peintes avec les
 * couleurs de CHAQUE thème. Elles montrent d'autres thèmes que celui en cours, donc pas
 * de jetons live : les couleurs figées vivent toutes ici, dans cette seule table.
 */
const PREVIEW_COLORS = {
  studio: { bg: "#f4f5f7", side: "#ffffff", card: "#ffffff", line: "#ecedf0", strong: "#0b0b0d", accent: "#0060ff" },
  noir: { bg: "#0e0e10", side: "#18181b", card: "#18181b", line: "#2a2a2e", strong: "#f5f5f7", accent: "#3b82f6" },
  // Verre : la photo du thème en petit, deux vitres fumées par-dessus, la page active en blanc.
  verre: {
    bg: `#1d2123 url(${fondVerre}) center / cover`,
    side: "rgba(20, 23, 25, 0.5)",
    card: "rgba(13, 15, 17, 0.62)",
    line: "rgba(255, 255, 255, 0.3)",
    strong: "#f5f5f7",
    accent: "#ffffff",
  },
} as const;

function MiniWindow({ kind, photo }: { kind: keyof typeof PREVIEW_COLORS; photo?: string }) {
  const c = PREVIEW_COLORS[kind];
  // La page active porte la couleur choisie sur cet appareil (dans le Verre, elle reste blanche).
  const choisie = teintes(useCouleur(), kind)?.fond;
  const line = (w: string, h = 3) => <span className="block rounded-full" style={{ width: w, height: h, background: c.line }} />;
  return (
    <div className="absolute inset-0 flex gap-[6%] p-[7px]" style={{ background: photo ? `#1d2123 url("${photo}") center / cover` : c.bg }}>
      <div className="flex w-[28%] flex-col gap-[4px] rounded-[5px] p-[5px]" style={{ background: c.side }}>
        <span className="block h-[4px] w-[70%] rounded-full" style={{ background: kind === "verre" ? c.accent : (choisie ?? (kind === "studio" && estAppNative() ? "#53161d" : c.accent)) }} />
        {line("85%")}
        {line("60%")}
        {line("75%")}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-[5px] py-[2px]">
        <span className="block h-[5px] w-[45%] rounded-full" style={{ background: c.strong }} />
        <div className="flex flex-1 flex-col gap-[4px] rounded-[5px] p-[5px]" style={{ background: c.card }}>
          {line("90%")}
          {line("70%")}
          {line("80%")}
        </div>
      </div>
    </div>
  );
}

/** `photoVerre` : la photo choisie par l'équipe pour le Verre (sinon celle d'origine). */
function ThemePreview({ theme, photoVerre }: { theme: ThemeChoice; photoVerre?: string }) {
  return (
    <span aria-hidden className="relative block aspect-[16/7] w-full overflow-hidden rounded-[14px]">
      {theme === "auto" ? (
        <>
          <MiniWindow kind="studio" />
          {/* Moitié droite en Noir : Auto suit le réglage de l'appareil. */}
          <span className="absolute inset-0" style={{ clipPath: "inset(0 0 0 50%)" }}>
            <MiniWindow kind="noir" />
          </span>
        </>
      ) : (
        <MiniWindow kind={theme} photo={theme === "verre" ? photoVerre : undefined} />
      )}
    </span>
  );
}

const BOUTON_PHOTO = "flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border px-3 text-[12px] font-medium hover:bg-rowhover disabled:opacity-50";

/**
 * Photo de fond du Verre, pour TOUTE l'agence (le thème, lui, reste propre à l'appareil).
 * Montrée seulement en Verre : on voit tout de suite ce que la photo donne.
 */
function PhotoVerre({ fond, onChange }: { fond: FondVerre | null; onChange: (fond: FondVerre | null) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [enCours, setEnCours] = useState<"envoi" | "retour" | null>(null);
  const choisir = async (fichier: File | undefined) => {
    if (!fichier) return;
    // Type inconnu du navigateur : on essaie quand même, la lecture dira si la photo passe.
    if (fichier.type && (!fichier.type.startsWith("image/") || fichier.type.includes("svg"))) return toast("Choisis une photo : JPEG, PNG ou WebP");
    if (fichier.size > 25 * 1024 * 1024) return toast("Photo trop lourde : 25 Mo au plus");
    setEnCours("envoi");
    const r = await changerFondVerre(fichier);
    setEnCours(null);
    if (r.etat === "ok") {
      onChange(r.fond);
      toast("Photo changée pour toute l'équipe");
    } else if (r.etat === "illisible") toast("Ce navigateur ne lit pas cette photo : essaie en JPEG ou en PNG");
    else toast(r.etat === "envoi" ? "La photo n'est pas partie, réessaie" : "Erreur d'enregistrement, réessaie");
  };
  const retour = async () => {
    setEnCours("retour");
    const r = await remettreFondOrigine();
    setEnCours(null);
    if (r.etat === "ok") {
      onChange(null);
      toast("Photo d'origine remise pour toute l'équipe");
    } else toast("Erreur d'enregistrement, réessaie");
  };
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-border pt-4">
      <span
        aria-hidden
        className="block h-[50px] w-[80px] shrink-0 rounded-[10px] bg-cover bg-center ring-1 ring-border"
        style={{ backgroundImage: `url("${fond?.net ?? fondVerreNet}")` }}
      />
      <div className="min-w-[12rem] flex-1">
        <p className="text-[14px] font-medium text-foreground">Photo de fond du Verre</p>
        <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">
          La même pour toute l'équipe.
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {fond && (
          <button type="button" onClick={() => void retour()} disabled={enCours !== null} className={BOUTON_PHOTO}>
            {enCours === "retour" && <Spin size={12} />}
            Remettre celle d'origine
          </button>
        )}
        <button type="button" onClick={() => input.current?.click()} disabled={enCours !== null} aria-busy={enCours === "envoi"} className={BOUTON_PHOTO}>
          {enCours === "envoi" && <Spin size={12} />}
          {enCours === "envoi" ? "Préparation…" : "Changer la photo"}
        </button>
        <input
          ref={input}
          type="file"
          accept="image/*"
          className="hidden"
          aria-label="Photo de fond du Verre"
          onChange={(e) => {
            const fichier = e.target.files?.[0];
            e.target.value = "";
            void choisir(fichier);
          }}
        />
      </div>
    </div>
  );
}

function ThemeCard() {
  const { theme, setTheme } = useTheme();
  // Photo du Verre : celle de l'équipe, puis celle qu'on vient de choisir ici (sans attendre la relecture).
  const { data: fondEquipe } = useAppState<FondVerre | null>(fondVerreDe);
  const [fondChoisi, setFondChoisi] = useState<FondVerre | null | undefined>(undefined);
  const fond = fondChoisi !== undefined ? fondChoisi : fondEquipe;
  return (
    <Card anchor="Apparence" title="Thème">
      <div role="radiogroup" aria-label="Thème" className="grid grid-cols-2 gap-3 @md:grid-cols-4">
        {THEME_CHOICES.map((t) => {
          const sel = theme === t.value;
          return (
            <button
              key={t.value}
              type="button"
              role="radio"
              aria-checked={sel}
              onClick={() => setTheme(t.value)}
              className="group flex flex-col items-center gap-2 rounded-[16px] outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <span
                className={cn(
                  "block w-full rounded-[16px] p-[3px] transition-shadow",
                  sel ? "ring-2 ring-primary" : "ring-1 ring-border group-hover:ring-foreground/30",
                )}
              >
                <ThemePreview theme={t.value} photoVerre={fond?.flou} />
              </span>
              <span className={cn("text-[13px]", sel ? "font-medium text-foreground" : "text-muted-foreground")}>{t.label}</span>
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-[12px] leading-snug text-muted-foreground">Clair par défaut, Noir le soir. Verre : un verre fumé posé sur une photo, texte blanc. Auto suit le réglage de l'appareil.</p>
      {theme === "verre" && <PhotoVerre fond={fond} onChange={setFondChoisi} />}
    </Card>
  );
}

/**
 * Pages affichées dans le menu (pour toute l'agence). Une page éteinte est rangée : hors du
 * menu, de la recherche et des raccourcis, sans rien effacer. Un clic la remet.
 */
const PAGE_FAMILIES = NAV.map((f) => ({ ...f, items: f.items.filter((i) => !ALWAYS_SHOWN.includes(i.id)) })).filter((f) => f.items.length > 0);
const PAGE_IDS = PAGE_FAMILIES.flatMap((f) => f.items.map((i) => i.id));
const FIRST_FAMILIES = 2;

function PagesCard() {
  const { data } = useAppState<ViewId[]>(hiddenPagesOf);
  const [local, setLocal] = useState<ViewId[] | null>(null);
  const [all, setAll] = useState(false);
  const parked = local ?? data ?? [];
  const toggle = async (id: ViewId) => {
    // Valeur CIBLE (ce que montre l'écran), tout de suite à l'écran, puis appliquée sur la
    // liste À JOUR et réappliquée si un collègue a écrit entre-temps : son changement reste.
    const shown = parked;
    const hide = !shown.includes(id);
    const apply = (list: ViewId[]) => (hide ? (list.includes(id) ? list : [...list, id]) : list.filter((x) => x !== id));
    const show = (list: ViewId[]) => {
      setLocal(list);
      window.dispatchEvent(new CustomEvent(HIDDEN_PAGES_EVENT, { detail: list }));
    };
    show(apply(shown));
    const r = await updateAppStateKey<ViewId[]>(HIDDEN_PAGES_KEY, (cur) => apply(hiddenPagesOf({ [HIDDEN_PAGES_KEY]: cur })));
    show(r.etat === "ok" ? r.valeur : shown);
    if (r.etat === "erreur") toast("Erreur d'enregistrement, réessaie");
  };
  const { visible, total } = pagesVisibility(PAGE_IDS, parked);
  const families = all ? PAGE_FAMILIES : PAGE_FAMILIES.slice(0, FIRST_FAMILIES);
  const rest = PAGE_FAMILIES.length - FIRST_FAMILIES;
  return (
    <Card
      title="Pages affichées"
      hint="Masque une page du menu pour toute l'équipe. Rien n'est effacé."
      right={<span className="shrink-0 text-[13px] tabular-nums text-muted-foreground">{visible} sur {total} visibles</span>}
    >
      <div className="flex flex-col gap-4">
        {families.map((f) => (
          <div key={f.id}>
            <div className="mb-2 text-[12px] font-medium text-muted-foreground">{f.label}</div>
            <div className="pile-groupee grid grid-cols-1 gap-2 iphone:rounded-none @lg:grid-cols-2 @2xl:grid-cols-3">
              {f.items.map((i) => {
                const shown = !parked.includes(i.id);
                return (
                  <div key={i.id} className="flex h-10 min-w-0 items-center gap-2 rounded-[16px] bg-panel px-3 iphone:h-12 iphone:px-0">
                    <span className={cn("min-w-0 flex-1 truncate text-[13px] iphone:text-[15px]", shown ? "text-foreground" : "text-muted-foreground")}>{i.label}</span>
                    <Toggle checked={shown} onChange={() => void toggle(i.id)} label={shown ? `Ranger ${i.label}` : `Remettre ${i.label} dans le menu`} />
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      {rest > 0 && (
        <button type="button" onClick={() => setAll((v) => !v)} className="mt-4 text-[13px] font-medium text-primary hover:underline">
          {all ? "Afficher moins" : `Afficher les ${rest} autres sections`}
        </button>
      )}
    </Card>
  );
}

/**
 * Assistants IA (Claude, ChatGPT, agents) : adresse du connecteur et marche à suivre,
 * connexions actives de CE compte (coupables en un clic) et journal de ce que
 * l'assistant a consulté ou fait. Un fondateur voit ses connexions dans « Connexions
 * Claude », juste en dessous (avec celles de toute l'agence) : la liste d'ici ne s'affiche
 * alors pas (une info une seule fois par page), sauf tant que la fonction SQL manque.
 */
type Grant = { id: string; client_name: string | null; created_at: string; last_used_at: string | null; agent?: boolean | null };
type McpLog = { id: number; tool: string; ok: boolean; at: string };
const TOOL_LABELS: Record<string, string> = {
  point_du_jour: "Point du jour", rechercher: "Recherche", lister_createurs: "Roster", fiche_createur: "Fiche créateur",
  rechercher_mails: "Recherche de mails", lire_mail: "Lecture d'un mail", lire_brouillon: "Brouillon relu", dm_instagram: "DM Instagram", scouting: "Scouting",
  contacts: "Contacts", pipeline: "Pipeline", collabs: "Collabs", stats_collab: "Stats d'une collab", droits_usage: "Droits d'utilisation", noter_droits: "Droits notés", posts_createur: "Posts des créateurs", planning: "Planning", taches: "Tâches", factures: "Factures", contrats: "Contrats", reversements: "Reversements", a_valider: "File À valider", ecarter_proposition: "Proposition écartée",
  creer_tache: "Tâche créée", noter_journal: "Journal d'agent", journal_agents: "Journal des agents", cocher_tache: "Tâche cochée", creer_evenement: "Rendez-vous ajouté", creer_meet: "Rendez-vous Meet", creer_brouillon_mail: "Brouillon de mail", brouillons_claude: "Brouillons de Claude", supprimer_brouillon: "Brouillon supprimé",
  programmer_envoi: "Envoi programmé", file_envoi: "File d'envoi", annuler_envoi: "Envoi annulé", ne_plus_contacter: "Ne plus contacter",
  ajouter_contact: "Contact ajouté", ajouter_contacts: "Contacts ajoutés", noter_echange_contact: "Échange noté", ajouter_au_scouting: "Ajout au scouting",
  changer_statut_scouting: "Statut de scouting", noter_candidature: "Candidature notée", noter_echange_createur: "Échange avec un créateur", avancer_collab: "Étape de collab",
  lire_donnees: "Lecture des données", creer_element: "Élément créé", modifier_element: "Élément modifié",
  supprimer_element: "Mis à la Corbeille", reglages_app: "Réglages", preparer_facture: "Facture préparée", preparer_devis: "Devis préparé", ouvrir_deal: "Deal ouvert ou avancé", noter_visio: "Résultat d'une visio noté", ranger_ventes: "Pipeline et prix rangés",
  infos_createur: "Infos d'un créateur cherchées", qui_ecrit: "Qui écrit ? cherché", completer_fiche: "Fiche créateur complétée", captures_stats: "Captures de stats cherchées", remplir_mediakit: "Media kit rempli", signer_document: "Document signé",
  envoyer_mail: "Mail envoyé", envoyer_brouillon: "Brouillon envoyé", envoyer_dm: "DM Instagram envoyé",
};
const fmtWhen = (iso: string) => fmtDayTime(iso);

function ClaudePane({ fondateur }: { fondateur: boolean | null }) {
  const [grants, setGrants] = useState<Grant[] | null>(null);
  const [log, setLog] = useState<McpLog[]>([]);
  const [off, setOff] = useState(false); // tables pas encore créées
  // Fondateur : la liste de toute l'agence (Connexions Claude) est-elle lisible ? null = on ne sait pas encore.
  const [toutesLisibles, setToutesLisibles] = useState<boolean | null>(null);
  useEffect(() => {
    if (fondateur !== true) return;
    let actif = true;
    void lireConnexionsClaude().then((r) => {
      if (actif) setToutesLisibles(r.etat === "ok");
    }, () => {
      if (actif) setToutesLisibles(false);
    });
    return () => {
      actif = false;
    };
  }, [fondateur]);
  const listeIci = fondateur === false || (fondateur === true && toutesLisibles === false);
  const [busy, setBusy] = useState<string | null>(null);
  const load = async () => {
    const [g, l] = await Promise.all([
      supabase.from("mcp_grants").select("*").is("revoked_at", null).order("created_at", { ascending: false }),
      supabase.from("mcp_log").select("id, tool, ok, at").order("at", { ascending: false }).limit(15),
    ]);
    if (g.error) {
      setOff(true);
      return;
    }
    setGrants((g.data as Grant[]) ?? []);
    setLog((l.data as McpLog[]) ?? []);
  };
  useEffect(() => {
    void load();
  }, []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(MCP_URL);
      toast("Adresse copiée ✓");
    } catch {
      toast("Copie impossible");
    }
  };
  const cut = async (id: string) => {
    setBusy(id);
    const { error } = await supabase.from("mcp_grants").update({ revoked_at: new Date().toISOString() }).eq("id", id);
    setBusy(null);
    if (error) return toast("Erreur, réessaie");
    toast("Accès coupé ✓");
    void load();
  };
  const lui = useAssistant();
  const muse = grants?.find((g) => g.client_name === "Muse" && secondAgent({ nom: g.client_name, agent: g.agent })) ?? null;
  return (
    <>
      {fondateur && (
        <Card title="Ton assistant" hint={lui.nomme ? undefined : "Donne son prénom et son nom sur Telegram."}>
          <div className="flex items-center gap-3">
            <AlfredMark className="h-10 w-10 rounded-full" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] text-foreground">{lui.nomme ? lui.nom : "Sans prénom"}</span>
              {lui.bot && <span className="block truncate text-[13px] text-muted-foreground">@{lui.bot}</span>}
            </span>
            <button type="button" onClick={reglerAssistant} className="h-11 shrink-0 rounded-full bg-field px-4 text-[15px] text-foreground transition-colors hover:bg-rowhover md:h-9 md:text-[13px]">
              Modifier
            </button>
          </div>
        </Card>
      )}
      {fondateur && grants && (
        <Card title="Muse">
          <CleMuse relie={muse && { dernierUsage: muse.last_used_at }} apres={() => void load()} />
        </Card>
      )}
      <Card anchor="Assistants IA" title="Adresse du connecteur">
        <div className="flex items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded-[14px] bg-field px-3 py-2 text-[12px]">{MCP_URL}</code>
          <button type="button" onClick={() => void copy()} className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border px-3 text-[12px] font-medium hover:bg-rowhover">
            <Copy className="h-3.5 w-3.5" /> Copier
          </button>
        </div>
        <details className="mt-2">
          <summary className="flex cursor-pointer items-center text-[13px] font-medium text-primary">Comment faire</summary>
          <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">
            Chacun relie son assistant avec son propre compte. Il demande ton accord avant d'écrire ou d'envoyer.
          </p>
          <ul className="mt-3 flex flex-col gap-2.5 text-[12px] leading-relaxed text-muted-foreground">
            <li><span className="font-semibold text-foreground">Claude</span> (claude.ai, ordinateur, téléphone) : Paramètres → Connecteurs → « Ajouter un connecteur personnalisé » → nom « TTP Suite », colle l'adresse → « Se connecter » → connecte-toi avec ton compte TTP Suite → « Autoriser ».</li>
            <li><span className="font-semibold text-foreground">ChatGPT</span> (offre Plus, Pro ou Business) : Paramètres → Applications et connecteurs → Paramètres avancés → active le mode développeur, puis « Créer » → nom « TTP Suite », colle l'adresse, authentification OAuth → connecte-toi avec ton compte TTP Suite → « Autoriser ».</li>
            <li><span className="font-semibold text-foreground">Agents sur l'ordinateur</span> (Claude Code, Cursor…) : ajoute un serveur MCP « TTP Suite » de type HTTP avec cette adresse ; la connexion s'ouvre dans le navigateur au premier usage.</li>
          </ul>
        </details>
      </Card>
      {off ? (
        <Card hint="Pas encore activé : une mise à jour est en attente." />
      ) : (
        <>
          {listeIci && <Card title="Connexions actives">
            {grants === null ? (
              <p className="text-[12px] text-muted-foreground">Chargement…</p>
            ) : grants.length === 0 ? (
              <p className="text-[12px] text-muted-foreground">Aucune pour l'instant.</p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {grants.map((g) => (
                  <li key={g.id} className="flex flex-wrap items-center gap-3 rounded-[16px] bg-panel px-3 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-foreground">{g.client_name || "Assistant IA"}</span>
                      <span className="block text-[11px] text-muted-foreground">Depuis le {fmtWhen(g.created_at)}{g.last_used_at ? ` · utilisé le ${fmtWhen(g.last_used_at)}` : ""}</span>
                    </span>
                    <button type="button" onClick={() => void cut(g.id)} disabled={busy === g.id} className="flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border px-3 text-[12px] font-medium text-destructive hover:bg-rowhover disabled:opacity-50">
                      <Unplug className="h-3.5 w-3.5" /> Couper l'accès
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>}
          {log.length > 0 && (
            <Card title="Dernières utilisations">
              <ul className="flex flex-col divide-y divide-border">
                {log.map((l) => (
                  <li key={l.id} className="flex items-center gap-2 py-1.5 text-[12px]">
                    <span className={cn("size-1.5 shrink-0 rounded-full", l.ok ? "bg-signal" : "bg-danger")} />
                    <span className="min-w-0 flex-1 truncate text-foreground">{TOOL_LABELS[l.tool] ?? l.tool}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">{fmtWhen(l.at)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}
    </>
  );
}

/**
 * Connexions Claude (fondateurs) : toutes les connexions du connecteur de l'agence, pas
 * seulement les siennes (enquête du 27/11 : les connexions d'un fondateur n'étaient pas
 * visibles dans l'app des autres). Pour chacune : nom, compte, dates, appels
 * sur 7 jours, case « agent autonome » (verrou de la page Agents) et, pour une connexion
 * d'agent, le seul compte dont la validation compte. Lecture et réglages par les fonctions SQL
 * réservées aux fondateurs (lib/connexionsClaudeDb.ts) ; chaque réglage est noté dans le
 * journal des agents.
 */
function ConnexionsPane() {
  type Lecture = { etat: "chargement" } | { etat: "sql" } | { etat: "erreur" } | { etat: "ok"; liste: ConnexionClaude[] };
  const [lecture, setLecture] = useState<Lecture>({ etat: "chargement" });
  const [fondateurs, setFondateurs] = useState<{ id: string; nom: string }[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [arme, setArme] = useState<string | null>(null); // « Couper l'accès » en deux temps
  const [retrait, setRetrait] = useState<string | null>(null); // décocher « agent » en deux temps (retire le verrou)
  const lire = () => Promise.all([lireConnexionsClaude(), lireFondateurs()]);
  const appliquer = ([r, f]: Awaited<ReturnType<typeof lire>>) => {
    setFondateurs(f);
    setLecture(r.etat === "ok" ? r : r.etat === "sql" ? { etat: "sql" } : { etat: "erreur" });
  };
  const charger = async () => appliquer(await lire());
  useEffect(() => {
    let actif = true;
    void lire().then((x) => {
      if (actif) appliquer(x);
    }, () => setLecture({ etat: "erreur" }));
    return () => {
      actif = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const regler = async (c: ConnexionClaude, reglage: ReglageConnexion, fait: string) => {
    if (busy) return;
    setBusy(c.id);
    const erreur = await reglerConnexionClaude(c.id, reglage);
    setBusy(null);
    setArme(null);
    setRetrait(null);
    if (erreur) return toast(erreur);
    toast(fait);
    void charger();
  };
  if (lecture.etat === "chargement") return <Card anchor="Connexions Claude"><p className="text-[12px] text-muted-foreground">Chargement…</p></Card>;
  if (lecture.etat === "sql") return <Card anchor="Connexions Claude" hint="Pas encore activé : une mise à jour est en attente." />;
  if (lecture.etat === "erreur") return <Card anchor="Connexions Claude" hint="Lecture impossible pour l'instant, réessaie plus tard." />;
  const actives = lecture.liste.filter((c) => !c.coupeeLe);
  const nomFondateur = (n: string) => n.charAt(0).toUpperCase() + n.slice(1);
  const meta = (c: ConnexionClaude) => [
    `Créée le ${fmtDay(c.creeLe)}`,
    c.dernierUsage ? `utilisée le ${fmtDayTime(c.dernierUsage)}` : "jamais utilisée",
    `${c.appels7j.toLocaleString("fr-FR")} appel${c.appels7j > 1 ? "s" : ""} en 7 j`,
  ].join(" · ");
  return (
    <Card anchor="Connexions Claude" title="Connexions de l'agence">
      {actives.length === 0 ? (
        <p className="text-[12px] text-muted-foreground">Aucune.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {actives.map((c) => (
            <li key={c.id} className={cn("rounded-[16px] bg-panel px-3 py-2.5", busy === c.id && "opacity-60")}>
              <div className="flex flex-wrap items-center gap-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium text-foreground">{titreConnexion(c)}</span>
                  <span className="block text-[11px] text-muted-foreground">{meta(c)}</span>
                </span>
                {arme === c.id ? (
                  <span className="flex shrink-0 items-center gap-1.5">
                    <button type="button" onClick={() => setArme(null)} className="flex h-8 items-center rounded-full border border-border px-3 text-[12px] font-medium hover:bg-rowhover">
                      Annuler
                    </button>
                    <button type="button" onClick={() => void regler(c, { couper: true }, "Accès coupé ✓")} disabled={!!busy}
                      className="flex h-8 items-center gap-1.5 rounded-full bg-danger/10 px-3 text-[12px] font-semibold text-dangertext hover:bg-danger/20 disabled:opacity-50">
                      <Unplug className="h-3.5 w-3.5" /> Couper ?
                    </button>
                  </span>
                ) : (
                  <button type="button" onClick={() => setArme(c.id)} disabled={!!busy}
                    className="flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border px-3 text-[12px] font-medium text-destructive hover:bg-rowhover disabled:opacity-50">
                    <Unplug className="h-3.5 w-3.5" /> Couper l'accès
                  </button>
                )}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border pt-2 text-[12px]">
                <span className="flex items-center gap-2 text-foreground">
                  {/* Un second agent (Muse) l'est toujours : le serveur garde le verrou, rien à cocher. */}
                  {!secondAgent(c) && <Toggle checked={c.agent} label={`Agent autonome : ${titreConnexion(c)}`}
                    onChange={(v) => (v ? void regler(c, { agent: true }, "Agent autonome ✓ Ses envois attendent ton accord dans la page Agents") : setRetrait(c.id))} />}
                  Agent autonome
                  <HelpTip title="Agent autonome">
                    <span>Ses envois (brouillons, file d'envoi) et ses actions irréversibles (suppression, facture, versement, réglages) attendent une validation dans la page Agents. Un « oui » écrit ailleurs ne suffit pas.</span>
                    <span>Ses mails déjà dans la file d'envoi sans validation sont annulés au moment de partir, à faire valider puis reprogrammer (sauf ceux programmés avant la mise à jour du connecteur : file_envoi, puis annuler_envoi). Un mail validé part quand l'agent relit sa liste (a_valider).</span>
                    <span>La case vaut pour toute la connexion, conversations comprises. Tout fondateur peut la changer, y compris sur sa propre connexion : seul le journal des agents le note.</span>
                  </HelpTip>
                  {retrait === c.id && (
                    <span className="flex items-center gap-1.5">
                      <button type="button" onClick={() => setRetrait(null)} className="flex h-8 items-center rounded-full border border-border px-3 text-[12px] font-medium hover:bg-rowhover">
                        Annuler
                      </button>
                      <button type="button" onClick={() => void regler(c, { agent: false }, "Agent autonome retiré : plus de validation exigée")} disabled={!!busy}
                        className="flex h-8 items-center rounded-full bg-danger/10 px-3 text-[12px] font-semibold text-dangertext hover:bg-danger/20 disabled:opacity-50">
                        Retirer ?
                      </button>
                    </span>
                  )}
                </span>
                {c.agent && (
                  <span className="flex items-center gap-2 text-muted-foreground">
                    Validé par
                    <select value={c.valideur ?? ""} disabled={!!busy} aria-label={`Qui valide : ${titreConnexion(c)}`}
                      onChange={(e) => {
                        const v = e.target.value || null;
                        const nom = fondateurs.find((f) => f.id === v)?.nom;
                        void regler(c, { valideur: v }, nom ? `Seule la validation de ${nomFondateur(nom)} comptera ✓` : "Tout fondateur peut valider ✓");
                      }}
                      className="h-8 rounded-[14px] bg-field px-2 text-[12px] text-foreground outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50">
                      <option value="">Tout fondateur</option>
                      {fondateurs.map((f) => <option key={f.id} value={f.id}>{nomFondateur(f.nom)}</option>)}
                      {c.valideur && !fondateurs.some((f) => f.id === c.valideur) && <option value={c.valideur}>Compte qui n'est plus fondateur</option>}
                    </select>
                    <HelpTip title="Validé par">
                      <span>La seule personne qui peut valider ses envois et ses actions, dans la page Agents.</span>
                      <span>« Tout fondateur » : n'importe quel fondateur, y compris celui de la connexion.</span>
                      <span>Ce choix protège contre une routine, pas entre fondateurs : tout fondateur peut le changer ou décocher « Agent autonome » en deux clics, y compris sur sa propre connexion (noté dans le journal des agents), et chacun peut recréer une connexion sans la case (elle apparaît alors dans cette liste).</span>
                    </HelpTip>
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Exemple de détail affiché sous le titre dans l'aperçu (fictif). */
const NOTIF_EXEMPLES: Record<string, string> = {
  c_task: "Envoyer le script à la marque avant vendredi",
  c_brief: "Marque Exemple · un Reel de 30 s",
  c_debrief: "Bilan de ta collab avec Marque Exemple",
  c_document: "Contrat Marque Exemple.pdf",
  c_event: "Tournage · jeudi 14 h",
  c_mediakit: "Tes chiffres de décembre sont en ligne",
  c_taskdone: "Ton media kit a été envoyé",
  c_idea: "Une série de vidéos pour janvier",
  c_gift: "Un coffret de Marque Exemple arrive",
  c_invoice: "Facture de décembre",
  c_payout: "Ton versement est parti",
  c_brandpaid: "Marque Exemple a réglé la facture",
};
const notifExemple = (key: string) =>
  NOTIF_EXEMPLES[key] ?? "Touche pour voir le détail";

/**
 * Aperçu d'une notification telle qu'elle s'affiche sur le téléphone (bannière façon
 * iPhone) : icône de l'app, nom, heure, titre en gras, détail dessous.
 */
function NotifPreview({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-[24px] bg-field p-4">
      <div className="mx-auto flex max-w-[400px] items-start gap-3 rounded-[22px] bg-surface p-3 shadow-[0_6px_24px_rgba(0,0,0,0.08)]">
        <img src={`${import.meta.env.BASE_URL}icon-192.png?v=3`} alt="" className="h-9 w-9 shrink-0 rounded-[9px]" />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="truncate text-[13px] font-semibold text-foreground">{title}</span>
            <span className="shrink-0 text-[11px] text-muted-foreground">maintenant</span>
          </div>
          <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-foreground/75">{body}</p>
        </div>
      </div>
      <p className="mt-2.5 text-center text-[11.5px] text-muted-foreground">Aperçu sur le téléphone</p>
    </div>
  );
}

/**
 * Une liste de textes de notifications : l'aperçu en haut montre la ligne qu'on modifie,
 * puis une ligne par notification (nom à gauche, texte à droite).
 */
function NotifTextsList({ fields, texts, onChange, onSave }: { fields: NotifTextField[]; texts: Record<string, string>; onChange: (key: string, v: string) => void; onSave: (key: string) => void }) {
  const [focus, setFocus] = useState(fields[0]?.key ?? "");
  const f = fields.find((x) => x.key === focus) ?? fields[0];
  const titre = ((texts[f.key] ?? "").trim() || f.def).replace(/\{createur\}/g, "Léa");
  return (
    <div className="flex flex-col gap-4">
      <NotifPreview title={titre} body={notifExemple(f.key)} />
      <div className="flex flex-col divide-y divide-border">
        {fields.map((x) => (
          <label
            key={x.key}
            className="grid items-center gap-x-4 gap-y-1.5 py-2.5 @xl/reglages:grid-cols-[minmax(0,220px)_1fr]"
          >
            <span className="text-[13px] text-foreground/80"><TitreChamp>{x.label}</TitreChamp></span>
            <input
              value={texts[x.key] ?? ""}
              onChange={(e) => onChange(x.key, e.target.value)}
              onFocus={() => setFocus(x.key)}
              onBlur={() => onSave(x.key)}
              placeholder={x.def}
              aria-label={x.label}
              className="h-9 w-full rounded-full bg-field px-4 text-[13px] text-foreground outline-none transition-shadow placeholder:text-muted-foreground focus:ring-2 focus:ring-foreground/15"
            />
          </label>
        ))}
      </div>
      {fields.some((x) => x.hint) && <p className="text-[12px] leading-snug text-muted-foreground">{fields.find((x) => x.hint)?.hint}</p>}
    </div>
  );
}

/**
 * Signature de l'agence, posée d'office dans le cadre « Pour TTP Creators » de tous les
 * contrats (lib/agencySignature.ts). Gribouillée à la main ou par l'app.
 */
function SignatureCard() {
  const { data } = useAppState<SignatureData | null>((s) => validSig(s[SIGNATURE_KEY]));
  const [draft, setDraft] = useState<SignatureData | null | undefined>(undefined); // undefined = rien de modifié
  const shown = draft === undefined ? data ?? null : draft;
  const [busy, setBusy] = useState(false);
  // Valeur en base au début de la modification : l'écriture est refusée si elle a changé depuis.
  const base = useRef<unknown>(undefined);
  useEffect(() => {
    if (draft === undefined) base.current = cachedAppStateValue(SIGNATURE_KEY);
  }, [draft, data]);
  const save = async (next: SignatureData | null) => {
    setBusy(true);
    const r = await saveAppStateKeyIf(SIGNATURE_KEY, next ? { ...next, at: new Date().toISOString() } : null, base.current);
    setBusy(false);
    if (r === "erreur") return toast("Erreur, signature non enregistrée");
    setDraft(undefined);
    if (r === "conflit") return; // changée ailleurs : la signature à jour s'affiche
    toast(next ? (next.on === false ? "Signature gardée, mais plus posée sur les contrats" : "Signature enregistrée : elle sera posée sur les contrats ✓") : "Signature retirée");
  };
  const on = shown?.on !== false;
  return (
    <Card anchor="Signature">
      <div className="flex flex-col gap-3">
        <SignaturePad value={shown} onChange={setDraft} />
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setDraft({ ...scribble(Math.floor(Math.random() * 1e9)), on })}
            className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-[12px] font-medium text-foreground transition-colors hover:bg-rowhover">
            <PenLine className="h-3.5 w-3.5 text-primary" /> Gribouiller pour moi
          </button>
          <button type="button" onClick={() => setDraft(null)} disabled={!shown}
            className="rounded-full px-3 py-1.5 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover disabled:opacity-40">
            Effacer
          </button>
          <span className="flex-1" />
          {draft !== undefined && (
            <button type="button" onClick={() => void save(draft)} disabled={busy}
              className="rounded-full bg-primary px-4 py-1.5 text-[12px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50">
              Enregistrer
            </button>
          )}
        </div>
        {shown && (
          <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-border pt-3">
            <span>
              <span className="block text-[13px] font-medium text-foreground">Signer automatiquement les contrats</span>
              <span className="block text-[12px] text-muted-foreground">Désactivé : les contrats sortent avec le cadre vide, à signer à la main.</span>
            </span>
            <input type="checkbox" checked={on} disabled={busy} onChange={(e) => void save({ ...shown, on: e.target.checked })} className="h-4 w-4 accent-[var(--primary)]" />
          </label>
        )}
        <p className="text-[12px] leading-snug text-muted-foreground">Dessine ta signature au doigt. Les anciens contrats gardent la leur.</p>
      </div>
    </Card>
  );
}

export function Parametres() {
  const { data: stored } = useAppState<NotifPrefs>((s: AppState) => (s["notifPrefs"] as NotifPrefs) ?? {});
  const [prefs, setPrefs] = useState<NotifPrefs>({});
  useEffect(() => {
    if (stored) setPrefs(stored);
  }, [stored]);

  // « Mail du soir » : caché tant que la base n'a pas son réglage (sql/2026-12-29-mail-du-soir.sql).
  const [mailDuSoirPret, setMailDuSoirPret] = useState(false);
  useEffect(() => {
    let la = true;
    void reglageCreateurPret("mail_du_soir").then((ok) => la && setMailDuSoirPret(ok));
    return () => {
      la = false;
    };
  }, []);

  const setPref = async (key: keyof NotifPrefs, value: boolean) => {
    // Cette préférence seulement (écriture par entrée) : une autre, changée sur un autre
    // appareil au même moment, n'est pas effacée.
    setPrefs((p) => ({ ...p, [key]: value }));
    const ok = await mergeAppStateKey("notifPrefs", { [key]: value });
    if (!ok) toast("Erreur d'enregistrement, réessaie");
  };

  // Textes personnalisables des notifications (blob agence `notifTexts`).
  const { data: storedTexts } = useAppState<Record<string, string>>((s: AppState) => (s["notifTexts"] as Record<string, string>) ?? {});
  const [texts, setTexts] = useState<Record<string, string>>({});
  // Champs en cours de saisie : le tick live ne doit pas écraser ce qui est tapé.
  const dirtyTexts = useRef<Set<string>>(new Set());
  const mergeTexts = (stored: Record<string, string>, prev: Record<string, string>) => {
    const next = { ...stored };
    for (const k of dirtyTexts.current) next[k] = prev[k] ?? "";
    return next;
  };
  useEffect(() => {
    if (storedTexts) setTexts((prev) => mergeTexts(storedTexts, prev));
  }, [storedTexts]);
  const editText = (key: string, v: string) => {
    dirtyTexts.current.add(key);
    setTexts((t) => ({ ...t, [key]: v }));
  };
  const saveText = async (key: string, value: string) => {
    // Ce texte seulement (écriture par entrée) : un autre, changé ailleurs au même moment,
    // n'est pas effacé. Vide = revient au texte par défaut.
    const v = value.trim();
    const ok = await mergeAppStateKey("notifTexts", v ? { [key]: v } : {}, v ? [] : [key]);
    if (!ok) {
      toast("Erreur d'enregistrement, réessaie"); // saisie conservée (toujours « dirty »)
      return;
    }
    dirtyTexts.current.delete(key);
    const next = { ...(storedTexts ?? {}) };
    if (v) next[key] = v;
    else delete next[key];
    setTexts((prev) => mergeTexts(next, prev));
  };

  // Prospection (blob agence `prospectSettings`) : rythme de relance + mode WhatsApp.
  const { data: storedProspect } = useAppState<ProspectSettings>((s: AppState) => (s["prospectSettings"] as ProspectSettings) ?? {});
  const [prospect, setProspect] = useState<ProspectSettings>({});
  const [relanceInput, setRelanceInput] = useState<string>("");
  const relanceDirty = useRef(false); // saisie en cours → pas de resync live
  useEffect(() => {
    if (storedProspect) {
      setProspect(storedProspect);
      if (!relanceDirty.current) setRelanceInput(storedProspect.relanceDays ? String(storedProspect.relanceDays) : "");
    }
  }, [storedProspect]);
  const saveProspect = async (patch: Partial<ProspectSettings>) => {
    // Appliqué sur la version À JOUR, réappliqué si un autre poste a écrit entre-temps ;
    // un champ mis à undefined est retiré.
    const r = await updateAppStateKey<ProspectSettings>("prospectSettings", (cur) => ({ ...((cur as ProspectSettings | undefined) ?? {}), ...patch }));
    if (r.etat === "ok") setProspect(r.valeur);
    else if (r.etat === "erreur") toast("Erreur d'enregistrement, réessaie");
  };
  const saveRelanceDays = () => {
    relanceDirty.current = false;
    const n = Math.round(Number(relanceInput));
    if (!relanceInput.trim() || !Number.isFinite(n) || n < 1) {
      setRelanceInput("");
      void saveProspect({ relanceDays: undefined });
      return;
    }
    const clamped = Math.min(365, Math.max(1, n));
    setRelanceInput(String(clamped));
    void saveProspect({ relanceDays: clamped });
  };
  const waMode: WaMode = prospect.waMode === "web" ? "web" : "app";

  // Notifications push de CET appareil
  const { state, busy, enable, disable, sendTest } = usePush();
  const [testing, setTesting] = useState(false);
  const runTest = async () => {
    if (testing) return;
    setTesting(true);
    try {
      const r = await sendTest();
      if (!r.ok) toast(`Échec de l'appel${r.detail ? ` : ${r.detail}` : ""}`);
      else if (r.total === 0) toast("Aucun appareil abonné : active d'abord ci-dessus");
      else if (r.sent === 0) toast(`Envoi refusé${r.detail ? ` : ${r.detail}` : ""}`);
      else toast(`Notification test envoyée (${r.sent}) ✓`);
    } finally {
      setTesting(false);
    }
  };

  // ── Navigation des réglages : onglet « dossier » par groupe (mémorisé), recherche ──
  // Premier affichage après la refonte : l'onglet de l'entrée qu'on avait ouverte.
  const [tab, setTab] = useStickyState<string>("parametres:onglet", TAB_IDS, () => {
    const id = readSticky<string>("parametres:entree", ENTRY_IDS, "apparence");
    return settingsTarget(ENTRIES, id)?.tab ?? TAB_IDS[0];
  });
  const [query, setQuery] = useState("");
  const [pendingAnchor, setPendingAnchor] = useState<string | null>(null);
  // App iPhone : comme dans Réglages, une liste, puis chaque réglage dans sa page.
  const natif = estMiseEnPageIphone();
  const [ouverte, setOuverte] = useState<string | null>(null);
  const haut = useRef<HTMLDivElement>(null);
  // Entrées réservées aux fondateurs (Connexions Claude) : cachées aux autres comptes.
  const founderEtat = useIsFounder();
  const founder = founderEtat === true;
  const entries = useMemo(() => (founder ? ENTRIES : ENTRIES.filter((e) => !FONDATEURS_SEULEMENT.includes(e.id))), [founder]);
  const hits = useMemo(() => searchSettings(entries, query), [entries, query]);
  const groups = useMemo(() => groupHits(hits), [hits]);

  // Ouvre une entrée (et une carte) : bascule sur l'onglet de son groupe puis défile jusqu'à elle.
  const openEntry = (id: string, sectionTitle?: string | null) => {
    const t = settingsTarget(entries, id, sectionTitle);
    if (!t) return;
    glisser(natif ? "avant" : null, () => {
      setTab(t.tab);
      setOuverte(id);
      setPendingAnchor(natif && !sectionTitle ? null : t.anchor);
      setQuery("");
    });
  };

  // Cible venue d'ailleurs : sous-page de nav (select("parametres", "signature")) ou ancre #reglage-….
  const navSub = useNavSub();
  useEffect(() => {
    const target = navSub ?? (typeof window !== "undefined" && window.location.hash.startsWith("#reglage-") ? window.location.hash : null);
    const t = settingsTargetFor(entries, target);
    if (!t) return;
    setTab(t.tab);
    setOuverte(entryForTarget(entries, target)?.id ?? null);
    setPendingAnchor(t.anchor);
  }, [navSub, setTab, entries]);
  const entreeOuverte = natif && !query.trim() ? entries.find((e) => e.id === ouverte) : undefined;
  useEdgeSwipeBack(haut, entreeOuverte ? () => setOuverte(null) : null, natif);

  // Carte ou bloc visé (résultat de recherche, ancre) : défile jusqu'à lui une fois l'onglet rendu.
  useEffect(() => {
    if (!pendingAnchor) return;
    const el = document.getElementById(pendingAnchor);
    if (el) el.scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
    setPendingAnchor(null);
  }, [pendingAnchor, tab]);

  const paneFor = (id: string) => {
    switch (id) {
      case "apparence":
        return (
          <>
            <ThemeCard />
            <Card title="Couleur" right={<HelpTip title="Couleur" align="end">Celle des boutons, des liens et de la sélection. Elle reste sur cet appareil, comme le thème. Les couleurs qui disent un état ne changent pas : vert pour payé, rouge pour un retard.</HelpTip>}>
              <ChoixCouleur />
            </Card>
            <PagesCard />
          </>
        );
      case "signature":
        return <SignatureCard />;
      case "prospection":
        return (
          <Card anchor="Prospection">
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-medium text-foreground">Rythme de recontact</div>
                  <div className="text-[12px] leading-snug text-muted-foreground">
                    Un contact repasse « à relancer » quand le dernier échange (prise de contact ou réponse) date de ce nombre de jours.
                  </div>
                </div>
                <label className="flex shrink-0 items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={relanceInput}
                    onChange={(e) => {
                      relanceDirty.current = true;
                      setRelanceInput(e.target.value);
                    }}
                    onBlur={saveRelanceDays}
                    placeholder={String(RELANCE_DAYS)}
                    aria-label="Rythme de recontact en jours"
                    className="h-9 w-20 rounded-[14px] bg-field px-3 text-center text-[13px] tabular-nums text-foreground outline-none focus:ring-2 focus:ring-primary/30"
                  />
                  <span className="text-[12px] text-muted-foreground">jours</span>
                </label>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-medium text-foreground">Ouverture WhatsApp</div>
                  <div className="text-[12px] leading-snug text-muted-foreground">
                    Choisis « WhatsApp Web » si ton numéro pro est connecté sur cet ordinateur, sinon « Application ».
                  </div>
                </div>
                <Tabs
                  size="sm"
                  className="shrink-0"
                  label="Ouverture WhatsApp"
                  items={[
                    { value: "app", label: "Application" },
                    { value: "web", label: "WhatsApp Web" },
                  ]}
                  value={waMode}
                  onValueChange={(v) => void saveProspect({ waMode: v as WaMode })}
                />
              </div>
            </div>
          </Card>
        );
      case "claude":
        return <ClaudePane fondateur={founderEtat} />;
      case "connexions":
        return <ConnexionsPane />;
      case "freelances":
        return <FreelancesReglages />;
      case "appareil":
        return (
          <>
          <Card anchor="Cet appareil">
            {state === "enabled" ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-[13px] font-medium text-signaltext">
                  <BellRing className="h-4 w-4" /> Notifications activées
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={runTest}
                    disabled={testing}
                    className="rounded-full border border-border px-3 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground disabled:opacity-50"
                  >
                    {testing ? "Envoi…" : "Envoyer un test"}
                  </button>
                  <button
                    type="button"
                    onClick={disable}
                    disabled={busy}
                    className="rounded-full border border-border px-3 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground disabled:opacity-50"
                  >
                    Désactiver
                  </button>
                </div>
              </div>
            ) : state === "dans-app" ? (
              <p className="text-[13px] leading-relaxed text-muted-foreground">Les notifications arrivent dans l'app iPhone.</p>
            ) : state === "needs-install" ? (
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                Sur iPhone : ouvre l'app depuis son <span className="font-medium text-foreground">icône sur l'écran d'accueil</span> pour
                pouvoir activer les notifications (Partager → Ajouter à l'écran d'accueil si ce n'est pas fait).
              </p>
            ) : state === "denied" ? (
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                Notifications bloquées pour cette app. Autorise-les dans les réglages de l'appareil (Réglages → Notifications → TTP Suite).
              </p>
            ) : state === "unsupported" ? (
              <p className="text-[13px] leading-relaxed text-muted-foreground">{roleDemo() ? "La démo n'envoie pas de notifications." : estAppNative() ? "Notifications indisponibles pour l'instant." : "Ce navigateur ne prend pas en charge les notifications push."}</p>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  const ok = await enable();
                  if (!ok && notifsAutorisees()) toast("Activation échouée, réessaie");
                }}
                disabled={busy}
                className="flex items-center gap-2 rounded-full bg-primary px-4 py-2.5 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <BellRing className="h-3.5 w-3.5" /> {busy ? "Activation…" : "Activer sur cet appareil"}
              </button>
            )}
          </Card>
          <VibrationsCard />
          </>
        );
      case "resumes":
        return (
          <>
            <Card title="Résumé du matin" hint="Chaque matin à 8 h, seulement s'il y a quelque chose.">
              <PrefRow label="Évènements du jour" hint="Tes rendez-vous du Planning prévus aujourd'hui." checked={on(prefs.digestEvents)} onChange={(v) => setPref("digestEvents", v)} />
              <PrefRow label="Tâches & briefs à échéance" hint="Ceux qui tombent aujourd'hui ou déjà en retard." checked={on(prefs.digestTasks)} onChange={(v) => setPref("digestTasks", v)} />
              <PrefRow label="Contenus attendus" hint="Un créateur doit rendre un contenu aujourd'hui et n'a rien envoyé." checked={on(prefs.digestLivraisons)} onChange={(v) => setPref("digestLivraisons", v)} />
              <PrefRow
                label="Envois de ton agent à valider"
                hint="Une fois par jour, à celui qui valide les envois d'un agent."
                checked={on(prefs.digestEnvois)}
                onChange={(v) => setPref("digestEnvois", v)}
              />
              <PrefRow label="Contrats à surveiller" hint="Contrats qui se terminent dans moins de 60 jours (ou expirés)." checked={on(prefs.digestContracts)} onChange={(v) => setPref("digestContracts", v)} />
              <PrefRow label="Factures en retard" hint="Les factures passées en statut « retard »." checked={on(prefs.digestInvoices)} onChange={(v) => setPref("digestInvoices", v)} />
              <PrefRow label="RDV de demain" hint="Un rappel la veille des rendez-vous prévus le lendemain." checked={on(prefs.digestRdvTomorrow)} onChange={(v) => setPref("digestRdvTomorrow", v)} />
              <PrefRow
                label="Reversements à faire"
                hint="Les créateurs à payer."
                checked={on(prefs.digestPayouts)}
                onChange={(v) => setPref("digestPayouts", v)}
              />
              <PrefRow
                label="Anniversaires créateurs"
                hint="La veille et le jour même, si sa date de naissance est sur sa fiche."
                checked={on(prefs.digestBirthdays)}
                onChange={(v) => setPref("digestBirthdays", v)}
              />
              <PrefRow label="Récap mensuel (1er du mois)" hint="Le 1er de chaque mois : CA facturé et encaissé du mois précédent." checked={on(prefs.digestMonthly)} onChange={(v) => setPref("digestMonthly", v)} />
            </Card>
            <Card title="Point de mi-journée" hint="Chaque jour à 14h, un rappel de ce qu'il reste à traiter (coupe la journée en deux).">
              <PrefRow label="Rappel de 14h" hint="Tâches & briefs encore à faire aujourd'hui, et évènements du jour." checked={on(prefs.digestAfternoon)} onChange={(v) => setPref("digestAfternoon", v)} />
            </Card>
            <Card title="Résumé de la semaine" hint="Chaque lundi à 8h, un aperçu des tâches et évènements de la semaine à venir.">
              <PrefRow label="Résumé du lundi" hint="Tâches, briefs et évènements prévus du lundi au dimanche." checked={on(prefs.digestWeekly)} onChange={(v) => setPref("digestWeekly", v)} />
            </Card>
            <Card title="Carte du vendredi" hint="Chaque vendredi à 17 h, chaque créateur voit ce que l'agence a fait pour lui. Jamais de montant.">
              <PrefRow label="Notification aux créateurs" hint="Visible sur leur Accueil du vendredi au dimanche." checked={on(prefs.pushCarteVendredi)} onChange={(v) => setPref("pushCarteVendredi", v)} />
            </Card>
            <Card title="Rappels du matin aux créateurs" hint="Chaque matin à 8 h, un seul rappel par créateur : le plus urgent. Jamais de montant.">
              <PrefRow label="Rappels aux créateurs" hint="Chaque créateur peut aussi les couper dans ses réglages." checked={on(prefs.pushRappelsCreateurs)} onChange={(v) => setPref("pushRappelsCreateurs", v)} />
            </Card>
            {mailDuSoirPret && (
            <Card title="Mail du soir aux créateurs" hint="À 18 h, pour ceux que les notifications n'atteignent pas : ce qu'il y a de nouveau et ce qu'ils doivent rendre demain. Jamais de montant.">
              <PrefRow label="Mail aux créateurs" hint="Un seul par jour. Chaque créateur peut aussi le couper dans ses réglages." checked={on(prefs.mailDuSoir)} onChange={(v) => setPref("mailDuSoir", v)} />
            </Card>
            )}
            <Card title="Données créateurs à jour" hint="Chaque jour à 9 h, tant qu'il manque des chiffres.">
              <PrefRow
                label="Rappel mensuel des données"
                hint="Les créateurs dont les chiffres du mois manquent encore."
                checked={on(prefs.digestStats)}
                onChange={(v) => setPref("digestStats", v)}
              />
            </Card>
            <BackupCard />
            <SauvegardeSemaineCard />
            <CopieFichiersCard />
            {!estAppNative() && <WidgetCard />}
            <RdvCard />
          </>
        );
      case "activite":
        return (
          <>
            <Card title="Équipe agence" hint="Les mêmes réglages pour toute l'équipe. Tout est noté dans Activité.">
              <TeamNameField />
              <div className="pt-3">
                <PrefRow
                  label="Notification quand un collègue agit"
                  hint="Quand quelqu'un de l'équipe ajoute, termine ou supprime quelque chose."
                  checked={on(prefs.pushTeamActivity)}
                  onChange={(v) => setPref("pushTeamActivity", v)}
                />
                <PrefRow label="Afficher dans la cloche" hint="Les actions des autres des 3 derniers jours, filtre « Équipe »." checked={on(prefs.bellTeamActivity)} onChange={(v) => setPref("bellTeamActivity", v)} />
              </div>
            </Card>
            <Card title="Activité des créateurs" hint="Quand un créateur ajoute une tâche, une idée ou un évènement depuis son espace.">
              <PrefRow label="Media kits ouverts la veille, dans la cloche" hint="Une fois par jour au plus. On ne sait pas qui a ouvert." checked={on(prefs.bellMediakits)} onChange={(v) => setPref("bellMediakits", v)} />
              <PrefRow label="Notification immédiate sur le téléphone" hint="Un push dès qu'un créateur ajoute quelque chose." checked={on(prefs.pushCreatorActivity)} onChange={(v) => setPref("pushCreatorActivity", v)} />
              <PrefRow label="Aussi quand il écrit sur une tâche ou une idée" hint="Quand un créateur touche à une tâche." checked={on(prefs.pushCreatorUpdates)} onChange={(v) => setPref("pushCreatorUpdates", v)} />
              <PrefRow label="Afficher dans la cloche" hint="L'activité des 7 derniers jours en haut des notifications de l'app." checked={on(prefs.bellCreatorActivity)} onChange={(v) => setPref("bellCreatorActivity", v)} />
            </Card>
            <CreateursPrevenusCard />
            <Card title="Mails" hint="Quand un mail arrive sur la boîte de l'agence (Gmail connecté).">
              <PrefRow label="Notification sur le téléphone" hint="Dès qu'un mail arrive. Regroupés s'il y en a plus de 3." checked={on(prefs.emailReceivedPush)} onChange={(v) => setPref("emailReceivedPush", v)} />
              <PrefRow label="Afficher dans la cloche" hint="Les nouveaux mails en haut des notifications de l'app." checked={on(prefs.emailReceivedBell)} onChange={(v) => setPref("emailReceivedBell", v)} />
              <PrefRow label="Créer les tâches toutes seules" hint="Quand une marque demande quelque chose par mail, la tâche se crée toute seule." checked={on(prefs.mailTasks)} onChange={(v) => setPref("mailTasks", v)} />
            </Card>
            <Card title="DM Instagram" hint="Quand quelqu'un écrit au compte Instagram de l'agence.">
              <PrefRow label="Notification sur le téléphone" hint="Dès qu'un message Instagram arrive. Regroupés s'il y en a plus de 3." checked={on(prefs.dmReceivedPush)} onChange={(v) => setPref("dmReceivedPush", v)} />
            </Card>
            <Card title="Alertes techniques" hint="Quand l'app a un bug, chez toi ou chez quelqu'un d'autre.">
              <PrefRow label="Notification en cas de bug" hint="Un seul avertissement par bug, détails dans Diagnostic." checked={on(prefs.pushErrors)} onChange={(v) => setPref("pushErrors", v)} />
            </Card>
          </>
        );
      case "textes":
        return (
          <>
            <Card anchor="Textes des notifications" title="Ce que reçoit un créateur" hint="Quand tu agis.">
              <NotifTextsList fields={NOTIF_TEXTS_CREATOR} texts={texts} onChange={editText} onSave={(k) => saveText(k, texts[k] ?? "")} />
            </Card>
            <Card title="Ce que tu reçois" hint="Quand un créateur agit.">
              <NotifTextsList fields={NOTIF_TEXTS_AGENCY} texts={texts} onChange={editText} onSave={(k) => saveText(k, texts[k] ?? "")} />
            </Card>
          </>
        );
      case "compte":
        return (
          <Card anchor="Compte">
            <div className="mb-4 border-b border-border pb-4">
              <PasswordSettings />
            </div>
            <div className="mb-4 border-b border-border pb-4">
              <DoubleAuthSettings />
            </div>
            <button
              type="button"
              onClick={() => void seDeconnecter()}
              className="flex w-full items-center justify-center gap-2 rounded-full border border-border bg-surface px-4 py-2.5 text-[13px] font-medium text-destructive transition-colors hover:bg-rowhover"
            >
              <LogOut className="h-3.5 w-3.5" /> Se déconnecter
            </button>
          </Card>
        );
      default:
        return null;
    }
  };

  return (
    <div ref={haut} className="@container/reglages">
      <RetourFiche label="Paramètres" ouvert={!!entreeOuverte} onClick={() => setOuverte(null)} />
      <div className="page-head mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <h1 style={longueurTitre("Paramètres")} className="page-title text-[34px] font-normal leading-[1.05] tracking-title text-foreground md:text-title">Paramètres</h1>
        <div className="relative w-full @2xl/reglages:w-72">
          <Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setQuery("");
              if (e.key === "Enter") {
                const h = bestHit(hits);
                if (h) openEntry(h.entry.id, h.section?.title);
              }
            }}
            placeholder="Chercher un réglage"
            aria-label="Chercher un réglage"
            className="h-9 w-full rounded-[14px] bg-field pl-8 pr-8 text-[13px] text-foreground outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-primary/30 [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button type="button" onClick={() => setQuery("")} aria-label="Effacer la recherche" className="absolute right-1.5 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-rowhover">
              <X className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Résultats de la recherche : un clic ouvre l'onglet du réglage et défile jusqu'à lui. */}
      {query.trim() && (
        <nav aria-label="Résultats de la recherche" className="mb-6 flex flex-col gap-4">
          {groups.length === 0 && <p className="px-1 text-[13px] text-muted-foreground">Aucun réglage ne correspond.</p>}
          {groups.map((g) => (
            <div key={g.group}>
              <div className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">{g.group}</div>
              <div className="flex flex-col overflow-hidden rounded-xl bg-surface">
                {g.hits.map(({ entry, section }) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => openEntry(entry.id, section?.title)}
                    className="relative flex min-h-[46px] w-full items-center gap-3 py-2 pl-3.5 pr-3 text-left transition-colors after:absolute after:bottom-0 after:left-[56px] after:right-0 after:h-px after:bg-border/70 last:after:hidden hover:bg-rowhover"
                  >
                    <EntryIcon entry={entry} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] text-foreground">{entry.label}</span>
                      {section && section.title !== entry.label && <span className="block truncate text-[12px] text-muted-foreground">{section.title}</span>}
                    </span>
                    <ChevronRight aria-hidden className="size-[18px] shrink-0 text-faint" strokeWidth={2.2} />
                  </button>
                ))}
              </div>
            </div>
          ))}
        </nav>
      )}

      {/* Un onglet « dossier » par groupe (comme Agents) : ses entrées les unes sous les autres. */}
      {natif ? (
        entreeOuverte ? (
          <section id={entryAnchor(entreeOuverte.id)} aria-label={entreeOuverte.label}>
            <h2 style={longueurTitre(entreeOuverte.label)} className="page-title text-[28px] leading-tight text-foreground">{entreeOuverte.label}</h2>
            <p className="mt-2 text-[13px] leading-snug text-muted-foreground">{entreeOuverte.hint}</p>
            <div className="@container mt-5 flex flex-col gap-4">{paneFor(entreeOuverte.id)}</div>
          </section>
        ) : !query.trim() && (
          /* Des groupes séparés par du vide, sans titre : on lit les lignes, comme dans WhatsApp (Marc, 31 déc. 2026). */
          <div className="flex flex-col gap-7">
            {groupHits(searchSettings(entries, "")).map((g) => (
              <section key={g.group} aria-label={g.group}>
                <div className="lignes iphone:[--retrait:60px]">
                  {g.hits.map(({ entry }) => (
                    <div key={entry.id}>
                    <button type="button" data-haptic="nav" onClick={() => openEntry(entry.id)} className="flex min-h-[52px]! w-full items-center gap-3.5 pl-4 pr-3.5 text-left transition-colors active:bg-muted">
                      <IconeLigne icon={entry.icon} />
                      <span className="min-w-0 flex-1 truncate text-[16px] text-foreground">{entry.label}</span>
                      <ChevronRight aria-hidden className="h-[18px] w-[18px] shrink-0 text-faint" strokeWidth={2} />
                    </button>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )
      ) : <FolderTabs label="Rubriques des réglages" items={TABS} value={tab} onValueChange={setTab}>
        <div className="@container mx-auto flex w-full max-w-3xl flex-col gap-10 py-1">
          {entriesOfTab(entries, tab).map((entry) => (
            <section key={entry.id} id={entryAnchor(entry.id)} aria-label={entry.label} className="scroll-mt-6">
              <div className="flex items-start gap-3">
                <EntryIcon entry={entry} />
                <div className="min-w-0">
                  <h2 className="text-[20px] font-semibold leading-tight tracking-[-0.02em] text-foreground">{entry.label}</h2>
                  <p className="mt-1 text-[14px] leading-snug text-muted-foreground">{entry.hint}</p>
                </div>
              </div>
              <div className="mt-5 flex flex-col gap-4">{paneFor(entry.id)}</div>
            </section>
          ))}
        </div>
      </FolderTabs>}
    </div>
  );
}

import { askConfirm } from "@/components/ui/action-menu";
import { fmtDay, fmtDayTime } from "@/lib/dates";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { SIGNATURE_KEY, scribble, validSig, type SignatureData } from "@/lib/agencySignature";
import { SignaturePad } from "@/components/signature-pad";
import { PasswordSettings } from "@/components/password-form";
import { DoubleAuthSettings } from "@/components/double-auth";
import {
  BellRing, Smartphone, Sunrise, History, LogOut, Palette, MessageCircle, Bot, Copy, Unplug, PenLine, Sparkles,
  Search, ChevronRight, ChevronDown, X, KeyRound, Users, type LucideIcon,
} from "@/components/icons";
import { useIsFounder } from "@/lib/useFounder";
import { FreelancesReglages } from "@/components/freelances-reglages";
import { lireConnexionsClaude, lireFondateurs, reglerConnexionClaude, type ReglageConnexion } from "@/lib/connexionsClaudeDb";
import { titreConnexion, type ConnexionClaude } from "../../supabase/functions/_shared/connexionsClaude.ts";
import { HelpTip } from "@/components/ui/help-tip";
import { supabase, SUPABASE_URL, SUPABASE_KEY } from "@/lib/supabase";
import { useTheme } from "@/lib/theme";
import { ACCENT_PRESETS, ACCENT_GRADIENTS, getAccent, setAccent, isHex, parseGradient, THEME_CHOICES, type ThemeChoice } from "@/lib/accent";
import { NOTIF_TEXTS_CREATOR, NOTIF_TEXTS_AGENCY, type NotifTextField } from "@/lib/notifTexts";
import { useAppState, saveAppStateKeyIf, updateAppStateKey, mergeAppStateKey, cachedAppStateValue, refreshAppState, type AppState } from "@/lib/appState";
import { BACKUP_STATUS_KEY, backupStatusLine, latestStatus } from "../../supabase/functions/_shared/backupStatus.ts";
import { SAUVEGARDE_SEMAINE_KEY, ligneEtatSemaine, nomFichierSemaine } from "../../supabase/functions/_shared/sauvegardeLisible.ts";
import { WIDGET_KEY, sha256Hex, widgetKeyOf } from "../../supabase/functions/_shared/widget.ts";
import { SCRIPTABLE_APP_STORE, nouvelleCle, widgetScript } from "@/lib/widgetScript";
import { haptic, hapticsEnabled, setHapticsEnabled } from "@/lib/haptics";
import { RDV_KEY, RDV_URL, lireRdv, type Plage, type RdvConfig } from "../../supabase/functions/_shared/rdv.ts";
import { RELANCE_DAYS, type ProspectSettings, type WaMode } from "@/lib/touches";
import { usePush } from "@/lib/push";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { Tabs } from "@/components/ui/animated-tabs";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { myDisplayName, saveMyDisplayName } from "@/lib/team";
import { NAV, type ViewId } from "@/lib/nav";
import { ALWAYS_SHOWN, HIDDEN_PAGES_EVENT, HIDDEN_PAGES_KEY, hiddenPagesOf } from "@/lib/hiddenPages";
import { TONE_SOLID } from "@/lib/statusTone";
import { readSticky, useStickyState } from "@/lib/useStickyState";
import { FolderTabs } from "@/components/ui/folder-tabs";
import { FOLDER_PAGES, FOLDER_TONES, TONE_LABEL, TONE_VAR, pageDefaultTones, resolveTabTones, type FolderTone } from "@/lib/folderTabs";
import { resetPageTones, saveFrameColor, saveTabTone, useFolderFrames, useFolderTones } from "@/lib/useFolderTones";
import { ALL_FRAMES, FRAME_PRESETS, frameColorFor } from "@/lib/folderTabs";
import { useNavSub } from "@/lib/navSub";
import { bestHit, entriesOfTab, entryAnchor, groupHits, pagesVisibility, searchSettings, sectionAnchor, settingsTabs, settingsTarget, settingsTargetFor, type SettingsEntry } from "@/lib/settingsSearch";
import { couper } from "../../supabase/functions/_shared/texteSur.ts";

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
const INK_TILE = "bg-foreground text-background";
const ENTRIES: Entry[] = [
  {
    id: "apparence", label: "Apparence", group: "Général", icon: Palette, tile: "bg-primary text-primary-foreground",
    hint: "Thème et couleur de cet appareil. Pages du menu et couleurs des classeurs de toute l'équipe.",
    keywords: ["thème", "look", "couleur", "classeur"],
    sections: [
      { title: "Apparence", keywords: ["thème", "studio", "clair", "verre", "noir", "sombre", "auto", "mode nuit"] },
      { title: "Couleur d'accent", keywords: ["couleur", "accent", "dégradé", "boutons"] },
      { title: "Pages affichées", keywords: ["menu", "masquer", "ranger", "cacher", "pages"] },
      { title: "Couleurs des classeurs", keywords: ["couleur", "onglet", "onglets", "classeur", "classeurs", "intercalaire", "dossier"] },
    ],
  },
  {
    id: "signature", label: "Signature", group: "Général", icon: PenLine, tile: INK_TILE,
    hint: "Posée d'office dans le cadre « Pour TTP Creators » de tous les contrats. Le cadre du créateur ou de la marque reste vide.",
    sections: [{ title: "Signature", keywords: ["contrat", "signer", "gribouiller"] }],
  },
  {
    id: "prospection", label: "Prospection", group: "Prospection et IA", icon: MessageCircle, tile: TONE_SOLID.ok,
    hint: "Le rythme des relances (page À contacter) et la façon d'ouvrir WhatsApp.",
    sections: [{ title: "Prospection", keywords: ["relance", "recontact", "rythme", "jours", "whatsapp"] }],
  },
  {
    id: "claude", label: "Assistants IA", group: "Prospection et IA", icon: Bot, tile: TONE_SOLID.wait,
    hint: "Branche TTP Suite sur ton assistant IA (Claude, ChatGPT, agents) avec ton propre compte : il lit tes données et agit avec ton accord.",
    sections: [{ title: "Assistants IA", keywords: ["claude", "chatgpt", "openai", "connecteur", "assistant", "ia", "agent", "mcp", "accès", "connexion"] }],
  },
  {
    // Fondateurs seulement (FONDATEURS_SEULEMENT) : toutes les connexions de l'agence.
    id: "connexions", label: "Connexions Claude", group: "Prospection et IA", icon: KeyRound, tile: INK_TILE,
    hint: "Toutes les connexions Claude de l'agence : qui, depuis quand, dernier usage. Coupe une connexion ou marque-la « agent autonome ».",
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
    hint: "Les notifications groupées du matin, de 14h, du lundi, et le rappel des données créateurs.",
    keywords: ["résumé", "digest"],
    sections: [
      { title: "Résumé du matin", keywords: ["8h", "évènements", "tâches", "briefs", "contrats", "factures", "rdv", "reversements", "anniversaires", "récap mensuel"] },
      { title: "Point de mi-journée", keywords: ["14h", "après-midi", "rappel"] },
      { title: "Résumé de la semaine", keywords: ["lundi", "semaine"] },
      { title: "Rappels du matin aux créateurs", keywords: ["rappel", "créateurs", "rendu", "brief", "stats", "notification"] },
      { title: "Données créateurs à jour", keywords: ["stats", "roster", "mensuel", "abonnés"] },
      { title: "Sauvegarde mensuelle", keywords: ["sauvegarde", "backup", "csv", "export", "media kit", "crash"] },
      { title: "Sauvegarde de la semaine", keywords: ["sauvegarde", "excel", "xlsx", "lundi", "drive", "créateurs", "collabs", "factures", "export"] },
      { title: "Rendez-vous (page publique)", keywords: ["rendez-vous", "rdv", "visio", "calendly", "réserver", "demi-journée", "agenda"] },
      { title: "Widget iPhone", keywords: ["widget", "iphone", "écran d'accueil", "scriptable", "écran verrouillé", "mails"] },
    ],
  },
  {
    id: "activite", label: "Activité et alertes", group: "Notifications", icon: History, tile: TONE_SOLID.ok,
    hint: "Ce que font l'équipe et les créateurs, les emails reçus et les bugs.",
    sections: [
      { title: "Équipe agence", keywords: ["prénom", "collègue", "équipe", "cloche"] },
      { title: "Activité des créateurs", keywords: ["créateur", "cloche"] },
      { title: "Emails", keywords: ["mail", "gmail", "boîte"] },
      { title: "Alertes techniques", keywords: ["bug", "erreur", "diagnostic"] },
    ],
  },
  {
    id: "textes", label: "Textes des notifications", group: "Notifications", icon: BellRing, tile: INK_TILE,
    hint: "Personnalise le titre de chaque notification push. Laisse vide = texte par défaut. Les modifs s'appliquent aux prochains envois.",
    sections: [{ title: "Textes des notifications", keywords: ["titre", "personnaliser", "message"] }],
  },
  {
    // Fondateurs seulement (FONDATEURS_SEULEMENT) : accès des talent managers externes (20/12).
    id: "freelances", label: "Freelances", group: "Compte", icon: Users, tile: INK_TILE,
    hint: "Inviter un talent manager externe, choisir ses créateurs, retirer son accès, valider ses brouillons.",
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
      hint="Le lien que reçoivent les contacts intéressés pour réserver une visio sur tes demi-journées. Les créneaux déjà pris dans ton Google Agenda sont retirés, le lien Meet et l'invitation partent tout seuls, et la fiche du contact arrive dans ta to-do."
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
          <span className="ml-auto text-muted-foreground">Durée</span>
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
          {cur.actif ? "" : " (fermé : la page dit que la prise de rendez-vous n'est pas ouverte)"}
          {" "}
          <button type="button" onClick={() => void navigator.clipboard.writeText(RDV_URL).then(() => toast("Lien copié ✓"), () => {})} className="font-medium text-primary">Copier</button>
        </p>
      </div>
    </Card>
  );
}

/** Vibrations de cet appareil (haptics.ts) : réglage local, comme les notifications push. */
function VibrationsCard() {
  const [on, setOn] = useState(hapticsEnabled);
  return (
    <Card title="Vibrations" hint="Un petit tic du téléphone quand tu changes de page ou d'onglet, quand une tâche est faite, qu'une collab avance d'étape, qu'un élément est supprimé ou archivé, et un double tic sur une erreur. Sur iPhone : iOS 18 ou plus récent.">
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
      hint="Le 1er de chaque mois, les fondateurs reçoivent par mail une archive : un fichier CSV par liste (contacts, roster, collabs, briefs, factures, to-do, planning, scouting…), les réglages de l'agence (sans le coffre des mots de passe) et les media kits en PDF, créateurs et agence. Si l'app tombe un jour, l'essentiel est dans ta boîte mail."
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
      const url = URL.createObjectURL(new Blob([data], { type: "application/octet-stream" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = nomFichierSemaine(new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Paris" }));
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast("Fichier Excel téléchargé ✓");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card
      title="Sauvegarde de la semaine"
      hint="Chaque lundi matin, un fichier Excel avec tes créateurs, tes collabs et tes factures, en clair, rangé dans ton Google Drive (dossier « TTP Suite · Sauvegardes », puis « Chaque semaine »). Si quelque chose bloque, tu reçois un message. « Télécharger » le prépare tout de suite sur cet appareil."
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
    if (etat && !(await askConfirm({ title: "Créer une nouvelle clé ?", message: "Le widget déjà posé sur ton iPhone s'arrêtera : il faudra recoller le nouveau script dans Scriptable.", confirmLabel: "Créer la clé", danger: true }))) return;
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
      hint="Tes tâches, le planning des 7 prochains jours et tes mails non lus sur l'écran d'accueil ou l'écran verrouillé, avec l'app gratuite Scriptable. Lecture seule : ni factures, ni contacts, ni le contenu des mails."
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
          <p className="text-[12px] leading-snug text-muted-foreground">Le script contient la clé du widget : ne le partage pas. Il n'est affiché qu'une fois ; en cas de perte, « Nouvelle clé » en refait un.</p>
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
    <section id={id ? sectionAnchor(id) : undefined} className="scroll-mt-6 rounded-[20px] bg-surface p-5">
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

/**
 * Pastille d'icône des réglages. Direction « sobre » (choix de Marc) : carré gris et
 * icône d'encre pour toutes les entrées. `entry.tile` (anciennes couleurs façon iOS)
 * n'est plus utilisé.
 */
function EntryIcon({ entry }: { entry: Entry }) {
  const Icon = entry.icon;
  return (
    <span aria-hidden className="grid size-[29px] shrink-0 place-items-center rounded-[8px] bg-field text-foreground/75">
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
          className="h-9 w-40 min-w-0 rounded-[10px] bg-field px-3 text-[13px] text-foreground outline-none focus:ring-2 focus:ring-primary/30"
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
  studio: { bg: "#f1f1f3", side: "#f1f1f3", card: "#ffffff", line: "#d8d8dd", strong: "#111113", accent: "#0069fe" },
  clair: { bg: "#f4f5f7", side: "#ffffff", card: "#ffffff", line: "#ecedf0", strong: "#0b0b0d", accent: "#49060e" },
  verre: {
    bg: "linear-gradient(135deg, #dbe7fb 0%, #ddf2ea 50%, #fde5d4 100%)",
    side: "rgba(255,255,255,0.55)", card: "rgba(255,255,255,0.62)", line: "rgba(60,60,67,0.18)", strong: "rgba(29,29,31,0.78)", accent: "#0069fe",
  },
  noir: { bg: "#000000", side: "#1c1c1e", card: "#1c1c1e", line: "#3a3a3c", strong: "#f5f5f7", accent: "#fafafa" },
} as const;
/** Pastille « Par défaut » de l'accent : bordeaux en clair, blanc en Noir. */
const DEFAULT_ACCENT_SWATCH = `linear-gradient(135deg, ${PREVIEW_COLORS.clair.accent} 50%, ${PREVIEW_COLORS.noir.accent} 50%)`;

function MiniWindow({ kind }: { kind: keyof typeof PREVIEW_COLORS }) {
  const c = PREVIEW_COLORS[kind];
  const line = (w: string, h = 3) => <span className="block rounded-full" style={{ width: w, height: h, background: c.line }} />;
  return (
    <div className="absolute inset-0 flex gap-[6%] p-[7px]" style={{ background: c.bg }}>
      <div className="flex w-[28%] flex-col gap-[4px] rounded-[5px] p-[5px]" style={{ background: c.side }}>
        <span className="block h-[4px] w-[70%] rounded-full" style={{ background: c.accent }} />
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

function ThemePreview({ theme }: { theme: ThemeChoice }) {
  return (
    <span aria-hidden className="relative block aspect-[16/7] w-full overflow-hidden rounded-[10px]">
      {theme === "auto" ? (
        <>
          <MiniWindow kind="studio" />
          {/* Moitié droite en Noir : Auto suit le réglage de l'appareil. */}
          <span className="absolute inset-0" style={{ clipPath: "inset(0 0 0 50%)" }}>
            <MiniWindow kind="noir" />
          </span>
        </>
      ) : (
        <MiniWindow kind={theme} />
      )}
    </span>
  );
}

function ThemeCard() {
  const { theme, setTheme } = useTheme();
  return (
    <Card anchor="Apparence" title="Thème">
      <div role="radiogroup" aria-label="Thème" className="grid grid-cols-2 gap-3 @lg:grid-cols-5">
        {THEME_CHOICES.map((t) => {
          const sel = theme === t.value;
          return (
            <button
              key={t.value}
              type="button"
              role="radio"
              aria-checked={sel}
              onClick={() => setTheme(t.value)}
              className="group flex flex-col items-center gap-2 rounded-[12px] outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <span
                className={cn(
                  "block w-full rounded-[12px] p-[3px] transition-shadow",
                  sel ? "ring-2 ring-primary" : "ring-1 ring-border group-hover:ring-foreground/30",
                )}
              >
                <ThemePreview theme={t.value} />
              </span>
              <span className={cn("text-[13px]", sel ? "font-semibold text-foreground" : "text-muted-foreground")}>{t.label}</span>
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-[12px] leading-snug text-muted-foreground">Studio par défaut, Verre façon Liquid Glass, Noir le soir. Auto suit le réglage de l'appareil.</p>
    </Card>
  );
}

/** Fond d'une pastille d'accent (unie, dégradé, ou « Par défaut »). */
function swatchBg(value: string): string {
  if (!value) return DEFAULT_ACCENT_SWATCH;
  const g = parseGradient(value);
  return g ? `linear-gradient(135deg, ${g[0]}, ${g[1]})` : value;
}
const presetValue = (name: string) => ACCENT_PRESETS.find((p) => p.name === name)?.value ?? "";
/** Roue « Perso » peinte avec les teintes des préréglages. */
const RAINBOW = `conic-gradient(from 0deg, ${["Rouge", "Ambre", "Émeraude", "Bleu TTP", "Violet", "Rouge"].map(presetValue).join(", ")})`;
/** Pastilles visibles d'emblée ; les autres (et dégradés, couleur perso) passent sous « Plus ». */
const MAIN_ACCENTS = ["Par défaut", "Indigo", "Violet", "Rose", "Orange", "Émeraude"];

function Swatch({ name, value, active, onPick, size = "md" }: { name: string; value: string; active: boolean; onPick: (v: string) => void; size?: "md" | "sm" }) {
  return (
    <button
      type="button"
      onClick={() => onPick(value)}
      title={name}
      aria-label={name}
      aria-pressed={active}
      className={cn(
        "shrink-0 rounded-full ring-offset-2 ring-offset-surface transition-transform hover:scale-110",
        size === "md" ? "size-7" : "size-6",
        active ? "ring-2 ring-foreground" : "ring-1 ring-border",
      )}
      style={{ background: swatchBg(value) }}
    />
  );
}

/** Couleur d'accent (token --primary), PROPRE À CET APPAREIL (lib/accent.ts). */
function AccentCard() {
  const [accent, setAccentState] = useState<string>(() => getAccent());
  const choose = (color: string) => {
    setAccent(color);
    setAccentState(color);
  };
  const main = ACCENT_PRESETS.filter((p) => MAIN_ACCENTS.includes(p.name));
  const more = ACCENT_PRESETS.filter((p) => !MAIN_ACCENTS.includes(p.name));
  const inMain = main.some((p) => p.value === (accent || ""));
  return (
    <Card
      anchor="Couleur d'accent"
      title="Couleur d'accent"
      hint="Boutons, sélection, éléments actifs. Propre à cet appareil."
      right={
        <div className="flex flex-wrap items-center gap-2.5">
          {main.map((p) => (
            <Swatch key={p.name} name={p.name} value={p.value} active={(accent || "") === p.value} onPick={choose} />
          ))}
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                className={cn(
                  "flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium text-foreground ring-offset-2 ring-offset-surface transition-colors hover:bg-rowhover",
                  inMain ? "ring-1 ring-border" : "ring-2 ring-foreground",
                )}
              >
                <span className="size-4 rounded-full ring-1 ring-border" style={{ background: inMain ? RAINBOW : swatchBg(accent) }} />
                Plus
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 rounded-[16px] p-4">
              <div className="mb-2 text-[12px] font-medium text-muted-foreground">Couleurs unies</div>
              <div className="flex flex-wrap gap-2.5">
                {more.map((p) => (
                  <Swatch key={p.name} name={p.name} value={p.value} active={accent === p.value} onPick={choose} size="sm" />
                ))}
                {/* Couleur personnalisée (sélecteur natif) */}
                <label
                  title="Couleur personnalisée"
                  className={cn(
                    "relative size-6 shrink-0 cursor-pointer rounded-full ring-offset-2 ring-offset-popover",
                    isHex(accent) && !ACCENT_PRESETS.some((p) => p.value === accent) ? "ring-2 ring-foreground" : "ring-1 ring-border",
                  )}
                  style={{ background: RAINBOW }}
                >
                  <span className="sr-only">Couleur personnalisée</span>
                  <input type="color" value={isHex(accent) ? accent : PREVIEW_COLORS.clair.accent} onChange={(e) => choose(e.target.value)} className="sr-only" />
                </label>
              </div>
              <div className="mb-2 mt-4 text-[12px] font-medium text-muted-foreground">Dégradés</div>
              <div className="flex flex-col gap-1">
                {ACCENT_GRADIENTS.map((g) => {
                  const active = accent === g.value;
                  return (
                    <button
                      key={g.name}
                      type="button"
                      onClick={() => choose(g.value)}
                      aria-pressed={active}
                      className={cn("flex h-8 items-center gap-2 rounded-[10px] px-1.5 text-left text-[13px] transition-colors hover:bg-rowhover", active ? "font-semibold text-foreground" : "text-muted-foreground")}
                    >
                      <span className={cn("size-5 rounded-full", active && "ring-2 ring-foreground ring-offset-1 ring-offset-popover")} style={{ background: swatchBg(g.value) }} />
                      {g.name}
                    </button>
                  );
                })}
              </div>
              <p className="mt-3 text-[11px] leading-snug text-muted-foreground">« Par défaut » : bordeaux en clair, blanc en Noir. « Bleu TTP » force le bleu partout. Un dégradé colore les boutons en deux teintes. Le texte des boutons s'ajuste (blanc ou noir) pour rester lisible.</p>
            </PopoverContent>
          </Popover>
        </div>
      }
    />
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
            <div className="grid grid-cols-1 gap-2 @lg:grid-cols-2 @2xl:grid-cols-3">
              {f.items.map((i) => {
                const shown = !parked.includes(i.id);
                return (
                  <div key={i.id} className="flex h-10 min-w-0 items-center gap-2 rounded-[12px] bg-panel px-3">
                    <span className={cn("min-w-0 flex-1 truncate text-[13px]", shown ? "text-foreground" : "text-muted-foreground")}>{i.label}</span>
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
 * Couleurs des classeurs (pour toute l'équipe, blob `folderTabTones`) : une ligne par page
 * en onglets « dossier », dépliée pour choisir la couleur de chaque onglet parmi la palette
 * (jetons des graphiques) ou « Automatique » (couleur par défaut de la page).
 */
function FolderTonesCard() {
  const custom = useFolderTones();
  const frames = useFolderFrames();
  const pickFrame = async (page: string, color: string | null) => {
    if (!(await saveFrameColor(page, color))) toast("Erreur d'enregistrement, réessaie");
  };
  const [open, setOpen] = useState<string | null>(null);
  const pick = async (page: string, tab: string, tone: FolderTone | null) => {
    if (!(await saveTabTone(page, tab, tone))) toast("Erreur d'enregistrement, réessaie");
  };
  const reset = async (page: string) => {
    if (await resetPageTones(page)) toast("Couleurs d'origine remises ✓");
    else toast("Erreur d'enregistrement, réessaie");
  };
  return (
    <Card title="Couleurs des classeurs" hint="La couleur du cadre et de chaque onglet des pages en classeur, pour toute l'équipe.">
      <div className="flex flex-col gap-1.5">
        {/* Cadre de tous les classeurs d'un coup (une page peut ensuite avoir le sien). */}
        <div className="flex h-11 min-w-0 items-center gap-3 rounded-[12px] bg-panel px-3">
          <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">Cadre de tous les classeurs</span>
          <FramePicker label="Cadre de tous les classeurs" value={frames[ALL_FRAMES] ?? null} onPick={(c) => void pickFrame(ALL_FRAMES, c)} />
        </div>
        {FOLDER_PAGES.map((p) => {
          const tones = resolveTabTones(
            p.tabs.map((t) => t.value),
            pageDefaultTones(p.id),
            custom[p.id],
          );
          const isOpen = open === p.id;
          const changed = !!custom[p.id];
          return (
            <div key={p.id} className="rounded-[12px] bg-panel">
              <button
                type="button"
                onClick={() => setOpen(isOpen ? null : p.id)}
                aria-expanded={isOpen}
                className="flex h-10 w-full min-w-0 items-center gap-3 rounded-[12px] px-3 text-left transition-colors hover:bg-rowhover"
              >
                <span className="min-w-0 flex-1 truncate text-[13px] text-foreground">{p.label}</span>
                {changed && <span className="shrink-0 text-[12px] text-muted-foreground">Personnalisé</span>}
                <span aria-hidden className="flex shrink-0 items-center gap-1">
                  {p.tabs.map((t) => (
                    <span key={t.value} className="size-2.5 rounded-full" style={{ background: TONE_VAR[tones[t.value]] }} />
                  ))}
                </span>
                <ChevronDown aria-hidden className={cn("size-4 shrink-0 text-faint transition-transform", isOpen && "rotate-180")} />
              </button>
              {isOpen && (
                <div className="flex flex-col gap-1 px-3 pb-3">
                  <div className="flex h-10 min-w-0 items-center gap-3 border-t border-border">
                    <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">Cadre du classeur</span>
                    {!frames[p.id] && frames[ALL_FRAMES] && <span className="shrink-0 text-[12px] text-faint">comme tous</span>}
                    <FramePicker label={`Cadre du classeur ${p.label}`} value={frames[p.id] ?? null} shown={frameColorFor(frames, p.id)} onPick={(c) => void pickFrame(p.id, c)} />
                  </div>
                  {p.tabs.map((t) => (
                    <div key={t.value} className="flex h-10 min-w-0 items-center gap-3 border-t border-border">
                      <span className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground">{t.label}</span>
                      <TonePicker
                        label={`Couleur de l'onglet ${t.label} (${p.label})`}
                        shown={tones[t.value]}
                        chosen={custom[p.id]?.[t.value] ?? null}
                        onPick={(tone) => void pick(p.id, t.value, tone)}
                      />
                    </div>
                  ))}
                  <button
                    type="button"
                    disabled={!changed}
                    onClick={() => void reset(p.id)}
                    className="mt-1 self-start text-[13px] font-medium text-primary hover:underline disabled:cursor-default disabled:text-muted-foreground disabled:no-underline"
                  >
                    Revenir aux couleurs d'origine
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

/** Couleur du cadre : teintes proposées, couleur perso (sélecteur du système) ou d'origine. */
function FramePicker({ label, value, shown, onPick }: { label: string; value: string | null; shown?: string | null; onPick: (color: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const cur = shown ?? value;
  const choose = (c: string | null) => {
    setOpen(false);
    if (c !== value) onPick(c);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${label} : ${cur ?? "noir d'origine"}`}
          title={cur ? FRAME_PRESETS.find((f) => f.color === cur)?.label ?? cur : "Noir d'origine"}
          className="h-6 w-10 shrink-0 rounded-full ring-1 ring-border ring-offset-2 ring-offset-panel transition-transform hover:scale-105"
          style={{ background: cur ?? "#292929" }}
        />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[248px] rounded-[16px] p-3">
        <div className="grid grid-cols-4 gap-2" role="group" aria-label={label}>
          {FRAME_PRESETS.map((f) => (
            <button
              key={f.color}
              type="button"
              onClick={() => choose(f.color === "#292929" ? null : f.color)}
              aria-label={f.label}
              title={f.label}
              aria-pressed={(value ?? "#292929") === f.color}
              className={cn("h-8 rounded-[10px] ring-offset-2 ring-offset-popover transition-transform hover:scale-105", (value ?? "#292929") === f.color ? "ring-2 ring-foreground" : "ring-1 ring-border")}
              style={{ background: f.color }}
            />
          ))}
        </div>
        <label className="mt-3 flex h-9 cursor-pointer items-center gap-2.5 rounded-[10px] px-2 text-[13px] text-foreground transition-colors hover:bg-rowhover">
          <input
            type="color"
            value={cur ?? "#292929"}
            onChange={(e) => onPick(e.target.value)}
            className="h-6 w-6 shrink-0 cursor-pointer rounded-full border-0 bg-transparent p-0"
            aria-label="Couleur perso"
          />
          Couleur perso…
        </label>
        <button
          type="button"
          onClick={() => choose(null)}
          className={cn("mt-1 flex h-8 w-full items-center rounded-[10px] px-2 text-left text-[13px] transition-colors hover:bg-rowhover", value === null ? "font-semibold text-foreground" : "text-muted-foreground")}
        >
          D'origine
        </button>
      </PopoverContent>
    </Popover>
  );
}

/** Pastille d'un onglet : un clic ouvre la palette (7 couleurs + « Automatique »). */
function TonePicker({ label, shown, chosen, onPick }: { label: string; shown: FolderTone; chosen: FolderTone | null; onPick: (tone: FolderTone | null) => void }) {
  const [open, setOpen] = useState(false);
  const choose = (tone: FolderTone | null) => {
    setOpen(false);
    if (tone !== chosen) onPick(tone);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${label} : ${TONE_LABEL[shown]}`}
          title={TONE_LABEL[shown]}
          className="size-6 shrink-0 rounded-full ring-1 ring-border ring-offset-2 ring-offset-panel transition-transform hover:scale-110"
          style={{ background: TONE_VAR[shown] }}
        />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto rounded-[16px] p-3">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={label}>
          {FOLDER_TONES.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => choose(t)}
              aria-label={TONE_LABEL[t]}
              aria-pressed={chosen === t}
              title={TONE_LABEL[t]}
              className={cn("size-6 shrink-0 rounded-full ring-offset-2 ring-offset-popover transition-transform hover:scale-110", chosen === t ? "ring-2 ring-foreground" : "ring-1 ring-border")}
              style={{ background: TONE_VAR[t] }}
            />
          ))}
        </div>
        <button
          type="button"
          onClick={() => choose(null)}
          aria-pressed={chosen === null}
          className={cn("mt-2 flex h-8 w-full items-center rounded-[10px] px-2 text-left text-[13px] transition-colors hover:bg-rowhover", chosen === null ? "font-semibold text-foreground" : "text-muted-foreground")}
        >
          Automatique
        </button>
      </PopoverContent>
    </Popover>
  );
}

/**
 * Assistants IA (Claude, ChatGPT, agents) : adresse du connecteur et marche à suivre,
 * connexions actives de CE compte (coupables en un clic) et journal de ce que
 * l'assistant a consulté ou fait. Un fondateur voit ses connexions dans « Connexions
 * Claude », juste en dessous (avec celles de toute l'agence) : la liste d'ici ne s'affiche
 * alors pas (une info une seule fois par page), sauf tant que la fonction SQL manque.
 */
const MCP_URL = "https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/ttp-mcp";
type Grant = { id: string; client_name: string | null; created_at: string; last_used_at: string | null };
type McpLog = { id: number; tool: string; ok: boolean; at: string };
const TOOL_LABELS: Record<string, string> = {
  point_du_jour: "Point du jour", rechercher: "Recherche", lister_createurs: "Roster", fiche_createur: "Fiche créateur",
  rechercher_mails: "Recherche de mails", lire_mail: "Lecture d'un mail", lire_brouillon: "Brouillon relu", dm_instagram: "DM Instagram", scouting: "Scouting",
  contacts: "Contacts", pipeline: "Pipeline", collabs: "Collabs", stats_collab: "Stats d'une collab", droits_usage: "Droits d'utilisation", noter_droits: "Droits notés", posts_createur: "Posts des créateurs", planning: "Planning", taches: "Tâches", factures: "Factures", contrats: "Contrats", reversements: "Reversements", a_valider: "File À valider", ecarter_proposition: "Proposition écartée",
  creer_tache: "Tâche créée", noter_journal: "Journal d'agent", journal_agents: "Journal des agents", cocher_tache: "Tâche cochée", creer_evenement: "Rendez-vous ajouté", creer_meet: "Rendez-vous Meet", creer_brouillon_mail: "Brouillon de mail", brouillons_claude: "Brouillons de Claude", supprimer_brouillon: "Brouillon supprimé",
  programmer_envoi: "Envoi programmé", file_envoi: "File d'envoi", annuler_envoi: "Envoi annulé", ne_plus_contacter: "Ne plus contacter",
  ajouter_contact: "Contact ajouté", ajouter_contacts: "Contacts ajoutés", noter_echange_contact: "Échange noté", ajouter_au_scouting: "Ajout au scouting",
  changer_statut_scouting: "Statut de scouting", avancer_collab: "Étape de collab",
  lire_donnees: "Lecture des données", creer_element: "Élément créé", modifier_element: "Élément modifié",
  supprimer_element: "Mis à la Corbeille", reglages_app: "Réglages", preparer_facture: "Facture préparée", preparer_devis: "Devis préparé",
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
      supabase.from("mcp_grants").select("id, client_name, created_at, last_used_at").is("revoked_at", null).order("created_at", { ascending: false }),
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
  return (
    <>
      <Card anchor="Assistants IA" title="Adresse du connecteur">
        <div className="flex items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded-[10px] bg-field px-3 py-2 text-[12px]">{MCP_URL}</code>
          <button type="button" onClick={() => void copy()} className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border px-3 text-[12px] font-medium hover:bg-rowhover">
            <Copy className="h-3.5 w-3.5" /> Copier
          </button>
        </div>
        <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">
          Chaque membre de l'agence branche SON assistant avec SON compte TTP Suite : ses droits s'appliquent (un fondateur a l'accès complet). L'assistant demande toujours l'accord avant d'écrire ou d'envoyer quoi que ce soit.
        </p>
        <ul className="mt-3 flex flex-col gap-2.5 text-[12px] leading-relaxed text-muted-foreground">
          <li><span className="font-semibold text-foreground">Claude</span> (claude.ai, ordinateur, téléphone) : Paramètres → Connecteurs → « Ajouter un connecteur personnalisé » → nom « TTP Suite », colle l'adresse → « Se connecter » → connecte-toi avec ton compte TTP Suite → « Autoriser ».</li>
          <li><span className="font-semibold text-foreground">ChatGPT</span> (offre Plus, Pro ou Business) : Paramètres → Applications et connecteurs → Paramètres avancés → active le mode développeur, puis « Créer » → nom « TTP Suite », colle l'adresse, authentification OAuth → connecte-toi avec ton compte TTP Suite → « Autoriser ».</li>
          <li><span className="font-semibold text-foreground">Agents sur l'ordinateur</span> (Claude Code, Cursor…) : ajoute un serveur MCP « TTP Suite » de type HTTP avec cette adresse ; la connexion s'ouvre dans le navigateur au premier usage.</li>
        </ul>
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
                  <li key={g.id} className="flex flex-wrap items-center gap-3 rounded-[12px] bg-panel px-3 py-2">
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
            <li key={c.id} className={cn("rounded-[12px] bg-panel px-3 py-2.5", busy === c.id && "opacity-60")}>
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
                  <Toggle checked={c.agent} label={`Agent autonome : ${titreConnexion(c)}`}
                    onChange={(v) => (v ? void regler(c, { agent: true }, "Agent autonome ✓ Ses envois attendent une validation dans la page Agents ; ses mails programmés sans validation seront annulés") : setRetrait(c.id))} />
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
                      className="h-8 rounded-[10px] bg-field px-2 text-[12px] text-foreground outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50">
                      <option value="">Tout fondateur</option>
                      {fondateurs.map((f) => <option key={f.id} value={f.id}>{nomFondateur(f.nom)}</option>)}
                      {c.valideur && !fondateurs.some((f) => f.id === c.valideur) && <option value={c.valideur}>Compte qui n'est plus fondateur</option>}
                    </select>
                    <HelpTip title="Validé par">
                      <span>Le seul compte dont la validation compte, dans la page Agents, pour les envois et les actions de cette connexion, mails déjà dans la file d'envoi compris.</span>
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
    <div className="rounded-[22px] bg-field p-4">
      <div className="mx-auto flex max-w-[400px] items-start gap-3 rounded-[18px] bg-surface p-3 shadow-[0_6px_24px_rgba(0,0,0,0.08)]">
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
            <span className="text-[13px] text-foreground/80">{x.label}</span>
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
            <Sparkles className="h-3.5 w-3.5 text-primary" /> Gribouiller pour moi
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
        <p className="text-[12px] leading-snug text-muted-foreground">Dessine à la souris ou au doigt dans le cadre (plusieurs traits possibles), ou laisse l'app gribouiller une signature. Les contrats déjà enregistrés gardent la version du jour où ils ont été faits.</p>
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
      else toast(`Notification test envoyée (${r.sent}) 🎉`);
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
    setTab(t.tab);
    setPendingAnchor(t.anchor);
    setQuery("");
  };

  // Cible venue d'ailleurs : sous-page de nav (select("parametres", "signature")) ou ancre #reglage-….
  const navSub = useNavSub();
  useEffect(() => {
    const target = navSub ?? (typeof window !== "undefined" && window.location.hash.startsWith("#reglage-") ? window.location.hash : null);
    const t = settingsTargetFor(entries, target);
    if (!t) return;
    setTab(t.tab);
    setPendingAnchor(t.anchor);
  }, [navSub, setTab, entries]);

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
            <AccentCard />
            <PagesCard />
            <FolderTonesCard />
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
                    className="h-9 w-20 rounded-[10px] bg-field px-3 text-center text-[13px] tabular-nums text-foreground outline-none focus:ring-2 focus:ring-primary/30"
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
            ) : state === "needs-install" ? (
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                📲 Sur iPhone : ouvre l'app depuis son <span className="font-medium text-foreground">icône sur l'écran d'accueil</span> pour
                pouvoir activer les notifications (Partager → Ajouter à l'écran d'accueil si ce n'est pas fait).
              </p>
            ) : state === "denied" ? (
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                🔕 Notifications bloquées pour cette app. Autorise-les dans les réglages de l'appareil (Réglages → Notifications → TTP Suite).
              </p>
            ) : state === "unsupported" ? (
              <p className="text-[13px] leading-relaxed text-muted-foreground">Ce navigateur ne prend pas en charge les notifications push.</p>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  const ok = await enable();
                  if (!ok && Notification.permission === "granted") toast("Activation échouée, réessaie");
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
            <Card title="Résumé du matin" hint="Chaque matin à 8h, une notification groupée, envoyée seulement s'il y a quelque chose à signaler.">
              <PrefRow label="Évènements du jour" hint="Tes rendez-vous du Planning prévus aujourd'hui." checked={on(prefs.digestEvents)} onChange={(v) => setPref("digestEvents", v)} />
              <PrefRow label="Tâches & briefs à échéance" hint="Ceux qui tombent aujourd'hui ou déjà en retard." checked={on(prefs.digestTasks)} onChange={(v) => setPref("digestTasks", v)} />
              <PrefRow label="Contenus attendus" hint="Un créateur doit rendre un contenu aujourd'hui et n'a rien déposé dans l'app. Une tâche est aussi créée." checked={on(prefs.digestLivraisons)} onChange={(v) => setPref("digestLivraisons", v)} />
              <PrefRow
                label="Envois de ton agent à valider"
                hint="Une notification à part, une fois par jour, à celui qui valide les envois d'un agent (Paramètres › Connexions Claude), avec leur nombre."
                checked={on(prefs.digestEnvois)}
                onChange={(v) => setPref("digestEnvois", v)}
              />
              <PrefRow label="Contrats à surveiller" hint="Contrats qui se terminent dans moins de 60 jours (ou expirés)." checked={on(prefs.digestContracts)} onChange={(v) => setPref("digestContracts", v)} />
              <PrefRow label="Factures en retard" hint="Les factures passées en statut « retard »." checked={on(prefs.digestInvoices)} onChange={(v) => setPref("digestInvoices", v)} />
              <PrefRow label="RDV de demain" hint="Un rappel la veille des rendez-vous prévus le lendemain." checked={on(prefs.digestRdvTomorrow)} onChange={(v) => setPref("digestRdvTomorrow", v)} />
              <PrefRow
                label="Reversements à faire"
                hint="Créateurs à qui il reste de l'argent à reverser (encaissé − commission − déjà versé)."
                checked={on(prefs.digestPayouts)}
                onChange={(v) => setPref("digestPayouts", v)}
              />
              <PrefRow
                label="Anniversaires créateurs"
                hint="Une notification le jour J et un rappel la veille. Il faut que la date de naissance soit renseignée dans la fiche du créateur."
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
            <Card title="Carte du vendredi" hint="Chaque vendredi à 17h, chaque créateur reçoit « Ce que l'agence a fait pour toi » : tâches faites qui lui sont visibles, étapes de collab, briefs et documents envoyés. Jamais de montant ni rien d'interne.">
              <PrefRow label="Notification aux créateurs" hint="La carte reste visible dans leur Accueil du vendredi au dimanche, même si la notification est coupée." checked={on(prefs.pushCarteVendredi)} onChange={(v) => setPref("pushCarteVendredi", v)} />
            </Card>
            <Card title="Rappels du matin aux créateurs" hint="Chaque matin à 8h, chaque créateur qui a activé les notifications reçoit au plus un rappel, le plus urgent : contenu à rendre (3 jours avant, la veille et le jour même, tant que rien n'est déposé), stats à 7 jours, brief pas lu depuis 2 jours, stats du mois (du 1er au 3). Jamais de montant ni rien d'interne.">
              <PrefRow label="Rappels aux créateurs" hint="Chaque créateur peut aussi les couper dans ses réglages." checked={on(prefs.pushRappelsCreateurs)} onChange={(v) => setPref("pushRappelsCreateurs", v)} />
            </Card>
            <Card title="Données créateurs à jour" hint="Chaque jour à 9h, tant que des créateurs ne sont pas cochés « à jour » pour le mois en cours (roster).">
              <PrefRow
                label="Rappel mensuel des données"
                hint="Liste les créateurs dont les stats (abonnés, engagement, CA…) ne sont pas encore à jour ce mois-ci. S'arrête quand tout est coché."
                checked={on(prefs.digestStats)}
                onChange={(v) => setPref("digestStats", v)}
              />
            </Card>
            <BackupCard />
            <SauvegardeSemaineCard />
            <WidgetCard />
            <RdvCard />
          </>
        );
      case "activite":
        return (
          <>
            <Card title="Équipe agence" hint="Chaque ajout, « Fait », suppression ou avancée est noté dans Pilotage → Activité. Ces réglages valent pour toute l'équipe.">
              <TeamNameField />
              <div className="pt-3">
                <PrefRow
                  label="Notification quand un collègue agit"
                  hint="Un push sur ton téléphone dès qu'un autre compte de l'agence ajoute, termine ou supprime quelque chose. Plusieurs actions rapprochées = une seule notification."
                  checked={on(prefs.pushTeamActivity)}
                  onChange={(v) => setPref("pushTeamActivity", v)}
                />
                <PrefRow label="Afficher dans la cloche" hint="Les actions des autres des 3 derniers jours, filtre « Équipe »." checked={on(prefs.bellTeamActivity)} onChange={(v) => setPref("bellTeamActivity", v)} />
              </div>
            </Card>
            <Card title="Activité des créateurs" hint="Quand un créateur ajoute une tâche, une idée ou un évènement depuis son espace.">
              <PrefRow label="Media kits ouverts la veille, dans la cloche" hint="Une ligne par jour au plus, avec le nombre d'ouvertures par créateur. Compteur anonyme : on ne sait pas qui a ouvert." checked={on(prefs.bellMediakits)} onChange={(v) => setPref("bellMediakits", v)} />
              <PrefRow label="Notification immédiate sur le téléphone" hint="Un push dès qu'un créateur ajoute quelque chose." checked={on(prefs.pushCreatorActivity)} onChange={(v) => setPref("pushCreatorActivity", v)} />
              <PrefRow label="Aussi quand il écrit sur une tâche ou une idée" hint="Sous-tâche, description, message d'avancement, tâche demandée terminée ou tâche supprimée : un push par tâche toutes les 10 minutes au plus." checked={on(prefs.pushCreatorUpdates)} onChange={(v) => setPref("pushCreatorUpdates", v)} />
              <PrefRow label="Afficher dans la cloche" hint="L'activité des 7 derniers jours en haut des notifications de l'app." checked={on(prefs.bellCreatorActivity)} onChange={(v) => setPref("bellCreatorActivity", v)} />
            </Card>
            <Card title="Emails" hint="Quand un email arrive sur la boîte de l'agence (Gmail connecté).">
              <PrefRow label="Notification sur le téléphone" hint="Un push par fil dès qu'un mail arrive (expéditeur, objet, début du message), un résumé au-delà de 3." checked={on(prefs.emailReceivedPush)} onChange={(v) => setPref("emailReceivedPush", v)} />
              <PrefRow label="Afficher dans la cloche" hint="Les nouveaux emails en haut des notifications de l'app." checked={on(prefs.emailReceivedBell)} onChange={(v) => setPref("emailReceivedBell", v)} />
              <PrefRow label="Créer les tâches toutes seules" hint="Quand une marque demande quelque chose (stats, facture, contrat, brief, retours, adresse, tarifs, call, date de publication, paiement), la tâche arrive dans la To-do avec son échéance, reliée à la collab, avec la phrase du mail et un lien vers le mail." checked={on(prefs.mailTasks)} onChange={(v) => setPref("mailTasks", v)} />
            </Card>
            <Card title="DM Instagram" hint="Quand quelqu'un écrit au compte Instagram de l'agence.">
              <PrefRow label="Notification sur le téléphone" hint="Un push par conversation dès qu'un DM arrive (le @ et le début du message), un résumé au-delà de 3." checked={on(prefs.dmReceivedPush)} onChange={(v) => setPref("dmReceivedPush", v)} />
            </Card>
            <Card title="Alertes techniques" hint="Pour être prévenu si un bug survient dans l'app : chez toi, un collègue ou un créateur.">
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
              onClick={() => supabase.auth.signOut()}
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
    <div className="@container/reglages">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <h1 className="page-title text-[28px] font-semibold leading-tight tracking-[-0.025em] text-foreground">Paramètres</h1>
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
            className="h-9 w-full rounded-[10px] bg-field pl-8 pr-8 text-[13px] text-foreground outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-primary/30 [&::-webkit-search-cancel-button]:hidden"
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
      <FolderTabs label="Rubriques des réglages" orderKey="parametres" items={TABS} value={tab} onValueChange={setTab} maxTabWidth={208}>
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
      </FolderTabs>
    </div>
  );
}

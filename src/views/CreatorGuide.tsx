import { teinteDePage } from "@/lib/teintes";
import type { ReactNode } from "react";
import { estAppNative } from "@/lib/appNative";
import { Bell, BarChart3, Smartphone, UserRound, type LucideIcon } from "@/components/icons";
import { TtpCollabs, TtpContacts, TtpEvolution, TtpFiles, TtpGains, TtpHome, TtpIdea, TtpMail, TtpMediakit, TtpPlanning, TtpRoad, TtpTodo } from "@/components/icons/ttp-icons";
import { MenuSection } from "@/components/mobile/more-screen";
import { useIosPhone } from "@/components/mobile/ios-sheet";
import { Accordeon, type LigneAccordeon } from "@/components/ui/accordeon";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * Page GUIDE de l'espace créateur : comment utiliser l'app, et surtout le réflexe « je note mes
 * tâches et mes demandes dans To-do ». Des lignes à ouvrir, jamais un mur de texte (Marc, 30 déc. 2026).
 * Les noms des pages sont ceux du menu (CREATOR_GROUPS de CreatorSpace.tsx) : un changement de menu
 * se reporte ici, avec sa traduction (src/lib/i18n/en-creatorPages.ts).
 */

type Tab = string;

const B = ({ children }: { children: ReactNode }) => <span className="font-medium text-foreground">{children}</span>;

/** Texte traduit avec des passages en gras balisés **ainsi** (l'ordre des mots change d'une langue à l'autre). */
function Rich({ text }: { text: string }) {
  return <>{text.split("**").map((part, i) => (i % 2 ? <B key={i}>{part}</B> : part))}</>;
}

/** Les pages, avec l'icône et l'ordre du menu. `tab` : ce que « Ouvrir » affiche. */
const PAGES: { icon: LucideIcon; tab: Tab; label: string; desc: string }[] = [
  { icon: TtpHome, tab: "accueil", label: "Accueil", desc: "Ta prochaine étape, tes collabs et tes gains." },
  { icon: TtpTodo, tab: "todo", label: "To-do", desc: "Tes tâches, et tout ce que tu as besoin de demander à l'agence." },
  { icon: TtpIdea, tab: "ideas", label: "Idées", desc: "Note tes idées de contenu\u00A0: l'agence les voit et rebondit." },
  { icon: TtpCollabs, tab: "missions", label: "Collabs", desc: "Tes collabs\u00A0: le brief («\u00A0J'ai lu\u00A0», ton concept), ton script, ton contenu, le lien de ton post et tes stats à 7 jours. Tes cadeaux sont dans Gifting." },
  { icon: TtpMail, tab: "mails", label: "Mail", desc: "Tes échanges avec les marques, quand ton agence a activé ta boîte." },
  { icon: UserRound, tab: "infos", label: "Mes informations", desc: "Tes coordonnées et tes comptes (Instagram, TikTok)\u00A0: garde-les à jour, ton agence s'en sert." },
  { icon: TtpRoad, tab: "roadmap", label: "Ma feuille de route", desc: "Ta stratégie (niche, piliers, objectifs) et ta cadence du mois." },
  { icon: TtpEvolution, tab: "evolution", label: "Mes stats", desc: "Tes réseaux, ton mois et les bilans de tes campagnes." },
  { icon: TtpMediakit, tab: "mediakit", label: "Media kit", desc: "Ta page pro à partager aux marques, mise à jour par l'agence." },
  { icon: TtpFiles, tab: "documents", label: "Documents", desc: "Tes fichiers\u00A0: factures, media kits, briefs, stats." },
  { icon: TtpGains, tab: "gains", label: "Gains", desc: "Tes factures et leur statut ; dépose une facture si besoin." },
  { icon: TtpPlanning, tab: "planning", label: "Planning", desc: "Le calendrier partagé\u00A0: rendez-vous, échéances, tournages." },
  { icon: TtpContacts, tab: "contacts", label: "Contacts", desc: "Tes contacts de marques\u00A0: ajoute-les ici, ton agence les voit aussi." },
];

/** Des étapes numérotées, dans une ligne ouverte. */
function Etapes({ textes }: { textes: string[] }) {
  return (
    <ol className="mt-2 flex flex-col gap-2">
      {textes.map((x, i) => (
        <li key={x} className="flex items-start gap-2.5">
          <span className="mt-px grid h-5 w-5 shrink-0 place-items-center rounded-full bg-muted text-[11px] font-medium tabular-nums text-foreground">{i + 1}</span>
          <span><Rich text={x} /></span>
        </li>
      ))}
    </ol>
  );
}

export function CreatorGuide({
  onGoto,
  onSendStats,
}: {
  onGoto: (tab: Tab) => void;
  onSendStats: () => void;
}) {
  const t = useT();
  const telephone = useIosPhone();
  const lien = (texte: string, onClick: () => void) => (
    <button type="button" onClick={onClick} className="mt-2 flex min-h-9 items-center text-[15px] font-medium text-primary">{texte}</button>
  );
  const pratique: LigneAccordeon[] = [
    {
      cle: "stats", icone: BarChart3, teinte: "cyan", titre: t("Envoyer tes stats du mois"),
      contenu: (
        <>
          {t("C'est ce qui prouve ton audience aux marques. Le plus simple\u00A0:")}
          <Etapes textes={[t("Ouvre l'app **Edits** d'Instagram."), t("Onglet **Statistiques** (en bas à droite)."), t("Appuie sur **Partager** et envoie la capture depuis l'Accueil.")]} />
          {lien(t("Envoyer mes stats"), onSendStats)}
        </>
      ),
    },
    {
      cle: "notifs", icone: Bell, teinte: "rouge", titre: t("Active les notifications"),
      contenu: (
        <>
          <Rich text={t("Dans Paramètres, touche **Activer**. Tu es prévenu pour une tâche, un rendez-vous ou un paiement.")} />
          {lien(t("Ouvrir"), () => onGoto("parametres"))}
        </>
      ),
    },
    // Déjà dans l'app : rien à installer.
    ...(estAppNative() ? [] : [{
      cle: "app", icone: Smartphone, titre: t("Installe l'app"),
      contenu: (
        <div className="flex flex-col gap-2.5">
          <p><B>iPhone (Safari)</B><br /><Rich text={t("**Partager**, puis **Ajouter à l'écran d'accueil**. Ouvre-la depuis l'icône.")} /></p>
          <p><B>Android (Chrome)</B><br /><Rich text={t("Menu **trois points**, puis **Installer l'application**.")} /></p>
          <p><B>{t("Ordinateur")}</B><br /><Rich text={t("Va sur **app.ttpcreators.pro** et mets-la en favori.")} /></p>
        </div>
      ),
    }]),
  ];
  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-col gap-7">
      {/* Le réflexe n° 1, seule chose à lire en arrivant. */}
      <section data-cote="long" className={cn("p-5", telephone ? "tuile-verre rounded-[24px]" : "rounded-[20px] border border-border bg-surface shadow-card")}>
        <h2 className="text-[18px] font-semibold leading-tight tracking-[-0.015em] text-foreground">{t("Note tout dans «\u00A0To-do\u00A0»")}</h2>
        <p className="mt-1.5 text-[13px] leading-[1.35] text-muted-foreground">{t("Ton agence le voit tout de suite, rien ne se perd.")}</p>
        <button type="button" onClick={() => onGoto("todo")} className="mt-[18px] flex h-[50px] w-full items-center justify-center rounded-full bg-primary px-6 text-[15px] text-primary-foreground transition-opacity hover:opacity-90 active:opacity-80 md:h-11 md:w-fit">
          {t("Ouvrir «\u00A0To-do\u00A0»")}
        </button>
      </section>

      <MenuSection title={t("Les pages")}>
        <Accordeon lignes={PAGES.map((p) => ({ cle: p.tab, icone: p.icon, teinte: teinteDePage(p.tab), titre: t(p.label), contenu: <>{t(p.desc)}{lien(t("Ouvrir"), () => onGoto(p.tab))}</> }))} />
      </MenuSection>

      <MenuSection title={t("En pratique")}>
        <Accordeon lignes={pratique} />
      </MenuSection>
    </div>
  );
}

export default CreatorGuide;

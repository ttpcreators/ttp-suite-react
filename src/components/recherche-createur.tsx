import { useMemo, useState } from "react";
import { TtpBrief, TtpFiles, TtpGains, TtpGift, TtpMail, TtpPlanning, TtpSpark, TtpTodo } from "@/components/icons/ttp-icons";
import type { LucideIcon } from "@/components/icons";
import { Overlay } from "@/components/mobile/ios-sheet";
import { ChampRecherche, ResultatsRecherche, type GroupeTrouve } from "@/components/ui/recherche";
import { TitreFeuille } from "@/components/ui/titre-feuille";
import { openDeepLink } from "@/lib/deepLink";
import { useLocale, useT } from "@/lib/i18n";
import { requestIntent } from "@/lib/openIntent";
import { correspond, rechercheCreateur, type SorteTrouvee, type SourcesRecherche } from "@/lib/rechercheCreateur";

const SORTES: [SorteTrouvee, string, LucideIcon][] = [
  ["collab", "Collabs", TtpBrief],
  ["tache", "Tâches", TtpTodo],
  ["rdv", "Rendez-vous", TtpPlanning],
  ["document", "Documents", TtpFiles],
  ["facture", "Factures", TtpGains],
  ["idee", "Idées", TtpSpark],
  ["cadeau", "Cadeaux", TtpGift],
];

/** « Rechercher », dans l'espace créateur : une page, une marque, une tâche, un document. Toucher une ligne ouvre l'objet. */
export function RechercheCreateur({ sources, pages, mail, onPage, onClose }: {
  sources: SourcesRecherche;
  pages: { id: string; label: string; icon: LucideIcon }[];
  /** Sa boîte mail est active : on peut aussi y chercher. */
  mail: boolean;
  onPage: (id: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const [q, setQ] = useState("");
  const mot = q.trim();
  const trouves = useMemo(() => rechercheCreateur(q, sources, locale), [q, sources, locale]);
  const aller = (faire: () => void) => () => {
    onClose();
    faire();
  };
  const lignePage = (p: (typeof pages)[number]) => ({ cle: p.id, icon: p.icon, titre: p.label, onClick: aller(() => onPage(p.id)) });
  const groupes: GroupeTrouve[] = mot.length < 2
    ? [{ titre: t("Aller à"), lignes: pages.slice(0, 7).map(lignePage) }]
    : [
        { titre: t("Pages"), lignes: pages.filter((p) => correspond(mot, p.label)).slice(0, 4).map(lignePage) },
        ...SORTES.map(([sorte, titre, icon]) => ({
          titre: t(titre),
          lignes: trouves.filter((x) => x.sorte === sorte).map((x) => ({ cle: x.id, icon, titre: x.titre, detail: x.detail, onClick: aller(() => openDeepLink(x.lien)) })),
        })),
        {
          titre: t("Mail"),
          lignes: mail ? [{ cle: "mail", icon: TtpMail, titre: t("Chercher « {q} » dans mes mails", { q: mot }), onClick: aller(() => { requestIntent("cs-mails:chercher", mot); onPage("mails"); }) }] : [],
        },
      ];
  return (
    <Overlay onClose={onClose} label={t("Rechercher")} className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="feuille-groupee flex h-[88dvh] w-full md:h-[640px] max-w-lg flex-col rounded-[24px] bg-background" onClick={(e) => e.stopPropagation()}>
        <div className="shrink-0 px-5 pb-3 pt-8">
          <TitreFeuille className="mb-4">{t("Rechercher")}</TitreFeuille>
          <ChampRecherche value={q} onChange={setQ} placeholder={t("Marque, tâche, document…")} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-8">
          <ResultatsRecherche groupes={groupes} vide={t("Rien pour « {q} ».", { q: mot })} />
        </div>
      </div>
    </Overlay>
  );
}

import { useState, type ReactNode } from "react";
import { BarChart3, Clapperboard, ExternalLink, Euro, Image as ImageIcon, Languages, ListChecks, Palette, RefreshCw, Share, Share2, Store, TriangleAlert, UserRound, Users, type LucideIcon } from "@/components/icons";
import { usePublierSite } from "@/components/publish-site-button";
import { ActionsFiche } from "@/components/ui/actions-fiche";
import { HelpTip } from "@/components/ui/help-tip";
import { GROUPE_LIGNES, LigneReglage, TitreGroupe } from "@/components/ui/ligne-reglage";
import { toast } from "@/components/ui/toast";
import { CREATOR_THEMES, mkCreatorTheme } from "@/lib/mediakitThemes";
import { envNavigateur, partagerLien } from "@/lib/partage";
import { teinteDuNom, type Teinte } from "@/lib/teintes";
import { cn, initials, titleCase } from "@/lib/utils";
import { lienInterne } from "@/lib/mediakitSlug";

/** Les parties d'un media kit : une ligne chacune, qui ouvre sa page. */
export type PartieKit = "chiffres" | "profil" | "photos" | "plateformes" | "audience" | "captures" | "marques" | "couleurs" | "tarifs" | "casting";

const PARTIES: Record<PartieKit, { titre: string; icon: LucideIcon; teinte: Teinte }> = {
  chiffres: { titre: "À corriger", icon: TriangleAlert, teinte: "orange" },
  profil: { titre: "Bio et adresse", icon: UserRound, teinte: "bleu" },
  photos: { titre: "Photos", icon: ImageIcon, teinte: "violet" },
  plateformes: { titre: "Réseaux", icon: Share2, teinte: "rose" },
  audience: { titre: "Audience", icon: Users, teinte: "cyan" },
  captures: { titre: "Captures de stats", icon: BarChart3, teinte: "indigo" },
  marques: { titre: "Marques", icon: Store, teinte: "vert" },
  couleurs: { titre: "Couleurs", icon: Palette, teinte: "orange" },
  tarifs: { titre: "Tarifs", icon: Euro, teinte: "vert" },
  casting: { titre: "Profil casting", icon: ListChecks, teinte: "gris" },
};
/** Ce qu'il faut savoir d'une partie, derrière le « ? » de son titre. */
const AIDES: Partial<Record<PartieKit, string[]>> = {
  profil: ["Le media kit existe aussi en anglais, pour les marques étrangères. Tout est traduit tout seul, sauf la bio.", "Sans bio anglaise, la page anglaise s'affiche sans bio."],
  photos: ["Des portraits en hauteur, c'est le mieux.", "La couverture occupe toute la première page. L'autre photo sert aux pages suivantes."],
  captures: ["Jusqu'à 6 captures de ses statistiques (portée, audience, vues). La marque les voit après ses réseaux."],
  marques: ["Écris le nom comme la marque l'écrit, majuscules comprises."],
  tarifs: ["Prix HT, pour l'agence. Ils ne sont jamais publiés sur le media kit."],
  casting: ["Ce que le créateur accepte de traiter. Le media kit de l'agence s'en sert pour comparer les créateurs."],
};

/** Le titre de la page d'une partie. */
export function TitrePartie({ partie }: { partie: PartieKit }) {
  const aide = AIDES[partie];
  return (
    <div className="flex items-center gap-2">
      <h1 className="page-title text-[28px] leading-tight tracking-title text-foreground">{PARTIES[partie].titre}</h1>
      {aide && <HelpTip title={PARTIES[partie].titre}>{aide.map((x) => <span key={x}>{x}</span>)}</HelpTip>}
    </div>
  );
}

/** La couverture du kit en petit, dans ses vraies couleurs : on voit tout de suite de quoi il s'agit. */
function Couverture({ nom, metier, photo, theme }: { nom: string; metier: string; photo?: string | null; theme?: string | null }) {
  const [cassee, setCassee] = useState(false);
  const t = CREATOR_THEMES.find((x) => x.id === mkCreatorTheme(theme))!;
  const [prenom, ...reste] = titleCase(nom).split(" ");
  return (
    <div className="flex h-[212px] overflow-hidden rounded-[24px] shadow-card" style={{ background: t.paper, color: t.ink }}>
      <div className="flex min-w-0 flex-1 flex-col justify-between p-5">
        <span className="text-[13px] opacity-60">Media kit</span>
        <div className="min-w-0">
          <p className="tracking-[-0.02em] [overflow-wrap:anywhere]" style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: Math.max(prenom.length, ...reste.map((m) => m.length)) > 9 ? 34 : 46, lineHeight: 0.95 }}>
            {prenom}
            {reste.length > 0 && <span className="block italic" style={{ color: t.accent }}>{reste.join(" ")}</span>}
          </p>
          {metier && <p className="mt-2 truncate text-[13px] opacity-60">{metier}</p>}
        </div>
      </div>
      {photo && !cassee ? (
        <img src={photo} alt="" onError={() => setCassee(true)} className="h-full w-[42%] shrink-0 object-cover" />
      ) : (
        <div className={cn("initiales-vives grid w-[42%] shrink-0 place-items-center", `t-${teinteDuNom(nom)}`)} style={{ fontSize: 40 }}>{initials(nom)}</div>
      )}
    </div>
  );
}

/**
 * Le media kit d'un créateur sur téléphone (Marc, 31 déc. 2026 : « beaucoup trop de texte ») : sa
 * couverture, ce qu'on en fait, puis une ligne par partie. Chaque partie a sa page.
 */
export function FicheMediakit({ nom, metier, photo, theme, publicUrl, ugc, valeurs, onOpen }: {
  nom: string;
  metier: string;
  photo?: string | null;
  theme?: string | null;
  publicUrl: string | null;
  ugc?: boolean;
  valeurs: Partial<Record<PartieKit, { valeur?: ReactNode; alerte?: boolean }>>;
  onOpen: (p: PartieKit) => void;
}) {
  const { publier, busy } = usePublierSite();
  const ouvrir = (url: string) => window.open(lienInterne(url), "_blank", "noopener");
  const partager = () => {
    if (!publicUrl) return;
    void partagerLien({ title: `Media kit de ${titleCase(nom)}`, url: publicUrl }, envNavigateur()).then((r) => {
      if (r === "copie") toast("Lien copié ✓");
      else if (r === "echec") toast("Partage impossible");
    });
  };
  const ligne = (id: PartieKit) => <LigneReglage key={id} {...PARTIES[id]} {...valeurs[id]} onClick={() => onOpen(id)} />;
  return (
    <div className="flex flex-col gap-3">
      <Couverture nom={nom} metier={metier} photo={photo} theme={theme} />
      {publicUrl && (
        <ActionsFiche
          actions={[
            { mot: "Voir", nom: "Voir le media kit", icone: ExternalLink, onClick: () => ouvrir(publicUrl) },
            { mot: "Anglais", nom: "Voir la version anglaise", icone: Languages, onClick: () => ouvrir(`${publicUrl}en/`) },
            { mot: "Partager", icone: Share, onClick: partager },
            { mot: busy ? "En cours" : "Publier", nom: "Publier maintenant", icone: RefreshCw, onClick: () => void publier() },
          ]}
          plus={ugc ? [{ key: "ugc", label: "Voir le kit UGC", icon: Clapperboard, onClick: () => ouvrir(`${publicUrl}ugc/`) }] : []}
        />
      )}
      {valeurs.chiffres && <div className={GROUPE_LIGNES}>{ligne("chiffres")}</div>}
      <section>
        <TitreGroupe>Ce que voit la marque</TitreGroupe>
        <div className={GROUPE_LIGNES}>{(["profil", "photos", "plateformes", "audience", "captures", "marques", "couleurs"] as const).map(ligne)}</div>
      </section>
      <section>
        <TitreGroupe>Pour l'agence seulement</TitreGroupe>
        <div className={GROUPE_LIGNES}>{(["tarifs", "casting"] as const).map(ligne)}</div>
      </section>
    </div>
  );
}

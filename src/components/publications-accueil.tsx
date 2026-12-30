import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight } from "@/components/icons";
import { CreatorAvatar } from "@/components/ui/creator-avatar";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { useLiveKey } from "@/lib/useLive";
import { getCache, setCache } from "@/lib/viewCache";
import { publicationsQuiMarchent, type CompteCreateur, type Publication } from "@/lib/publications";
import { supabase } from "@/lib/supabase";
import { fmtCompact } from "@/lib/timeSeries";
import { cn, titleCase } from "@/lib/utils";

type Ligne = { id: string; name: string; status: string | null; photo_url?: string | null; ig_posts?: unknown; tt_posts?: unknown; yt_posts?: unknown; ig?: { feed?: unknown } | null; tt?: { recent?: unknown } | null; yt?: { recent?: unknown } | null };
const tableau = (v: unknown) => (Array.isArray(v) ? v : null);

/** Les dernières publications de chaque créateur, déjà relevées chaque jour par l'app (rien n'est demandé aux réseaux ici). */
function useComptes(actif: boolean): CompteCreateur[] | null {
  const live = useLiveKey();
  const [comptes, setComptes] = useState<CompteCreateur[] | null>(() => getCache("aujourdhui:publications"));
  useEffect(() => {
    if (!actif) return;
    let vivant = true;
    void supabase.from("creators").select("id,name,status,photo_url,ig_posts:ig->feed,tt_posts:tt->recent,yt_posts:yt->recent").then(({ data, error }) => {
      if (!vivant || error) return;
      const lus = ((data as unknown as Ligne[] | null) ?? [])
        .filter((l) => l.status !== "inactif")
        .map((l) => ({
          id: l.id,
          nom: l.name,
          photo: l.photo_url ?? null,
          posts: { instagram: tableau(l.ig_posts ?? l.ig?.feed), tiktok: tableau(l.tt_posts ?? l.tt?.recent), youtube: tableau(l.yt_posts ?? l.yt?.recent) },
        }));
      setComptes(lus);
      setCache("aujourdhui:publications", lus);
    });
    return () => {
      vivant = false;
    };
  }, [actif, live]);
  return comptes;
}

const imageDe = (p: Publication): string | null => (p.image ? supabase.storage.from("avatars").getPublicUrl(p.image).data.publicUrl : (p.couverture ?? null));

/** La flèche qui emmène vers la publication, dans la couleur du réseau (Marc, 30/12/2026). */
const ROND_RESEAU: Record<Publication["reseau"], string> = {
  instagram: "bg-[var(--brand-instagram)] text-white",
  tiktok: "vitre text-foreground",
  youtube: "bg-[#ff0033] text-white",
};

/** Les trois petites barres vertes : ça monte. Elles bougent doucement, sauf si l'appareil demande moins d'animations. */
function Barres() {
  return (
    <span aria-hidden className="barres-son flex h-[18px] items-end gap-[3px]">
      <i style={{ height: "45%" }} />
      <i style={{ height: "100%" }} />
      <i style={{ height: "70%" }} />
    </span>
  );
}

/**
 * Une publication, en pastille allongée (Marc, 30/12/2026 : la forme du lecteur de musique de
 * l'iPhone, en verre clair) : l'image, combien de fois l'habituel, le nom et les vues, puis la flèche :
 * toucher ouvre la publication dans l'app du réseau.
 */
function Carte({ p, seule }: { p: Publication; seule: boolean }) {
  const [cassee, setCassee] = useState(false);
  const src = cassee ? null : imageDe(p);
  const fois = `×${String(p.ratio >= 10 ? Math.round(p.ratio) : p.ratio).replace(".", ",")}`;
  const prenom = titleCase(p.nom).split(" ")[0];
  const chiffre = `${fmtCompact(p.score)} ${p.mesure === "vues" ? "vues" : "réactions"}`;
  return (
    <a
      href={p.url}
      target="_blank"
      rel="noreferrer"
      data-haptic="nav"
      aria-label={`${prenom}, ${chiffre}, ${fois} l'habituel. Ouvrir la publication.`}
      data-cote="long"
      className={cn("tuile-verre flex h-[76px] shrink-0 snap-start items-center gap-3 rounded-full pe-3.5 ps-[18px] transition-opacity active:opacity-70", seule ? "w-full" : "w-[322px]")}
    >
      {/* Pas d'image : la photo du créateur ou ses initiales tiennent la place, jamais un cadre vide. */}
      {src ? (
        <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setCassee(true)} className="relative z-[2] h-12 w-12 shrink-0 rounded-[12px] object-cover" />
      ) : (
        <CreatorAvatar name={p.nom} photoUrl={p.photo} alt="" className="relative z-[2] h-12 w-12 shrink-0 rounded-[12px]" />
      )}
      <span className="relative z-[2] flex shrink-0 items-center gap-1.5">
        <Barres />
        <span className="text-[17px] tabular-nums leading-none">{fois}</span>
      </span>
      <span className="relative z-[2] min-w-0 flex-1 ps-1">
        <span className="block truncate text-[16px] font-medium leading-tight">{prenom}</span>
        <span className="mt-1 flex min-w-0 items-center gap-1 text-[13px] leading-tight tabular-nums text-muted-foreground">
          <PlatformIcon platform={p.reseau} className="h-[13px] w-[13px] shrink-0" />
          <span className="truncate">{chiffre}</span>
        </span>
      </span>
      <span className={cn("relative z-[2] grid h-11 w-11 shrink-0 place-items-center rounded-full", ROND_RESEAU[p.reseau])}>
        <ArrowUpRight className="h-[22px] w-[22px]" />
      </span>
    </a>
  );
}

/** La rangée des publications qui font mieux que d'habitude (accueil de l'app iPhone). Rien ne ressort : pas de rangée. */
export function RangeePublications({ className }: { className?: string }) {
  const comptes = useComptes(true);
  const liste = useMemo(() => publicationsQuiMarchent(comptes ?? [], new Date()), [comptes]);
  if (!liste.length) return null;
  return (
    <section aria-label="Publications qui marchent" className={className}>
      <div className="-mx-4 -mb-6 flex snap-x scroll-px-4 gap-2.5 overflow-x-auto px-4 pb-7 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {liste.map((p) => (
          <Carte key={p.cle} p={p} seule={liste.length === 1} />
        ))}
      </div>
    </section>
  );
}

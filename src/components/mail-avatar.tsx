import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { apresDefilement } from "@/lib/defilement";
import { Lettres } from "@/components/ui/lettres";
import { teinteDuNom } from "@/lib/teintes";
import { cn } from "@/lib/utils";
import { avatarConnu, emailOf, isAgencyEmail, logoImmediat, resolveAvatar, type Avatar } from "@/lib/mailAvatar";

const SIZES = { sm: "h-8 w-8 text-[12px]", md: "h-9 w-9 text-[13px]", lg: "h-10 w-10 text-[14px]" } as const;

/** Images déjà affichées depuis l'ouverture : une ligne qui revient à l'écran montre la sienne sans repasser par la lettre. */
const affichees = new Set<string>();

/**
 * Photo de profil d'un expéditeur, comme dans Gmail : photo de la créatrice,
 * logo TTP, photo Gravatar, logo de la marque, sinon lettre en couleur.
 * L'image n'est cherchée qu'une fois la pastille visible à l'écran.
 * `fallback` remplace la lettre en couleur quand rien n'est trouvé (ex. initiales des Contacts).
 */
export function MailAvatar({
  name, email, agency, size = "md", className, fallback, fallbackClassName, brand, brandDomain,
}: {
  name: string; email?: string | null; agency?: boolean; size?: keyof typeof SIZES; className?: string;
  fallback?: ReactNode; fallbackClassName?: string;
  /** Nom de la marque (Contacts, Prospection) : son logo est cherché si l'adresse ne suffit pas. */
  brand?: string | null;
  /** Site d'entreprise de la marque, appris d'un autre contact (brandDomainFrom). */
  brandDomain?: string | null;
}) {
  const addr = emailOf(email);
  const ref = useRef<HTMLSpanElement | null>(null);
  const [visible, setVisible] = useState(false);
  const [found, setFound] = useState<{ key: string; avatar: Avatar } | null>(null);
  const [chargee, setChargee] = useState<string | null>(null);
  const [broken, setBroken] = useState<string | null>(null);
  const key = `${agency ? "a" : ""}:${addr}|${brand ?? ""}|${brandDomain ?? ""}`;
  const utile = !!(addr || agency || brand);
  // Déjà trouvée un jour : montrée dès le premier affichage. Sinon, le logo du site s'il est connu,
  // sans attendre les recherches plus longues.
  const connue = useMemo(() => (utile ? avatarConnu(addr, !!agency, { brand, brandDomain }) : null), [utile, addr, agency, brand, brandDomain]);
  const idee = useMemo(() => (utile && !agency && !isAgencyEmail(addr) ? logoImmediat(addr, { brand, brandDomain }) : ""), [utile, addr, agency, brand, brandDomain]);

  useEffect(() => {
    const el = ref.current;
    if (!el || visible) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    let vivant = true;
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      // Pas de recherche sous le doigt : une liste qui file garde ses lettres, les logos arrivent quand elle ralentit.
      apresDefilement(() => { if (vivant) setVisible(true); }, 1500);
    }, { rootMargin: "400px" });
    io.observe(el);
    return () => { vivant = false; io.disconnect(); };
  }, [visible]);

  useEffect(() => {
    if (!visible || !utile) return;
    let alive = true;
    void resolveAvatar(addr, !!agency, { brand, brandDomain }).then((avatar) => alive && setFound({ key, avatar }));
    return () => {
      alive = false;
    };
  }, [visible, utile, addr, agency, key, brand, brandDomain]);

  const finale = found?.key === key ? found.avatar : connue;
  const avatar: Avatar = finale !== undefined ? finale : visible && idee ? { url: idee, kind: "logo" } : null;
  const image = avatar && broken !== avatar.url ? avatar : null;
  // La lettre reste dessous tant que l'image n'est pas là : jamais de rond vide.
  const vue = !!image && (chargee === image.url || affichees.has(image.url));
  const label = (name || addr).trim();

  return (
    <span
      ref={ref}
      aria-hidden
      className={cn(
        "relative grid shrink-0 place-items-center overflow-hidden rounded-[32%]",
        SIZES[size],
        className,
        vue ? (image.kind === "logo" ? "bg-white ring-1 ring-black/[0.06]" : "bg-muted") : cn(fallbackClassName, "initiales-vives uppercase", `t-${teinteDuNom(brand || label)}`),
      )}
    >
      {!vue && <Lettres>{fallback !== undefined ? fallback : label.replace(/^[^\p{L}\p{N}]+/u, "").charAt(0) || "?"}</Lettres>}
      {/* Posée d'avance, vide : l'image qui arrive ne fait pas recalculer la liste entière sous le doigt. */}
      {utile && (
        <img
          src={image?.url}
          alt=""
          referrerPolicy="no-referrer"
          decoding="async"
          draggable={false}
          onLoad={(e) => {
            if (!image) return;
            // Un logo de moins de 48 px est flou, ou c'est le globe générique de Google.
            if (image.kind === "logo" && e.currentTarget.naturalWidth < 48) setBroken(image.url);
            else { affichees.add(image.url); setChargee(image.url); }
          }}
          onError={() => { if (image) { affichees.delete(image.url); setBroken(image.url); } }}
          className={cn("absolute inset-0 h-full w-full", image?.kind === "logo" ? "object-contain p-[3px]" : "object-cover", !vue && "opacity-0")}
        />
      )}
    </span>
  );
}

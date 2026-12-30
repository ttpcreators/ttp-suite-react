import type { ComponentType, SVGProps } from "react";
import { InstagramIcon, LinkedInIcon, SnapchatIcon, TikTokIcon, XIcon, YouTubeIcon } from "@/components/ui/canal-icons";

/** Les vrais logos, dans leurs couleurs, partout dans l'app (Marc, 30 déc. 2026). */
const LOGOS: Record<string, ComponentType<SVGProps<SVGSVGElement>>> = {
  instagram: InstagramIcon, tiktok: TikTokIcon, youtube: YouTubeIcon, linkedin: LinkedInIcon, x: XIcon, snapchat: SnapchatIcon,
};

/** Libellé/texte de plateforme → clé connue (instagram/tiktok/youtube/x/snapchat/linkedin), ou null. */
export function platformKey(s: string | null | undefined): keyof typeof LOGOS | null {
  const t = (s ?? "").toLowerCase().trim();
  if (!t) return null;
  if (t.includes("insta")) return "instagram";
  if (t.includes("tiktok") || t.includes("tik tok")) return "tiktok";
  if (t.includes("youtube") || t === "yt") return "youtube";
  if (t.includes("snap")) return "snapchat";
  if (t.includes("linkedin")) return "linkedin";
  if (t === "x" || t.includes("twitter") || /(^|\s)x($|\s)/.test(t)) return "x";
  return null;
}

/** Icône du réseau social (vrai logo). Rend null si la plateforme n'est pas reconnue. */
export function PlatformIcon({
  platform,
  className = "h-4 w-4",
  ...props
}: { platform: string } & Omit<SVGProps<SVGSVGElement>, "viewBox" | "fill">) {
  const key = platformKey(platform);
  if (!key) return null;
  const Logo = LOGOS[key];
  // Le logo remplit sa boîte : à 14 px, chaque pixel compte.
  return <Logo viewBox={key === "youtube" ? "0 0 24 24" : "2 2 20 20"} className={className} {...props} />;
}

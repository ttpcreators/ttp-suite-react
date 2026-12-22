import { useId, type SVGProps } from "react";
import type { LucideIcon } from "lucide-react";

/*
 * Icônes des canaux (Marc, 22/12/2026 : « si il s'agit de WhatsApp je veux l'icône WhatsApp,
 * Instagram idem »). Les logos des marques, avec leurs vraies couleurs.
 */

export function WhatsAppIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden {...props}>
      <path d="M12 2.6a9.4 9.4 0 0 0-8.1 14.2L2.6 21.4l4.7-1.2A9.4 9.4 0 1 0 12 2.6Z" fill="#25D366" />
      <path
        d="M9.1 7.4c-.2-.4-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.3.3-.9.9-.9 2.2s.9 2.5 1 2.7c.2.2 1.8 2.8 4.4 3.8 2.1.8 2.6.7 3 .6.5 0 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.6-.3l-1.9-.9c-.3-.1-.4-.1-.6.1l-.8 1c-.2.2-.3.2-.6.1-.3-.1-1.2-.4-2.2-1.4-.8-.7-1.4-1.6-1.5-1.9-.2-.3 0-.4.1-.5l.4-.5c.1-.2.2-.3.3-.5v-.5l-.8-2Z"
        fill="#fff"
      />
    </svg>
  );
}

export function InstagramIcon(props: SVGProps<SVGSVGElement>) {
  // Le vrai logo (Marc, 22/12) : le dégradé de la marque, jaune en bas à gauche vers violet en haut.
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden {...props}>
      <defs>
        <radialGradient id={`ig-a-${id}`} cx="0.28" cy="1.08" r="1.25">
          <stop offset="0" stopColor="#FFDD55" />
          <stop offset="0.1" stopColor="#FFDD55" />
          <stop offset="0.5" stopColor="#FF543E" />
          <stop offset="1" stopColor="#C837AB" />
        </radialGradient>
        <radialGradient id={`ig-b-${id}`} cx="-0.17" cy="0.07" r="0.65">
          <stop offset="0" stopColor="#3771C8" />
          <stop offset="0.13" stopColor="#3771C8" />
          <stop offset="1" stopColor="#6600FF" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="2" y="2" width="20" height="20" rx="5.8" fill={`url(#ig-a-${id})`} />
      <rect x="2" y="2" width="20" height="20" rx="5.8" fill={`url(#ig-b-${id})`} />
      <rect x="5.9" y="5.9" width="12.2" height="12.2" rx="3.6" stroke="#fff" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="2.95" stroke="#fff" strokeWidth="1.6" />
      <circle cx="15.5" cy="8.5" r="0.85" fill="#fff" />
    </svg>
  );
}

export function GmailIcon(props: SVGProps<SVGSVGElement>) {
  // Le « M » de Gmail dans ses quatre couleurs (Marc, 22/12 : « pour mail je veux l'icône Gmail »).
  return (
    <svg viewBox="52 42 88 66" fill="none" aria-hidden {...props}>
      <path fill="#4285f4" d="M58 108h14V74L52 59v43c0 3.32 2.69 6 6 6" />
      <path fill="#34a853" d="M120 108h14c3.32 0 6-2.69 6-6V59l-20 15" />
      <path fill="#fbbc04" d="M120 48v26l20-15v-8c0-7.42-8.47-11.65-14.4-7.2" />
      <path fill="#ea4335" d="M72 74V48l24 18 24-18v26L96 92" />
      <path fill="#c5221f" d="M52 51v8l20 15V48l-5.6-4.2c-5.94-4.45-14.4-.22-14.4 7.2" />
    </svg>
  );
}

/** Les mêmes logos là où l'app attend une icône de la bibliothèque (menus d'actions,
 *  listes) : même forme que les icônes maison de ttp-icons.tsx. */
export const WhatsAppGlyph = WhatsAppIcon as unknown as LucideIcon;
export const InstagramGlyph = InstagramIcon as unknown as LucideIcon;

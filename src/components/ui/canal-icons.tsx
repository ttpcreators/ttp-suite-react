import type { SVGProps } from "react";

/*
 * Icônes des canaux (Marc, 22/12/2026 : « si il s'agit de WhatsApp je veux l'icône WhatsApp,
 * Instagram idem »). Dessins simples à plat, dans la couleur de chaque marque (pas de dégradé).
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
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden {...props}>
      <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" fill="#D62976" />
      <rect x="6" y="6" width="12" height="12" rx="3.6" stroke="#fff" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="2.9" stroke="#fff" strokeWidth="1.6" />
      <circle cx="15.4" cy="8.6" r="0.9" fill="#fff" />
    </svg>
  );
}

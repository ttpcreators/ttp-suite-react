import { cn } from "@/lib/utils";

/*
 * La peluche : l'image de tous les agents IA et d'Alfred (Marc, 29 déc. 2026, à la place des
 * figurines et du carré noir au robot). Détourée : le fond suit le thème.
 */
export const PHOTO_AGENT = `${import.meta.env?.BASE_URL ?? "/"}agents/peluche.webp`;

/** Photo de profil d'un agent IA. `className` donne la taille et l'arrondi. */
export function AgentAvatar({ name, className }: { name?: string; className?: string }) {
  return (
    <span className={cn("relative block shrink-0 overflow-hidden rounded-[16px] bg-muted", className)}>
      <img src={PHOTO_AGENT} alt={name ? `Photo de ${name}` : ""} draggable={false} className="h-full w-full object-cover" />
    </span>
  );
}

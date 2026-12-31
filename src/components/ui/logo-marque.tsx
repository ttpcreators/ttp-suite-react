import { MailAvatar } from "@/components/mail-avatar";
import { brandInitials } from "@/lib/mailAvatar";
import { cn } from "@/lib/utils";

/** Le logo d'une marque en tête de ligne ; ses initiales en couleur tant qu'il n'est pas trouvé. */
export function LogoMarque({ marque, domaine, email, className }: { marque: string; domaine?: string | null; email?: string | null; className?: string }) {
  return <MailAvatar name={marque} brand={marque} brandDomain={domaine} email={email} fallback={brandInitials(marque || "?")} className={cn("h-[42px] w-[42px] rounded-[13px] text-[13px]", className)} />;
}

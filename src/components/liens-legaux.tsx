import { Fragment } from "react";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/*
 * Confidentialité, suppression des données et mentions légales : les pages du site, à portée de
 * main dans l'app (Apple l'exige) et sur l'écran de connexion. Téléphone : espacés sans point, qui resterait seul en fin de ligne.
 */
const SITE = "https://ttpcreators.pro";
const LIENS = [
  { label: "Confidentialité", url: `${SITE}/confidentialite/` },
  { label: "Supprimer mes données", url: `${SITE}/confidentialite/#suppression` },
  { label: "Mentions légales", url: `${SITE}/mentions-legales/` },
];

export function LiensLegaux({ className }: { className?: string }) {
  const t = useT();
  return (
    <p className={cn("flex flex-wrap items-center justify-center gap-x-2.5 text-[12px] md:gap-x-1.5 text-muted-foreground", className)}>
      {LIENS.map((l, i) => (
        <Fragment key={l.url}>
          {i > 0 && <span aria-hidden className="max-md:hidden">·</span>}
          <a href={l.url} target="_blank" rel="noreferrer" className="whitespace-nowrap py-2 iphone:py-3 underline-offset-4 transition-colors hover:text-foreground hover:underline active:opacity-60">{t(l.label)}</a>
        </Fragment>
      ))}
    </p>
  );
}

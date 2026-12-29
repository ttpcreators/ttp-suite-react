import type { ComponentType, ReactNode } from "react";
import {
  AlignLeft, AtSign, Ban, BarChart3, Bell, Binoculars, Bookmark, BriefcaseBusiness, Building2, Cake, CalendarDays, Camera,
  CheckCircle2, CircleDot, Clapperboard, Clock, Compass, Dumbbell, Euro, Eye, FileSignature, FileText, Flag, Gauge, Gift,
  Globe, Handshake, Hash, Heart, HelpCircle, House, ImageIcon, KeyRound, Landmark, Languages, Lightbulb, Link2, ListChecks, ListFilter,
  Lock, Mail, MapPin, Megaphone, MessageSquare, Mic, MousePointerClick, Paperclip, PawPrint, PenLine, Percent, Phone,
  Share2, Smartphone, Star, StickyNote, Store, Tag, Target, Timer, TrendingUp, Type, User, Users,
} from "@/components/icons";
import { InstagramIcon } from "@/components/ui/canal-icons";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { iconeChamp, type NomIconeChamp } from "@/lib/iconeChamp";
import { cn } from "@/lib/utils";

type Dessin = ComponentType<{ className?: string }>;

const TikTok: Dessin = ({ className }) => <PlatformIcon platform="tiktok" className={cn("text-foreground", className)} />;
const YouTube: Dessin = ({ className }) => <PlatformIcon platform="youtube" className={cn("text-[#ff0000]", className)} />;

const DESSINS: Record<NomIconeChamp, Dessin> = {
  Instagram: InstagramIcon, TikTok, YouTube,
  AlignLeft, AtSign, Ban, BarChart3, Bell, Binoculars, Bookmark, BriefcaseBusiness, Building2, Cake, CalendarDays, Camera,
  CheckCircle2, CircleDot, Clapperboard, Clock, Compass, Dumbbell, Euro, Eye, FileSignature, FileText, Flag, Gauge, Gift,
  Globe, Handshake, Hash, Heart, HelpCircle, House, ImageIcon, KeyRound, Landmark, Languages, Lightbulb, Link2, ListChecks, ListFilter,
  Lock, Mail, MapPin, Megaphone, MessageSquare, Mic, MousePointerClick, Paperclip, PawPrint, PenLine, Percent, Phone,
  Share2, Smartphone, Star, StickyNote, Store, Tag, Target, Timer, TrendingUp, Type, User, Users,
};

/** L'icône seule, pour une ligne qui place elle-même son dessin (« Suivi » dans la fiche iPhone). */
export function IconeTitre({ titre, className }: { titre: string; className?: string }) {
  const Icone = DESSINS[iconeChamp(titre, true)];
  return <Icone className={className} />;
}

/**
 * Le titre d'un champ, avec son icône à gauche. À poser dans le `<span>` ou le `<label>` qui porte
 * déjà la taille et la couleur du titre. L'icône vient du titre (`src/lib/iconeChamp.ts`) ;
 * `icone` la remplace quand la page en veut une autre. `lecture` : le titre d'une ligne qu'on lit
 * (« Ville : Lyon »), pas d'un champ où écrire.
 */
export function TitreChamp({ children, titre, icone, lecture }: { children: ReactNode; titre?: string; icone?: Dessin; lecture?: boolean }) {
  const Icone = icone ?? DESSINS[iconeChamp(titre ?? (Array.isArray(children) ? children : [children]).filter((c) => typeof c === "string").join(" "), lecture)];
  return (
    <span className="flex min-w-0 items-start gap-[0.45em]">
      {/* Calée sur la première ligne du titre, même s'il en prend deux. */}
      <Icone className="mt-[calc((1lh-1.25em)/2)] h-[1.25em] w-[1.25em] shrink-0" />
      <span className="min-w-0">{children}</span>
    </span>
  );
}

import { useEffect, useState } from "react";
import { Lettres } from "@/components/ui/lettres";
import { teinteDuNom } from "@/lib/teintes";
import { cn, initials } from "@/lib/utils";


export function CreatorAvatar({
  name,
  photoUrl,
  className,
  alt,
}: {
  name: string;
  photoUrl?: string | null;
  className?: string;
  alt?: string;
}) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [photoUrl]);

  if (!photoUrl || broken) {
    return (
      <div className={cn("initiales-vives grid place-items-center", `t-${teinteDuNom(name)}`, className)}>
        <Lettres>{initials(name)}</Lettres>
      </div>
    );
  }
  return (
    <img
      src={photoUrl}
      alt={alt ?? name}
      onError={() => setBroken(true)}
      className={cn("object-cover", className)}
    />
  );
}

import { useSyncExternalStore } from "react";
import { copyAgeFor, subscribeCopies } from "./viewCache";

/**
 * Date de la copie de l'appareil encore affichée par une page (clés `PAGE_COPY_KEYS` de
 * `viewCopy.ts`), ou null dès que le réseau a répondu pour l'une d'elles.
 */
export function useCopyAge(keys: readonly string[]): number | null {
  const sig = keys.join("|");
  return useSyncExternalStore(
    subscribeCopies,
    () => copyAgeFor(sig ? sig.split("|") : []),
    () => null,
  );
}

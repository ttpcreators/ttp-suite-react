/**
 * Transport navigateur (XMLHttpRequest) de l'envoi résumable : les trois demandes TUS
 * (POST, PATCH, HEAD) vers Supabase Storage, avec l'avancement octet par octet de chaque
 * morceau. La logique (morceaux, reprise, essais) est dans `envoiResumable.ts`, testée.
 *
 * Pas d'import de `supabase.ts` : le jeton de la session est demandé à chaque demande par
 * `jeton()` (rafraîchi par la librairie s'il a expiré pendant un long envoi).
 *
 * Une connexion qui ne répond plus (tunnel, réseau très faible) ne lève pas toujours d'erreur :
 * sans aucun octet parti pendant `inactifMs` (45 s), la demande est coupée et traitée comme une
 * coupure (statut 0), donc reprise. Une fois tout le morceau confié au téléphone, la réponse
 * peut tarder le temps que le réseau écoule ce qui attend encore : on lui laisse `reponseMs`
 * (2 min) avant de couper, pour ne jamais couper un envoi lent mais vivant.
 */
import { lireOffset, type ReponseTus, type TransportTus } from "./envoiResumable";

export type OptionsXhr = {
  endpoint: string;
  fichier: Blob;
  jeton: () => Promise<string | null>;
  /** En-tête x-upsert : false (un dépôt ne remplace jamais un fichier). */
  upsert?: boolean;
  /** Délai sans aucun octet parti avant de couper la demande (45 s par défaut). */
  inactifMs?: number;
  /** Délai d'attente de la réponse une fois le corps parti (2 min par défaut). */
  reponseMs?: number;
};

/** Garde contre une connexion muette : coupe `xhr` après `inactifMs` sans signe de vie, ou
 *  `reponseMs` une fois le corps parti. Rend la fonction qui arrête la garde. */
function garde(xhr: XMLHttpRequest, inactifMs: number, reponseMs: number): () => void {
  let dernier = Date.now();
  let limite = inactifMs;
  const vivant = () => {
    dernier = Date.now();
  };
  xhr.upload.addEventListener("progress", vivant);
  xhr.upload.addEventListener("load", () => {
    vivant();
    limite = Math.max(inactifMs, reponseMs);
  });
  xhr.addEventListener("progress", vivant);
  const minuteur = setInterval(() => {
    if (Date.now() - dernier > limite) xhr.abort();
  }, 2000);
  return () => clearInterval(minuteur);
}

export function transportXhr(o: OptionsXhr): TransportTus {
  const inactifMs = o.inactifMs ?? 45_000;
  const reponseMs = o.reponseMs ?? 120_000;
  const demande = async (methode: "POST" | "PATCH" | "HEAD", url: string, entetes: Record<string, string>, corps: Blob | null, onOctets?: (n: number) => void): Promise<ReponseTus> => {
    let jeton: string | null = null;
    try {
      jeton = await o.jeton();
    } catch {
      jeton = null;
    }
    return new Promise<ReponseTus>((resolve) => {
      const xhr = new XMLHttpRequest();
      let fini = false;
      const arreterGarde = garde(xhr, inactifMs, reponseMs);
      const finir = (r: ReponseTus) => {
        if (fini) return;
        fini = true;
        arreterGarde();
        resolve(r);
      };
      const coupe = () => finir({ status: 0, offset: null, location: null, corps: "" });
      try {
        xhr.open(methode, url);
        xhr.setRequestHeader("Tus-Resumable", "1.0.0");
        if (jeton) xhr.setRequestHeader("authorization", `Bearer ${jeton}`);
        xhr.setRequestHeader("x-upsert", o.upsert ? "true" : "false");
        for (const [k, v] of Object.entries(entetes)) xhr.setRequestHeader(k, v);
        xhr.upload.onprogress = (e) => onOctets?.(e.loaded);
        xhr.onload = () =>
          finir({
            status: xhr.status,
            offset: lireOffset(xhr.getResponseHeader("Upload-Offset")),
            location: xhr.getResponseHeader("Location"),
            corps: String(xhr.responseText ?? ""),
          });
        xhr.onerror = coupe;
        xhr.onabort = coupe;
        xhr.ontimeout = coupe;
        xhr.send(corps);
      } catch {
        coupe();
      }
    });
  };
  return {
    creer: (taille, metadonnees) => demande("POST", o.endpoint, { "Upload-Length": String(taille), "Upload-Metadata": metadonnees }, null),
    envoyer: (url, debut, fin, onOctets) =>
      demande("PATCH", url, { "Upload-Offset": String(debut), "Content-Type": "application/offset+octet-stream" }, o.fichier.slice(debut, fin), onOctets),
    position: (url) => demande("HEAD", url, {}, null),
  };
}

/**
 * Envoi en une fois vers une URL d'envoi signée (fichiers de 6 Mo au plus), avec l'avancement
 * (0 à 1). Statut et corps gardés : un refus « trop gros » (413) n'est pas une coupure (0).
 * Même garde que ci-dessus contre une connexion qui ne répond plus.
 */
export function envoyerSigneXhr(url: string, fichier: Blob, type: string, onPct: (n: number) => void, inactifMs = 45_000, reponseMs = 120_000): Promise<{ ok: boolean; status: number; body: string }> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    let fini = false;
    const arreterGarde = garde(xhr, inactifMs, reponseMs);
    const finir = (r: { ok: boolean; status: number; body: string }) => {
      if (fini) return;
      fini = true;
      arreterGarde();
      resolve(r);
    };
    const coupe = () => finir({ ok: false, status: 0, body: "" });
    try {
      xhr.open("PUT", url);
      xhr.setRequestHeader("content-type", type || "application/octet-stream");
      xhr.setRequestHeader("x-upsert", "false");
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && e.total > 0) onPct(e.loaded / e.total);
      };
      xhr.onload = () => finir({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, body: String(xhr.responseText ?? "") });
      xhr.onerror = coupe;
      xhr.onabort = coupe;
      xhr.ontimeout = coupe;
      xhr.send(fichier);
    } catch {
      coupe();
    }
  });
}

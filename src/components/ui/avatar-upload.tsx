import { Lettres } from "@/components/ui/lettres";
import { teinteDuNom } from "@/lib/teintes";
import { downscaleImage } from "@/components/ui/image-field";
import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import { isAvatarImage } from "@/lib/safeUrl";
import { Spin } from "@/components/ui/loader";
import { Camera } from "@/components/icons";
import { supabase } from "@/lib/supabase";
import { cheminAvatar, extensionImage } from "@/lib/fichierSur";
import { dbUpdate } from "@/lib/db";
import { invalidateCreators } from "@/lib/useCreators";
import { initials } from "@/lib/utils";
import { toast } from "@/components/ui/toast";
import { useT } from "@/lib/i18n";

function slug(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/**
 * Photo de profil éditable. Upload dans le bucket `avatars` (public) puis écrit
 * l'URL dans `creators.photo_url`. Comme l'agence ET le portail lisent ce même
 * champ, la nouvelle photo apparaît partout (cross-device) au prochain
 * rafraîchissement. Fallback initiales si l'image ne charge pas (ancienne URL
 * 402). Accessible au clavier (Entrée/Espace) quand éditable.
 */
export function AvatarUpload({
  creatorId,
  name,
  photoUrl,
  size = 56,
  rounded = "rounded-2xl",
  editable = true,
  onUploaded,
}: {
  creatorId: string | undefined;
  name: string;
  photoUrl: string | null;
  size?: number;
  rounded?: string;
  editable?: boolean;
  onUploaded?: (url: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [broken, setBroken] = useState(false);
  const t = useT();
  useEffect(() => setBroken(false), [photoUrl]);

  const interactive = editable && !!creatorId;
  const pick = () => {
    if (!busy && interactive) inputRef.current?.click();
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // permet de re-choisir le même fichier
    if (!file || !creatorId) return;
    if (!isAvatarImage(file)) {
      toast(t("Choisis une image"));
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      toast(t("Image trop lourde (max 25 Mo)"));
      return;
    }
    setBusy(true);
    // Une photo d'iPhone pèse 3 à 5 Mo : réduite avant l'envoi, elle s'affiche tout de suite partout.
    const reduite = await downscaleImage(file, 1200, "image/jpeg", 0.88).catch(() => null);
    const envoi: Blob = reduite && reduite.size < file.size ? reduite : file;
    const ext = envoi === file ? extensionImage(file) : "jpg";
    // Rangé dans le dossier du compte qui dépose (creators/<id>/…, règle avatars_obj_insert).
    const { data: sess } = await supabase.auth.getSession();
    const path = cheminAvatar(sess.session?.user.id, `${slug(name) || "creator"}/${Date.now()}.${ext}`);
    // Chemin horodaté = toujours unique → INSERT pur (upsert:false). Les créateurs
    // ont le droit d'INSÉRER dans `avatars`, mais pas d'UPDATE (réservé à l'agence) ;
    // upsert:true pouvait donc échouer côté créateur depuis le durcissement du bucket.
    const { error: upErr } = await supabase.storage
      .from("avatars")
      .upload(path, envoi, { upsert: false, cacheControl: "31536000", contentType: envoi.type });
    if (upErr) {
      setBusy(false);
      console.warn("[avatar] upload", upErr);
      toast(t("Échec de l'upload : {error}", { error: (upErr.message || t("réessaie")).slice(0, 80) }));
      return;
    }
    const { data } = supabase.storage.from("avatars").getPublicUrl(path);
    const url = data.publicUrl;
    const ok = await dbUpdate("creators", creatorId, { photo_url: url });
    setBusy(false);
    if (!ok) {
      toast(t("Photo envoyée mais non enregistrée (droits ?)"));
      return;
    }
    setBroken(false);
    invalidateCreators();
    onUploaded?.(url);
    toast(t("Photo mise à jour ✓"));
  };

  const px = { width: size, height: size };
  return (
    <div
      className={"group relative shrink-0 " + (interactive ? "cursor-pointer" : "")}
      style={px}
      onClick={pick}
      role={interactive ? "button" : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-label={interactive ? t("Changer la photo de {name}", { name }) : undefined}
      aria-busy={busy || undefined}
      onKeyDown={
        interactive
          ? (ev: KeyboardEvent) => {
              if (ev.key === "Enter" || ev.key === " ") {
                ev.preventDefault();
                pick();
              }
            }
          : undefined
      }
    >
      {photoUrl && !broken ? (
        <img
          src={photoUrl}
          alt={name}
          onError={() => setBroken(true)}
          className={"h-full w-full object-cover " + rounded}
          style={px}
        />
      ) : (
        <div
          className={`initiales-vives t-${teinteDuNom(name)} grid h-full w-full place-items-center ` + rounded}
          style={px}
        >
          <Lettres>{initials(name)}</Lettres>
        </div>
      )}
      {interactive && (
        <div
          className={
            "absolute inset-0 grid place-items-center bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100 " +
            rounded +
            (busy ? " opacity-100" : "")
          }
        >
          {busy ? <Spin size={20} /> : <Camera className="h-[18px] w-[18px]" />}
        </div>
      )}
      <input ref={inputRef} type="file" accept="image/*" aria-label={t("Fichier photo")} onChange={onFile} className="hidden" />
    </div>
  );
}

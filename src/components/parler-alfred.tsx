/**
 * « Demander à Alfred » (menu « + », fiche d'un créateur) : la discussion Telegram s'ouvre tout de
 * suite. La première fois, une feuille demande où il répond ; le choix vaut ensuite pour ce compte,
 * sur tous ses appareils (src/lib/alfredTelegram.ts).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { FeuilleFormulaire, TextField } from "@/components/ui/form";
import { toast } from "@/components/ui/toast";
import { choixDe, lienTelegram, lireTelegram, nomDuBot, type ChoixAlfred, type ReglageTelegram } from "@/lib/alfredTelegram";
import { estAppNative } from "@/lib/appNative";
import { supabase } from "@/lib/supabase";

/** Dans l'app iPhone, un lien vers un autre site sort de lui-même vers Telegram, même après une attente. */
function ouvrirTelegram(bot: string, message?: string) {
  const lien = lienTelegram(bot, message);
  if (estAppNative()) window.location.href = lien;
  else window.open(lien, "_blank", "noopener,noreferrer");
}

const EVT = "ttp-parler-alfred";

/** `message` : le début du message, quand on part d'une fiche. */
export function parlerAlfred(message?: string): void {
  window.dispatchEvent(new CustomEvent(EVT, { detail: message ?? "" }));
}

const agents = () => supabase.schema("agent").from("agents");
const lireAlfred = () => agents().select("id, reglages").or("slug.eq.talent-manager,nom.ilike.Alfred").limit(1);
type Ligne = { id: string; reglages: Record<string, unknown> | null };

/** Monté une fois dans l'app, pour les fondateurs. `versApp` : la page Agents. */
export function ParlerAlfredHost({ versApp }: { versApp: () => void }) {
  const [compte, setCompte] = useState("");
  const [reglage, setReglage] = useState<ReglageTelegram | null>(null);
  const [demande, setDemande] = useState<string | null>(null);
  const [bot, setBot] = useState("");
  const [busy, setBusy] = useState(false);

  const charger = useCallback(async () => {
    const [{ data: s }, { data }] = await Promise.all([supabase.auth.getSession(), lireAlfred()]);
    setCompte(s.session?.user.id ?? "");
    const ligne = (data as Ligne[] | null)?.[0];
    if (ligne) setReglage(lireTelegram(ligne.reglages));
  }, []);
  useEffect(() => {
    void charger();
  }, [charger]);

  const etat = useRef({ compte, reglage, versApp });
  etat.current = { compte, reglage, versApp };
  useEffect(() => {
    const ouvrir = (e: Event) => {
      const message = String((e as CustomEvent<string>).detail ?? "");
      const { compte: id, reglage: r, versApp: app } = etat.current;
      // Réglage pas lu (hors ligne, première seconde) : la page Agents, qui sait aussi lui écrire.
      if (!r || !id) return app();
      const choix = choixDe(r, id);
      if (choix === "telegram") ouvrirTelegram(r.bot, message);
      else if (choix === "app") app();
      else {
        setBot(r.bot ? `@${r.bot}` : "");
        setDemande(message);
      }
    };
    window.addEventListener(EVT, ouvrir);
    return () => window.removeEventListener(EVT, ouvrir);
  }, []);

  if (demande === null) return null;

  const choisir = async (choix: ChoixAlfred) => {
    const nom = nomDuBot(bot);
    if (choix === "telegram" && !nom) return toast("Écris le nom de son bot, par exemple @nom_bot");
    if (busy) return;
    setBusy(true);
    // Relu juste avant d'écrire : ses heures, ses règles et ses commandes vivent dans le même champ.
    const { data, error: eLu } = await lireAlfred();
    const ligne = (data as Ligne[] | null)?.[0];
    if (eLu || !ligne) {
      setBusy(false);
      return toast("Choix non enregistré, réessaie");
    }
    const avant = lireTelegram(ligne.reglages);
    const neuf: ReglageTelegram = { bot: nom || avant.bot, comptes: { ...avant.comptes, [compte]: choix } };
    const { data: ecrit, error } = await agents().update({ reglages: { ...(ligne.reglages ?? {}), telegram: neuf } }).eq("id", ligne.id).select("id");
    setBusy(false);
    if (error || !ecrit?.length) return toast("Choix non enregistré, réessaie");
    setReglage(neuf);
    setDemande(null);
    if (choix === "app") versApp();
    else ouvrirTelegram(neuf.bot, demande);
  };

  return (
    <FeuilleFormulaire
      title="Parler à Alfred"
      submitLabel="Ouvrir"
      disabled={busy || !nomDuBot(bot)}
      onClose={() => setDemande(null)}
      onSubmit={(e) => {
        e.preventDefault();
        void choisir("telegram");
      }}
    >
      <TextField label="Son nom sur Telegram" value={bot} onChange={setBot} placeholder="@nom_bot" keyboard="handle" />
      <p className="px-1 text-[13px] leading-snug text-muted-foreground">Dans Telegram, touche la photo d'Alfred : son nom commence par @. À faire une seule fois.</p>
      <button type="button" disabled={busy} onClick={() => void choisir("app")} className="h-[52px] rounded-[16px] bg-surface text-[17px] text-primary">
        Rester dans l'app
      </button>
    </FeuilleFormulaire>
  );
}

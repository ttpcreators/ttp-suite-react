/**
 * « Demander à Alfred » (menu « + », fiche d'un créateur) : la discussion Telegram de SON assistant
 * s'ouvre tout de suite. La première fois, une feuille demande où il répond, et son prénom si ce n'est
 * pas Alfred ; cela vaut ensuite pour ce compte, sur tous ses appareils (src/lib/assistant.ts).
 */
import { useEffect, useRef, useState } from "react";
import { FeuilleFormulaire, TextField } from "@/components/ui/form";
import { toast } from "@/components/ui/toast";
import { lienTelegram, nomDuBot, type ChoixAlfred } from "@/lib/alfredTelegram";
import { prenomAssistant } from "@/lib/assistant";
import { estAppNative } from "@/lib/appNative";
import { noterAssistant, useAssistant } from "@/lib/useAssistant";

/** Dans l'app iPhone, un lien vers un autre site sort de lui-même vers Telegram, même après une attente. */
function ouvrirTelegram(bot: string, message?: string) {
  const lien = lienTelegram(bot, message);
  if (estAppNative()) window.location.href = lien;
  else window.open(lien, "_blank", "noopener,noreferrer");
}

const EVT = "ttp-parler-alfred";

type Demande = { message: string; regler?: boolean };

/** `message` : le début du message, quand on part d'une fiche. */
export function parlerAlfred(message?: string): void {
  window.dispatchEvent(new CustomEvent<Demande>(EVT, { detail: { message: message ?? "" } }));
}

/** Rouvre la feuille pour changer le prénom ou le bot. */
export function reglerAssistant(): void {
  window.dispatchEvent(new CustomEvent<Demande>(EVT, { detail: { message: "", regler: true } }));
}

/** Monté une fois dans l'app, pour les fondateurs. `versApp` : la page Agents. */
export function ParlerAlfredHost({ versApp }: { versApp: () => void }) {
  const lui = useAssistant();
  const [demande, setDemande] = useState<string | null>(null);
  const [bot, setBot] = useState("");
  const [prenom, setPrenom] = useState("");
  const [busy, setBusy] = useState(false);

  const etat = useRef({ lui, versApp });
  etat.current = { lui, versApp };
  useEffect(() => {
    const ouvrir = (e: Event) => {
      const { message, regler } = (e as CustomEvent<Demande>).detail;
      const { lui: a, versApp: app } = etat.current;
      // Réglage pas lu (hors ligne, première seconde) : la page Agents, qui sait aussi lui écrire.
      if (a.alfred === null) return app();
      if (!regler && a.nomme && a.choix === "telegram") ouvrirTelegram(a.bot, message);
      else if (!regler && a.nomme && a.choix === "app") app();
      else {
        setBot(a.bot ? `@${a.bot}` : "");
        setPrenom(a.nomme ? a.nom : "");
        setDemande(message);
      }
    };
    window.addEventListener(EVT, ouvrir);
    return () => window.removeEventListener(EVT, ouvrir);
  }, []);

  if (demande === null) return null;

  // Alfred a déjà son prénom : seul celui d'un autre assistant se demande.
  const demanderPrenom = !lui.alfred;
  const nomBot = nomDuBot(bot);
  const pret = !!nomBot && (!demanderPrenom || !!prenomAssistant(prenom));

  const choisir = async (choix: ChoixAlfred) => {
    if (busy) return;
    setBusy(true);
    const ok = await noterAssistant(lui.compte, { nom: demanderPrenom ? prenom : "", bot, choix });
    setBusy(false);
    if (!ok) return toast("Choix non enregistré, réessaie");
    setDemande(null);
    if (choix === "app") versApp();
    else ouvrirTelegram(nomBot, demande);
  };

  return (
    <FeuilleFormulaire
      title={lui.nomme ? `Parler à ${lui.nom}` : "Ton assistant"}
      submitLabel="Ouvrir"
      disabled={busy || !pret}
      onClose={() => setDemande(null)}
      onSubmit={(e) => {
        e.preventDefault();
        void choisir("telegram");
      }}
    >
      {demanderPrenom && <TextField label="Son prénom" value={prenom} onChange={setPrenom} placeholder="Le prénom de ton bot" />}
      <TextField label="Son nom sur Telegram" value={bot} onChange={setBot} placeholder="@nom_bot" keyboard="handle" />
      <p className="px-1 text-[13px] leading-snug text-muted-foreground">Dans Telegram, touche sa photo : son nom commence par @. À faire une seule fois.</p>
      {lui.alfred && (
        <button type="button" disabled={busy} onClick={() => void choisir("app")} className="h-[52px] rounded-[16px] bg-surface text-[17px] text-primary">
          Rester dans l'app
        </button>
      )}
    </FeuilleFormulaire>
  );
}

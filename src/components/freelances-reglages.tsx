import { useEffect, useState, type ReactNode } from "react";
import { Copy, Plus, Unplug } from "@/components/icons";
import { CreatorMultiPicker } from "@/components/ui/creator-multi-picker";
import { StatusPill } from "@/components/ui/status-pill";
import { HelpTip } from "@/components/ui/help-tip";
import { askConfirm } from "@/components/ui/action-menu";
import { toast } from "@/components/ui/toast";
import { useCreators } from "@/lib/useCreators";
import { cn, titleCase } from "@/lib/utils";
import { fmtDay, fmtDayTime } from "@/lib/dates";
import { actionJournal, messageInvitation, motDePasseProvisoire } from "@/lib/freelance";
import {
  inviterFreelance, lireFreelances, reglerCreateurs, rendreAcces, retirerAcces, traiterBrouillon,
  type FreelanceCompte, type LectureFreelances,
} from "@/lib/freelanceDb";

/**
 * Réglages › Freelances (fondateurs, 20/12) : inviter un talent manager externe, choisir
 * ses créateurs, lui retirer l'accès en un clic, valider ses brouillons et lire son
 * journal. Tout passe par les fonctions SQL freelance_* (réservées aux fondateurs) et
 * create-access. Avant le SQL : un message, rien ne casse.
 */

function Carte({ titre, aide, droite, children }: { titre: string; aide?: ReactNode; droite?: ReactNode; children?: ReactNode }) {
  return (
    <section className="rounded-[20px] bg-surface p-5">
      <div className={cn("flex flex-wrap items-center justify-between gap-x-4 gap-y-3", children != null && "mb-4")}>
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold text-foreground">{titre}</h3>
          {aide && <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{aide}</p>}
        </div>
        {droite}
      </div>
      {children}
    </section>
  );
}
const bouton = "flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition-colors disabled:opacity-50";
const boutonGris = cn(bouton, "border border-border text-foreground hover:bg-rowhover");
const boutonPlein = cn(bouton, "bg-primary font-semibold text-primary-foreground hover:opacity-90");
const champ = "h-10 w-full rounded-[12px] bg-field px-3 text-[14px] text-foreground outline-none placeholder:text-faint focus:ring-2 focus:ring-primary/30";

async function copier(texte: string, fait: string) {
  try {
    await navigator.clipboard.writeText(texte);
    toast(fait);
  } catch {
    toast("Copie impossible : sélectionne le texte à la main");
  }
}

function Invitation({ onFait }: { onFait: () => void }) {
  const creators = useCreators();
  const [ouvert, setOuvert] = useState(false);
  const [nom, setNom] = useState("");
  const [email, setEmail] = useState("");
  const [choix, setChoix] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const valide = nom.trim().length > 1 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()) && choix.length > 0;
  const inviter = async () => {
    if (!valide || busy) return;
    const ok = await askConfirm({
      title: "Créer l'accès",
      message: `${nom.trim()} pourra se connecter et suivre ${choix.length} créateur${choix.length > 1 ? "s" : ""}, sans montant et sans rien envoyer sans ta validation.`,
      confirmLabel: "Créer l'accès",
    });
    if (!ok) return;
    setBusy(true);
    const mdp = motDePasseProvisoire();
    const r = await inviterFreelance({ email, nom, motDePasse: mdp, createurs: choix });
    setBusy(false);
    if (!r.ok) return toast(r.message);
    setMessage(messageInvitation(nom, email.trim().toLowerCase(), mdp));
    onFait();
  };
  if (message) {
    return (
      <div className="flex flex-col gap-2 rounded-[14px] bg-panel p-3">
        <p className="text-[13px] font-medium text-foreground">Accès créé. Envoie-lui ce message : le mot de passe ne sera plus affiché.</p>
        <pre className="whitespace-pre-wrap rounded-[10px] bg-field p-3 font-sans text-[13px] leading-relaxed text-foreground">{message}</pre>
        <div className="flex justify-end gap-2">
          <button type="button" className={boutonGris} onClick={() => { setMessage(null); setOuvert(false); setNom(""); setEmail(""); setChoix([]); }}>Fermer</button>
          <button type="button" className={boutonPlein} onClick={() => void copier(message, "Message copié ✓")}><Copy className="h-3.5 w-3.5" /> Copier</button>
        </div>
      </div>
    );
  }
  if (!ouvert) {
    return <button type="button" className={boutonPlein} onClick={() => setOuvert(true)}><Plus className="h-3.5 w-3.5" /> Inviter</button>;
  }
  return (
    <form className="grid gap-2 rounded-[14px] bg-panel p-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void inviter(); }}>
      <input aria-label="Nom" value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Prénom et nom" maxLength={80} className={champ} />
      <input aria-label="Adresse mail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Adresse mail" className={champ} />
      <div className="sm:col-span-2">
        <CreatorMultiPicker value={choix} onChange={setChoix} creators={creators} placeholder="Ses créateurs…" ariaLabel="Ses créateurs" />
      </div>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <button type="button" className={boutonGris} onClick={() => setOuvert(false)}>Annuler</button>
        <button type="submit" className={boutonPlein} disabled={!valide || busy}>Créer l'accès</button>
      </div>
    </form>
  );
}

function Compte({ c, onFait }: { c: FreelanceCompte; onFait: () => void }) {
  const creators = useCreators();
  const [busy, setBusy] = useState(false);
  const titre = c.nom || c.email;
  const changer = async (liste: string[]) => {
    setBusy(true);
    const err = await reglerCreateurs(c.user_id, liste);
    setBusy(false);
    if (err) return toast(err);
    toast(liste.length ? `${liste.length} créateur${liste.length > 1 ? "s" : ""} suivi${liste.length > 1 ? "s" : ""} ✓` : "Plus aucun créateur suivi");
    onFait();
  };
  const retirer = async () => {
    const ok = await askConfirm({
      title: "Retirer l'accès",
      message: `${titre} ne verra plus rien, tout de suite. Ses créateurs lui sont retirés. Tu pourras lui rendre l'accès.`,
      confirmLabel: "Retirer l'accès",
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    const err = await retirerAcces(c.user_id);
    setBusy(false);
    if (err) return toast(err);
    toast("Accès retiré ✓");
    onFait();
  };
  const rendre = async () => {
    setBusy(true);
    const err = await rendreAcces(c.user_id);
    setBusy(false);
    if (err) return toast(err);
    toast("Accès rendu ✓ Choisis ses créateurs");
    onFait();
  };
  return (
    <li className={cn("rounded-[12px] bg-panel px-3 py-2.5", busy && "opacity-60")}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-[13px] font-medium text-foreground">{titre}</span>
            {!c.actif && <StatusPill tone="closed" size="xs">Accès retiré</StatusPill>}
            {c.a_valider > 0 && <StatusPill tone="wait" size="xs">{c.a_valider} à valider</StatusPill>}
          </span>
          <span className="block truncate text-[11px] text-muted-foreground">
            {[c.nom ? c.email : null, `invité le ${fmtDay(c.created_at)}`, c.derniere_action ? `actif ${fmtDayTime(c.derniere_action)}` : "jamais connecté"].filter(Boolean).join(" · ")}
          </span>
        </span>
        {c.actif ? (
          <button type="button" onClick={() => void retirer()} disabled={busy} className={cn(boutonGris, "text-destructive")}>
            <Unplug className="h-3.5 w-3.5" /> Retirer l'accès
          </button>
        ) : (
          <button type="button" onClick={() => void rendre()} disabled={busy} className={boutonGris}>Rendre l'accès</button>
        )}
      </div>
      {c.actif && (
        <div className="mt-2 border-t border-border pt-2">
          <CreatorMultiPicker value={c.createurs} onChange={(l) => void changer(l)} creators={creators} size="sm" placeholder="Aucun créateur" ariaLabel={`Créateurs suivis par ${titre}`} />
        </div>
      )}
    </li>
  );
}

export function FreelancesReglages() {
  const [lecture, setLecture] = useState<LectureFreelances | null>(null);
  const charger = () => void lireFreelances().then(setLecture, () => setLecture({ etat: "erreur" }));
  useEffect(charger, []);
  const [ouvert, setOuvert] = useState<string | null>(null);

  if (!lecture) return <Carte titre="Freelances" aide="Chargement…" />;
  if (lecture.etat === "sql") return <Carte titre="Freelances" aide="Pas encore activé : une mise à jour de la base est en attente." />;
  if (lecture.etat === "erreur") return <Carte titre="Freelances" aide="Lecture impossible pour l'instant, réessaie plus tard." />;

  const nomDe = (id: string) => {
    const c = lecture.comptes.find((x) => x.user_id === id);
    return c ? c.nom || c.email : "Fondateur";
  };
  const aValider = lecture.brouillons.filter((b) => b.statut === "a_valider");
  const valides = lecture.brouillons.filter((b) => b.statut === "valide").slice(0, 5);
  const texteDe = (b: { objet: string | null; corps: string }) => [b.objet ? `Objet : ${b.objet}` : null, b.corps].filter(Boolean).join("\n\n");
  const traiter = async (id: string, ok: boolean, texte: string) => {
    // Copie d'abord, dans le geste du clic (Safari refuse une copie faite après un appel réseau).
    const copie = ok ? navigator.clipboard?.writeText(texte).then(() => true, () => false) : Promise.resolve(false);
    const err = await traiterBrouillon(id, ok);
    if (err) return toast(err);
    if (ok) toast((await copie) ? "Validé ✓ Texte copié : envoie-le depuis Mail ou WhatsApp" : "Validé ✓ Copie-le dans « Validés »");
    else toast("Refusé ✓");
    charger();
  };

  return (
    <div className="flex flex-col gap-4">
      <Carte
        titre="Freelances"
        aide={
          <span className="inline-flex items-center gap-1.5">
            Talent managers externes : ils suivent seulement leurs créateurs.
            <HelpTip title="Ce que voit un freelance">
              <span>Ses créateurs seulement : collabs (étape, marque), briefs, planning, idées, tâches, contenus publiés.</span>
              <span>Jamais : un montant (cachet, budget, factures, compta, commissions), la stratégie, les tarifs, la prospection, les autres créateurs, Alfred ni le connecteur Claude.</span>
              <span>Il ajoute des idées et des tâches, et écrit des brouillons que tu valides ici. Rien ne part sans toi. Tout est noté dans le journal.</span>
            </HelpTip>
          </span>
        }
        droite={<Invitation onFait={charger} />}
      >
        {lecture.comptes.length === 0 ? (
          <p className="text-[12px] text-muted-foreground">Aucun</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {lecture.comptes.map((c) => <Compte key={c.user_id} c={c} onFait={charger} />)}
          </ul>
        )}
      </Carte>

      <Carte titre="À valider" aide="Les messages et mails écrits par les freelances. Valider copie le texte : il part quand tu l'envoies.">
        {aValider.length === 0 ? (
          <p className="text-[12px] text-muted-foreground">Aucun</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {aValider.map((b) => {
              const texte = texteDe(b);
              return (
                <li key={b.id} className="rounded-[12px] bg-panel px-3 py-2.5">
                  <button type="button" className="flex w-full items-center gap-3 text-left" onClick={() => setOuvert(ouvert === b.id ? null : b.id)}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-foreground">{b.objet || b.corps.split("\n")[0]}</span>
                      <span className="block truncate text-[11px] text-muted-foreground">
                        {[nomDe(b.user_id), b.pour === "marque" ? `mail à ${b.destinataire ?? "une marque"}` : `message pour ${titleCase(b.creator)}`, fmtDay(b.created_at)].join(" · ")}
                      </span>
                    </span>
                  </button>
                  {ouvert === b.id && <p className="mt-2 whitespace-pre-line rounded-[10px] bg-field p-3 text-[13px] leading-relaxed text-foreground">{texte}</p>}
                  <div className="mt-2 flex justify-end gap-2">
                    <button type="button" className={boutonGris} onClick={() => void traiter(b.id, false, texte)}>Refuser</button>
                    <button type="button" className={boutonPlein} onClick={() => void traiter(b.id, true, texte)}>Valider</button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Carte>

      {valides.length > 0 && (
        <Carte titre="Validés" aide="Les derniers brouillons validés, à envoyer depuis Mail ou WhatsApp.">
          <ul className="flex flex-col gap-2">
            {valides.map((b) => (
              <li key={b.id} className="flex items-center gap-3 rounded-[12px] bg-panel px-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium text-foreground">{b.objet || b.corps.split("\n")[0]}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">
                    {[nomDe(b.user_id), b.pour === "marque" ? b.destinataire ?? "une marque" : titleCase(b.creator), b.traite_at ? fmtDay(b.traite_at) : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <button type="button" className={boutonGris} onClick={() => void copier(texteDe(b), "Texte copié ✓")}><Copy className="h-3.5 w-3.5" /> Copier</button>
              </li>
            ))}
          </ul>
        </Carte>
      )}

      <Carte titre="Journal" aide="Ce que font les freelances, et les réglages faits pour eux.">
        {lecture.journal.length === 0 ? (
          <p className="text-[12px] text-muted-foreground">Aucun</p>
        ) : (
          <ul className="flex flex-col">
            {lecture.journal.slice(0, 60).map((j) => (
              <li key={j.id} className="flex items-baseline gap-3 border-b border-border py-2 text-[12px] last:border-0">
                <span className="w-24 shrink-0 tabular-nums text-muted-foreground">{fmtDayTime(j.created_at)}</span>
                <span className="min-w-0 flex-1 truncate text-foreground">
                  <span className="font-medium">{nomDe(j.user_id)}</span>
                  {" · "}{actionJournal(j.action, j.detail)}
                  {j.creator ? ` · ${titleCase(j.creator)}` : ""}
                  {j.cible && !/^[0-9a-f-]{36}$/.test(j.cible) ? ` · ${j.cible}` : ""}
                </span>
                {j.par && j.par !== j.user_id && <span className="shrink-0 text-faint">par {nomDe(j.par)}</span>}
              </li>
            ))}
          </ul>
        )}
      </Carte>
    </div>
  );
}

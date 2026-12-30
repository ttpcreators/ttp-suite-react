import { useMemo, useState } from "react";
import { useAssistant } from "@/lib/useAssistant";
import { Check, Plus, RotateCcw, Trash2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { fmtDay } from "@/lib/dates";
import { AutoGrowTextField, TextField } from "@/components/ui/form";
import { toast } from "@/components/ui/toast";
import { docBtn, docPrimaryBtn } from "@/components/contracts/contract-ui";
import {
  AGENCE_CHAMPS,
  CT_KINDS,
  CT_KIND_LABEL,
  VARIABLES,
  articlesModeles,
  libelleQuoi,
  modifierModele,
  titreArticle,
  useContractSettings,
  type Agence,
  type AgenceCle,
  type ArticleModele,
  type CtKind,
} from "@/lib/contractModeles";

/*
 * Contrats › Modèles : ce qui vaut pour TOUS les nouveaux contrats.
 *   • La fiche de l'agence (nom, entrepreneur, SIRET, adresse, villes…), reprise partout.
 *   • Le texte de chaque article, par type de contrat, réécrit une fois pour toutes, et des
 *     articles ajoutés à tous les contrats d'un type.
 *   • L'historique des changements (de Marc, de Gianni ou d'Alfred), avec « Revenir ».
 * Les contrats déjà faits ne bougent pas : chacun garde ce qui valait quand il a été généré.
 * Réglages dans supabase/functions/_shared/contractSettings.ts (partagés avec Alfred).
 */

const card = "rounded-[20px] border border-border bg-card";

export function ContratsModeles() {
  const { reglages, agence, loading } = useContractSettings();
  const [type, setType] = useState<CtKind>("marque");
  const articles = useMemo(() => articlesModeles(type, reglages), [type, reglages]);
  const historique = reglages.historique.slice(0, 20);
  const assistant = useAssistant();

  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl space-y-6 pb-10">
      <div>
        <h2 className="text-[18px] font-medium text-foreground">Modèles des contrats</h2>
        <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
          Ce que tu changes ici vaut pour tous les nouveaux contrats. Ceux déjà faits ne bougent pas. Tu peux aussi le demander à {assistant.nom}, par exemple « dans tous les contrats marque, réécris l'article sur la force majeure » : il te montre le texte avant de le changer.
        </p>
      </div>

      <AgenceCard agence={agence} disabled={loading} />

      <section className={card} aria-label="Textes des articles">
        <div className="border-b border-border px-4 py-4 sm:px-5">
          <h3 className="text-[15px] font-medium text-foreground">Textes des articles</h3>
          <div role="tablist" aria-label="Type de contrat" className="mt-3 flex flex-wrap gap-1.5">
            {CT_KINDS.map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={type === k}
                onClick={() => setType(k)}
                className={cn("h-9 rounded-lg border px-3 text-[13px] transition-colors", type === k ? "border-primary bg-primary text-primary-foreground" : "border-border bg-surface text-muted-foreground hover:text-foreground")}
              >
                {CT_KIND_LABEL[k]}
              </button>
            ))}
          </div>
        </div>
        <div className="divide-y divide-border">
          {articles.map((a, i) => (
            <ArticleRow key={`${type}:${a.id}`} type={type} n={i + 1} a={a} />
          ))}
        </div>
        <NouvelArticle type={type} />
      </section>

      <section className={card} aria-label="Historique">
        <div className="px-4 pt-4 sm:px-5">
          <h3 className="text-[15px] font-medium text-foreground">Historique</h3>
          <p className="mt-0.5 text-[12px] text-muted-foreground">Les 20 derniers changements. « Revenir » remet ce qu'il y avait avant.</p>
        </div>
        {historique.length === 0 ? (
          <p className="px-4 py-5 text-[13px] text-muted-foreground sm:px-5">Aucun changement pour l'instant.</p>
        ) : (
          <ul className="mt-2 divide-y divide-border">
            {historique.map((h) => (
              <li key={h.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] text-foreground">{libelleQuoi(h.quoi, (t, id) => titreArticle(t, id, reglages))}</div>
                  <div className="mt-0.5 truncate text-[12px] text-muted-foreground">
                    {h.par} · {fmtDay(new Date(h.ts).toISOString().slice(0, 10))}
                    {h.apres ? "" : " · remis d'origine"}
                  </div>
                </div>
                <button
                  type="button"
                  className={docBtn}
                  onClick={async () => {
                    const err = await modifierModele({ op: "revenir", changement: h.id });
                    toast(err ?? "C'est revenu comme avant");
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Revenir
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** La fiche de l'agence : modifiée sur place, enregistrée d'un bouton. */
function AgenceCard({ agence, disabled }: { agence: Agence; disabled: boolean }) {
  // Seuls les champs tapés sont gardés ici : le reste suit la fiche à jour (autre poste, Alfred).
  const [edits, setEdits] = useState<Partial<Agence>>({});
  const [busy, setBusy] = useState(false);
  const draft: Agence = { ...agence, ...edits };
  const changed = AGENCE_CHAMPS.filter((f) => (draft[f.key] ?? "").trim() !== (agence[f.key] ?? "").trim());
  const save = async () => {
    setBusy(true);
    let err: string | null = null;
    for (const f of changed) {
      err = await modifierModele({ op: "agence", champ: f.key as AgenceCle, valeur: draft[f.key] });
      if (err && !err.startsWith("Rien ne change")) break;
      err = null;
    }
    setBusy(false);
    if (!err) setEdits({});
    toast(err ?? "Infos de l'agence enregistrées");
  };
  return (
    <section className={card} aria-label="L'agence">
      <div className="px-4 pt-4 sm:px-5">
        <h3 className="text-[15px] font-medium text-foreground">L'agence</h3>
        <p className="mt-0.5 text-[12px] text-muted-foreground">Micro-entreprise, TVA non applicable (art. 293 B du CGI). Repris dans l'en-tête, les parties, les signatures et le pied de chaque contrat.</p>
      </div>
      <div className="grid gap-x-4 gap-y-3 px-4 py-4 sm:grid-cols-2 sm:px-5">
        {AGENCE_CHAMPS.map((f) => (
          <div key={f.key}>
            <TextField label={f.label} value={draft[f.key]} placeholder={f.placeholder} keyboard={f.keyboard} onChange={(v) => setEdits((d) => ({ ...d, [f.key]: v }))} />
            {f.help && <p className="mt-1 text-[11.5px] text-faint">{f.help}</p>}
          </div>
        ))}
      </div>
      <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3 sm:px-5">
        {changed.length > 0 && (
          <button type="button" className={docBtn} onClick={() => setEdits({})}>
            Annuler
          </button>
        )}
        <button type="button" className={docPrimaryBtn} disabled={disabled || busy || !changed.length} onClick={() => void save()}>
          <Check className="h-3.5 w-3.5" /> Enregistrer
        </button>
      </div>
    </section>
  );
}

/** Variables à glisser dans un texte : un clic ajoute {cle} à la fin. */
function Variables({ type, onAdd }: { type: CtKind; onAdd: (v: string) => void }) {
  return (
    <div className="mt-2">
      <div className="text-[12px] text-muted-foreground">Remplacé par la valeur du contrat :</div>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {VARIABLES[type].map((v) => (
          <button key={v.cle} type="button" title={v.sens} onClick={() => onAdd(`{${v.cle}}`)} className="h-7 rounded-md border border-border bg-surface px-2 font-mono text-[11.5px] text-muted-foreground transition-colors hover:text-foreground">
            {`{${v.cle}}`}
          </button>
        ))}
      </div>
    </div>
  );
}

function ArticleRow({ type, n, a }: { type: CtKind; n: number; a: ArticleModele }) {
  const [open, setOpen] = useState(false);
  const [titre, setTitre] = useState(a.titre);
  const [texte, setTexte] = useState(a.actuel);
  const [busy, setBusy] = useState(false);
  const ouvrir = () => {
    setTitre(a.titre);
    setTexte(a.actuel);
    setOpen((o) => !o);
  };
  const id = a.ajoute ? a.id.slice(1) : a.id;
  const save = async () => {
    setBusy(true);
    let err: string | null = null;
    if (a.ajoute) {
      err = await modifierModele({ op: "ajouter", type, id, titre, texte });
    } else {
      if (!a.calcule && texte.trim() !== a.actuel.trim()) err = await modifierModele({ op: "texte", type, id, texte: texte.trim() === a.origine.trim() ? null : texte });
      if (!err && titre.trim() !== a.titre.trim()) err = await modifierModele({ op: "texte", type, id, titre: true, texte: titre.trim() === a.titreOrigine.trim() ? null : titre });
    }
    setBusy(false);
    if (err) return toast(err);
    toast("Enregistré pour tous les contrats");
    setOpen(false);
  };
  const reset = async () => {
    setBusy(true);
    let err: string | null = null;
    if (!a.calcule && a.actuel !== a.origine) err = await modifierModele({ op: "texte", type, id, texte: null });
    if (!err && a.titre !== a.titreOrigine) err = await modifierModele({ op: "texte", type, id, titre: true, texte: null });
    setBusy(false);
    if (err) return toast(err);
    toast("Texte d'origine remis");
    setOpen(false);
  };
  const remove = async () => {
    const err = await modifierModele({ op: "retirer", type, id });
    toast(err ?? "Article retiré de tous les contrats");
  };
  return (
    <div>
      <button type="button" onClick={ouvrir} aria-expanded={open} className="flex min-h-[52px] w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-rowhover/50 sm:px-5">
        <span className="w-6 shrink-0 text-[12px] tabular-nums text-faint">{n}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px] text-foreground">{a.titre}</span>
          {a.note && <span className="mt-0.5 block truncate text-[12px] text-faint">{a.note}</span>}
        </span>
        {a.ajoute ? <span className="shrink-0 text-[12px] text-primary">Ajouté</span> : a.modifie ? <span className="shrink-0 text-[12px] text-primary">Modifié</span> : null}
      </button>
      {open && (
        <div className="px-4 pb-4 sm:px-5">
          <TextField label="Titre" value={titre} onChange={setTitre} />
          {a.calcule ? (
            <div className="mt-3 rounded-lg border border-border bg-surface px-3.5 py-3">
              <p className="text-[12px] leading-relaxed text-muted-foreground">
                Ce texte se calcule avec les réglages de chaque contrat (montants, durées, options) : il ne se change pas pour tous, sinon il contredirait le contrat. Pour le réécrire dans un contrat, ouvre ce contrat, puis « Ajuster les textes ». Le titre, lui, se change ici.
              </p>
              <p className="mt-2 whitespace-pre-line text-[13px] leading-relaxed text-foreground">{a.actuel}</p>
            </div>
          ) : (
            <>
              <div className="mt-3">
                <AutoGrowTextField label="Texte pour tous les contrats" value={texte} onChange={setTexte} minRows={6} />
              </div>
              <Variables type={type} onAdd={(v) => setTexte((t) => `${t.trimEnd()} ${v}`)} />
            </>
          )}
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            {a.ajoute ? (
              <button type="button" className={docBtn} disabled={busy} onClick={() => void remove()}>
                <Trash2 className="h-3.5 w-3.5" /> Retirer l'article
              </button>
            ) : (
              a.modifie && (
                <button type="button" className={docBtn} disabled={busy} onClick={() => void reset()}>
                  <RotateCcw className="h-3.5 w-3.5" /> Texte d'origine
                </button>
              )
            )}
            <button type="button" className={docBtn} onClick={() => setOpen(false)}>
              Annuler
            </button>
            <button type="button" className={docPrimaryBtn} disabled={busy || !texte.trim() || !titre.trim()} onClick={() => void save()}>
              <Check className="h-3.5 w-3.5" /> Enregistrer pour tous
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Un article de plus dans tous les contrats de ce type (avant les conditions particulières). */
function NouvelArticle({ type }: { type: CtKind }) {
  const [open, setOpen] = useState(false);
  const [titre, setTitre] = useState("");
  const [texte, setTexte] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const err = await modifierModele({ op: "ajouter", type, titre, texte });
    setBusy(false);
    if (err) return toast(err);
    toast(`Article ajouté à tous les contrats ${CT_KIND_LABEL[type]}`);
    setTitre("");
    setTexte("");
    setOpen(false);
  };
  if (!open)
    return (
      <div className="border-t border-border px-4 py-3 sm:px-5">
        <button type="button" className={docBtn} onClick={() => setOpen(true)}>
          <Plus className="h-3.5 w-3.5" /> Ajouter un article
        </button>
      </div>
    );
  return (
    <div className="border-t border-border px-4 py-4 sm:px-5">
      <TextField label="Titre du nouvel article" value={titre} onChange={setTitre} placeholder="ex. Réseaux sociaux de l'agence" />
      <div className="mt-3">
        <AutoGrowTextField label="Texte" value={texte} onChange={setTexte} minRows={5} />
      </div>
      <Variables type={type} onAdd={(v) => setTexte((t) => `${t.trimEnd()} ${v}`)} />
      <div className="mt-3 flex items-center justify-end gap-2">
        <button type="button" className={docBtn} onClick={() => setOpen(false)}>
          Annuler
        </button>
        <button type="button" className={docPrimaryBtn} disabled={busy || !titre.trim() || !texte.trim()} onClick={() => void save()}>
          <Check className="h-3.5 w-3.5" /> Ajouter à tous
        </button>
      </div>
    </div>
  );
}

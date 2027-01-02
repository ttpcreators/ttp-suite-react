import { describe, expect, it } from "vitest";
// @ts-expect-error : module JavaScript d'Alfred, sans types.
import { extraireSujet, messagesFor } from "../telegram.mjs";
import { messageArgent, pointArgent } from "../../../supabase/functions/_shared/argentSuivi.ts";

// Le message « L'argent » (fiches/argent.md, « Le point argent ») est écrit par l'app (outil
// argent_a_suivre, supabase/functions/_shared/argentSuivi.ts) et recopié par Alfred dans
// `NN-argent.txt`. Ce qu'on vérifie ici : tel que l'app l'écrit, il arrive chez Marc en un seul
// message, rangé dans son fil, lisible d'un coup d'œil. Données fictives.
const collab = (o: Record<string, unknown>) => ({ id: "", brand: "Nova", creator: "zoé test", step: 6, status: "active", cachet: "900 € HT", ...o });
const facture = (o: Record<string, unknown>) => ({ id: "", party: "Nova × Zoé", amount: "600", status: "attente", creator: "Zoé Test", ...o });
// Lundi 21 décembre 2026 : le point précédent date du vendredi 18.
const point = (declarationEnRetard = false) =>
  pointArgent({
    today: "2026-12-21",
    collabs: [collab({ id: "c1" }), collab({ id: "c2", brand: "Orbite", creator: "tom test", cachet: "600" }), collab({ id: "c3", brand: "Lune", cachet: "400 € HT tout compris" })],
    etapes: [
      { collab_id: "c1", step: 6, reached_at: "2026-12-02T10:00:00Z" },
      { collab_id: "c2", step: 6, reached_at: "2026-12-18T10:00:00Z" },
      { collab_id: "c3", step: 7, reached_at: "2026-12-03T10:00:00Z" },
    ],
    factures: [
      facture({ id: "f1", party: "Bulle × Zoé", status: "brouillon", created_at: "2026-12-09T10:00:00Z" }),
      facture({ id: "f2", party: "Pixel × Tom", amount: "1 200", date: "2026-11-17" }),
      facture({ id: "f3", party: "Halo × Zoé", amount: "800", date: "2027-01-12" }),
    ],
    relances: { f2: { count: 2 } },
    declarations: [{ titre: "URSSAF du 3e trimestre 2026", ca: 1400, cotisations: 310, dateLimite: declarationEnRetard ? "2026-10-31" : "2027-01-31", enRetard: declarationEnRetard }],
    tresorerie: { compte: 4200, aCote: 1300, dispo: 2900 },
  });

describe("Le message « L'argent » sur Telegram", () => {
  it("un seul message, rangé dans son fil, le total en tête et chaque rubrique en gras", () => {
    const { sujet, texte } = extraireSujet(messageArgent(point()));
    expect(sujet).toBe("L'argent");
    const messages = messagesFor("05-argent.txt", texte);
    expect(messages).toHaveLength(1);
    const html: string = messages[0].text;
    expect(html.startsWith("💰 <b>ARGENT</b>\n3 700 € dorment (3 factures à créer, 1 à envoyer, 1 en retard)\n\n")).toBe(true);
    for (const rubrique of ["🆕 Nouveau depuis vendredi", "🧾 À facturer", "📤 À envoyer", "⏰ En retard", "💶 À encaisser", "🏛️ À déclarer", "🏦 Trésorerie"]) {
      expect(html, rubrique).toContain(`\n\n${rubrique.replace(" ", " <b>")}</b> : `);
    }
    // À partir de trois lignes, une liste qui reste groupée, sous la ligne qui l'annonce.
    expect(html).toContain("<b>À facturer</b> : 3 collabs, 1 900 € HT\n• Nova × Zoé Test, 900 € HT, publiée depuis 19 j\n• Orbite × Tom Test, 600 € HT, publiée depuis 3 j\n• Lune × Zoé Test, 400 € HT, publiée depuis 18 j\n\n");
    expect(html).not.toContain("Sujet");
  });

  it("les boutons qu'Alfred ajoute dessous restent des boutons", () => {
    // Le fichier tel qu'Alfred le dépose : le message de l'app, puis ses boutons.
    const { sujet, texte } = extraireSujet(`${messageArgent(point())}\nBouton : J'ai reversé Zoé = fait tâche 1a2b3c4d`);
    expect(sujet).toBe("L'argent");
    const messages = messagesFor("05-argent.txt", texte);
    expect(messages).toHaveLength(1);
    expect(messages[0].boutons).toEqual([[{ text: "J'ai reversé Zoé", callback_data: "fait tâche 1a2b3c4d" }]]);
    expect(messages[0].text).not.toContain("Bouton");
    expect(messages[0].text).not.toContain("Sujet");
  });

  it("une déclaration EN RETARD ne coupe pas le message en deux", () => {
    const { texte } = extraireSujet(messageArgent(point(true)));
    const messages = messagesFor("05-argent.txt", texte);
    expect(messages).toHaveLength(1);
    expect(messages[0].text).toContain("<b>À déclarer</b> : URSSAF du 3e trimestre 2026, 310 € de cotisations, EN RETARD de 51 j (date limite le 31 oct.)");
  });
});

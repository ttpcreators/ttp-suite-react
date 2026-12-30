import { describe, expect, it } from "vitest";
import { ATTENTE_HORS_LIGNE_MS, ATTENTE_SILENCE_MS, TEXTES_ATTENTE, delaiAvantMessage, raisonAttente, sessionEnAttente } from "./demarrage";
import { EN_SHARED } from "./i18n/en-shared";

const uid = "c0000000-0000-4000-8000-000000000001";
const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, "");
const gardee = JSON.stringify({ access_token: `${b64({ alg: "none" })}.${b64({ sub: uid, aal: "aal1" })}.x`, refresh_token: "r", expires_at: 1, user: { id: uid } });

describe("démarrage sans réseau", () => {
  it("prévient vite hors ligne, laisse sa chance à un réseau lent", () => {
    expect(delaiAvantMessage(false)).toBe(ATTENTE_HORS_LIGNE_MS);
    expect(delaiAvantMessage(true)).toBe(ATTENTE_SILENCE_MS);
  });
  it("une session gardée mais pas rafraîchie n'est pas une déconnexion", () => {
    expect(sessionEnAttente(null, gardee)).toBe(true);
    expect(sessionEnAttente({ user: {} }, gardee)).toBe(false);
  });
  it("rien de gardé, ou une session effacée par le serveur : écran de connexion", () => {
    expect(sessionEnAttente(null, null)).toBe(false);
    expect(sessionEnAttente(null, "pas du json")).toBe(false);
  });
  it("dit la vraie raison", () => {
    expect(raisonAttente(false, true)).toBe("hors-ligne");
    expect(raisonAttente(true, true)).toBe("echec");
    expect(raisonAttente(true, false)).toBe("lent");
  });
  it("chaque phrase existe en anglais", () => {
    for (const { titre, texte } of Object.values(TEXTES_ATTENTE)) {
      expect(EN_SHARED[titre], titre).toBeTruthy();
      expect(EN_SHARED[texte], texte).toBeTruthy();
    }
  });
});

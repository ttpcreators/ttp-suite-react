/*
 * La méthode de prix des créateurs vit dans supabase/functions/_shared/prixGrille.ts : le même
 * calcul sert l'app (page Tarifs, media kits) et le connecteur Claude (outil grille_prix,
 * utilisé par Alfred). Ce fichier ne fait que la réexporter pour garder les imports de l'app.
 */
export * from "../../supabase/functions/_shared/prixGrille.ts";

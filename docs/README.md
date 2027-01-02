# Documentation

| Document | Pour quoi |
|---|---|
| [`../CLAUDE.md`](../CLAUDE.md) | **Point d'entrée** : produit, règles de travail, conventions, pièges connus (aussi pour toute IA ; les autres outils passent par [`../AGENTS.md`](../AGENTS.md)) |
| [`../supabase/sql/README.md`](../supabase/sql/README.md) | **État de la base et des fonctions** : ce qui est appliqué, ce qui reste à faire |
| [`CARTE-DU-CODE.md`](CARTE-DU-CODE.md) | Carte du code : pages, composants, modules, Edge Functions, tâches planifiées, tests |
| [`RECETTES.md`](RECETTES.md) | Changements courants pas à pas : page, onglet créateur, colonne, fonction, outil Claude (et Alfred), PDF, mise en ligne par PR, retour arrière |
| [`RACCOURCIS-SIRI.md`](RACCOURCIS-SIRI.md) | Les raccourcis iPhone de Marc : liens directs vers les pages, « Dis Siri, Alfred » (fonction `alfred-raccourci`), phrases toutes faites |
| [`STYLE-B.md`](STYLE-B.md) | Refonte visuelle « style B » (décembre 2026) : règles, briques partagées (`src/components/ui/big-stat.tsx`), pages faites et restantes |
| [`PARCOURS.md`](PARCOURS.md) | Parcours agence et créateur (décembre 2026) : la direction validée par Marc, les 5 lots, ce qui est fait et ce qui reste |
| [`automatisations.md`](automatisations.md) | Automatiser l'agence (décembre 2026) : la règle des messages, ce qui existe, ce qui manque, les lots |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | Architecture, flux de données, sécurité |
| [`PASSATION.md`](PASSATION.md) | Reprendre le projet de zéro : produits, base, pièges (socle de juillet 2026 ; pour les accès, le déploiement et le travail à deux, suivre `CLAUDE.md`) |
| [`mails-contrat-v2.md`](mails-contrat-v2.md) | Contrat entre l'app et les fonctions Gmail |
| [`methode-tarif.md`](methode-tarif.md) | Méthode TARIF prête à coller dans un projet Claude (texte tiré de `supabase/functions/_shared/tarif.ts`, vérifié par un test : ne pas le modifier à la main) |
| [`pages-de-vente.md`](pages-de-vente.md) | Pages de vente privées, une par marque (décembre 2026) : le parcours, les règles, ce qu'Alfred peut faire |
| [`envois.md`](envois.md) | Documents envoyés par lien (décembre 2026) : la règle d'accord, le parcours, les états, ce que l'app ne sait pas |
| [`suivi-liens.md`](suivi-liens.md) | Qui a ouvert les media kits et les pages de vente envoyés par mail. |
| [`compta-lots.md`](compta-lots.md) | Compta : les 6 lots, ce qui est fait, ce qui reste, ce que Marc doit régler hors de l'app |
| [`mobile-lots.md`](mobile-lots.md) | Version téléphone : lots, état et règles à garder. |
| [`alfred-changer-d-appareil.md`](alfred-changer-d-appareil.md) | Alfred sur un nouveau téléphone ou un nouvel ordinateur, après une panne, ou revenir en arrière : les étapes, et où sa mémoire est sauvegardée |
| [`app-iphone.md`](app-iphone.md) | App iPhone (Capacitor) : comment elle marche, la lancer, ce qui manque, design validé des notifications et des widgets, étapes vers TestFlight |
| [`app-store-fiche.md`](app-store-fiche.md) | Textes, confidentialité et notes de vérification de la fiche App Store. |
| [`compta-micro.md`](compta-micro.md) | Règles de la page Compta (micro-entreprise : cotisations, TVA, compte pro) et leurs sources |
| [`connecter-muse.md`](connecter-muse.md) | Brancher Muse (l'agent de Meta) à côté d'Alfred : la clé, ses droits, ce qui n'est pas sûr |
| [`meta-app-review.md`](meta-app-review.md) | Validation Meta (lecture des DM Instagram) |
| [`ALIAS-GOOGLE.md`](ALIAS-GOOGLE.md) | Créer les alias mail depuis l'app (Alfred, `creer_espace_createur`) : le réglage Google à faire une seule fois, ce qu'il ouvre, comment l'arrêter |
| [`INSTAGRAM-CONNEXION.md`](INSTAGRAM-CONNEXION.md) | « Connecter mon Instagram » : parcours, causes d'échec relevées, checklist des réglages Meta (mode, testeurs, configuration, accès avancé, examen) |
| [`google-youtube-verification.md`](google-youtube-verification.md) | Validation Google (« Connecter mon YouTube ») |

## Archives

Rapports et passations datés, gardés pour l'historique. L'état courant est dans les
documents ci-dessus.

| Document | Date |
|---|---|
| [`AUDIT-2026-11-11.md`](AUDIT-2026-11-11.md) | Audit en lecture seule de l'app (11 novembre 2026) |
| [`AUDIT-2026-11-11-SUIVI.md`](AUDIT-2026-11-11-SUIVI.md) | Suivi des corrections de cet audit (novembre 2026) |
| [`archives/HANDOFF-2026-07-18.md`](archives/HANDOFF-2026-07-18.md) | Passation du 18 juillet 2026 |
| [`archives/PROMPT_AUDIT.md`](archives/PROMPT_AUDIT.md) | Prompt d'audit (juillet 2026) |
| [`archives/AUDIT_AGENT.md`](archives/AUDIT_AGENT.md) | Audit avant le branchement des agents IA (septembre 2026) |
| [`archives/refonte-da.md`](archives/refonte-da.md) | Refonte visuelle « Calme, aéré, précis » (octobre 2026) |

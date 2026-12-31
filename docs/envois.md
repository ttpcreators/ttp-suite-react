# Envois : suivre les documents envoyés par lien

Demande de Marc (31 décembre 2026) : savoir si une marque a bien reçu un brief, un bilan, une facture ou un contrat.

## La règle

**Jamais de traceur caché.** Un pixel ou un compteur d'ouverture sans accord n'est pas permis (CNIL). La marque choisit :

- « Ouvrir et confirmer » : l'agence voit son nom et l'heure ;
- « Ouvrir sans confirmer » : l'agence ne voit rien, et la page le dit.

Les deux boutons ont le même poids. Lire la page n'écrit rien : ni cookie, ni adresse IP, ni appareil. La confirmation s'annule sur la même page.

## Le parcours

1. **Envoyer.** La facture, le devis, l'avoir et le contrat gardent leur bouton. Le brief a « Envoyer » (au créateur ou à la marque), le bilan « Partager à la marque ». L'app fait le PDF, le range, et ajoute le lien au mail. Le PDF d'une facture, d'un contrat ou d'un brief reste joint. « Copier le lien » sert pour WhatsApp.
2. **La marque ouvre** `app.ttpcreators.pro/recu/?facture-ttp-041-<lien>`, en français ou en anglais.
3. **Suivre.** Page « Envois », sur la facture et sur le contrat. Un envoi sans confirmation depuis 3 jours passe dans « À relancer ». « Relancer » écrit un mail à relire, avec le même lien.

## Les états

| État | Quand |
|---|---|
| Envoyé | parti depuis moins de 3 jours, sans confirmation |
| À relancer | 3 jours sans confirmation, ni relance |
| Reçu | la personne a confirmé |
| Terminé | facture payée, devis répondu, contrat signé, brief terminé : plus rien à relancer |
| Lien fermé, lien fini | fermé par l'agence, ou plus de 60 jours |

## Ce que l'app ne sait pas

- Un PDF ouvert depuis la pièce jointe, ou « sans confirmer » : elle dit « Envoyé », jamais « pas ouvert ».
- Un brouillon envoyé depuis Gmail lui-même : l'envoi n'est pas noté. Il l'est quand le mail part de l'app.

## Où c'est

| Quoi | Où |
|---|---|
| Règles (états, textes des mails) | `src/lib/envois.ts` |
| Lectures, dépôt du PDF, lien | `src/lib/envoisDb.ts` |
| Page | `src/views/Envois.tsx` |
| État sur une facture ou un contrat | `src/components/etat-envoi.tsx` |
| « Envoyer » un brief | `src/components/envoyer-document.tsx` |
| Un mail part : ses liens passent « Envoyé » | `sendGmail` (`src/lib/mailSend.ts`) |
| Page de la marque | `public/recu/` |
| Fonction et règles serveur | `supabase/functions/envoi`, `_shared/envoi.ts` |
| Table et dossier privé `envois` | `supabase/sql/2026-12-31-envois.sql` |
| Test des droits | `scripts/rls-freelance/test-envois.sql` |

## Garde-fous

- Le lien est tiré au hasard par la base (96 bits). Inconnu, fermé ou fini : la même réponse.
- L'app ne peut pas écrire une réception : seule la fonction le fait.
- Factures, avoirs et devis : fondateurs seulement, fichier compris (dossier `argent/`). Jamais un montant dans la notification.
- Le fichier est effacé quand le lien finit (60 jours), la ligne et le nom au bout de 12 mois.
- 30 confirmations au plus par lien, une seule notification.

## Sans le SQL ou la fonction

L'app demande d'abord si la fonction répond (`envoi?ping=1`). Sinon, le mail part sans lien, comme avant, et la page « Envois » dit que le suivi n'est pas encore en service.

# Compta de l'agence en micro-entreprise

Synthèse des règles utilisées par la page **Compta** (`src/views/Compta.tsx`, calculs
`src/lib/compta.ts`, taux `src/lib/comptaRates.ts`). Sources officielles consultées le
**29 octobre 2026**. Ce n'est pas un avis comptable : chaque point marqué « à confirmer »
se valide avec un expert-comptable.

## Cotisations sociales (en % du chiffre d'affaires encaissé)

| Activité | Cotisations | Avec versement libératoire | Formation (CFP) |
|---|---|---|---|
| Prestations de services commerciales (BIC) | 21,2 % | 22,9 % | 0,1 % |
| Activité libérale non réglementée (BNC) | 25,6 % | 27,8 % | 0,2 % |
| Libéral réglementé Cipav (pour mémoire) | 23,2 % | 25,4 % | 0,2 % |

- Taux : [service-public.gouv.fr, F36232](https://entreprendre.service-public.gouv.fr/vosdroits/F36232) (page « vérifiée le 1er janvier 2026 »).
- Formation professionnelle : [service-public.gouv.fr, F23459](https://entreprendre.service-public.gouv.fr/vosdroits/F23459) : 0,1 % commerce, 0,3 % artisanat, 0,2 % libéral.
- Déclaration et paiement chaque mois ou chaque trimestre, au plus tard à la fin du mois qui suit la période (`periodDeadline` : 31 janvier pour le 4e trimestre, 30 avril pour le 1er). Voir « Déclarations » plus bas.

**Catégorie de l'agence : à confirmer.** Une agence d'influence qui touche des commissions
sur les contrats de ses talents fait de l'intermédiation ; selon la façon dont l'activité a été
déclarée (commerciale BIC ou libérale BNC), le taux est 21,2 % ou 25,6 %. Aucune source
officielle consultée ne tranche pour ce métier. L'app part sur **BNC (25,6 %)**, le taux le plus
prudent, modifiable dans les réglages. Le vrai taux est celui de l'attestation URSSAF de l'agence.

## Seuils

- **Micro-entreprise** : 83 600 € HT de chiffre d'affaires pour les services (BIC) et le libéral
  (BNC), 203 100 € pour la vente. On ne sort du régime qu'après deux années de suite au-dessus.
  [service-public.gouv.fr, F32353](https://entreprendre.service-public.gouv.fr/vosdroits/F32353).
- **Franchise en base de TVA** (services, 2026, inchangée) : 37 500 € de CA l'année précédente
  (au-delà : TVA au 1er janvier suivant) ; seuil majoré 41 250 € sur l'année en cours (au-delà :
  TVA dès le jour du dépassement). Mention obligatoire sur les factures : « TVA non applicable,
  art. 293 B du CGI ». [service-public.gouv.fr, F21746](https://entreprendre.service-public.gouv.fr/vosdroits/F21746).

## Ce qui compte dans le chiffre d'affaires de l'agence

L'agence encaisse parfois pour le compte du créateur. Ce qui compte dans SON chiffre d'affaires
dépend de la façon dont elle facture la marque :

- **Elle facture en son nom** (intermédiaire « opaque », comme les factures de l'app aujourd'hui :
  émetteur TTP Creators, facturé à la marque) : elle est réputée avoir réalisé toute la prestation.
  Tout le HT est son chiffre d'affaires (cotisations, seuils, TVA sur le total si assujettie).
- **Elle facture au nom et pour le compte du créateur** (intermédiaire « transparent », mandat
  écrit) : seule sa commission est son chiffre d'affaires ; la part du créateur passe en compte
  de tiers.

Sources : [BOI-TVA-CHAMP-10-10-40-40](https://bofip.impots.gouv.fr/bofip/323-PGP.html/identifiant=BOI-TVA-CHAMP-10-10-40-40-20210813)
(intermédiaires agissant en leur nom ou au nom d'autrui),
[BOI-TVA-BASE-10-10-30](https://bofip.impots.gouv.fr/bofip/488-PGP.html/identifiant=BOI-TVA-BASE-10-10-30-20220511)
(débours exclus de la base s'ils sont engagés au nom et pour le compte du mandant),
[BOI-TVA-DECLA-30-20-10-30](https://bofip.impots.gouv.fr/bofip/13244-PGP.html/identifiant=BOI-TVA-DECLA-30-20-10-30-20220629)
(mandat de facturation : « facture établie par A au nom et pour le compte de B »).

**À confirmer** : le régime réel de l'agence. L'écart est énorme : en facturant en son nom,
quelques collabs suffisent à dépasser 37 500 € et donc la franchise de TVA. Réglage « Factures
aux marques » de la page Compta.

## Ce que l'app calcule

- **Sur le compte pro** : factures payées encaissées par l'agence (TTC) + factures de commission
  payées par les créateurs, moins les versements aux créateurs (page Reversements). Solde
  théorique : les autres dépenses et rentrées de l'agence n'y sont pas.
- **À mettre de côté** : part des créateurs pas encore versée ; cotisations des périodes pas
  encore déclarées, même échues (un oubli reste à payer) ; TVA encaissée des périodes où elle
  n'est pas encore déclarée.
- **TVA à vérifier** (depuis le 16 décembre 2026) : la TVA écrite sur une facture au nom de l'agence
  alors qu'elle est en franchise. Elle n'entre dans aucune déclaration, mais celle qui est encaissée
  compte dans « À mettre de côté » : une TVA facturée est en principe due du seul fait de sa mention
  ([BOI-TVA-DECLA-30-20-20-30](https://bofip.impots.gouv.fr/bofip/1531-PGP.html/identifiant=BOI-TVA-DECLA-30-20-20-30-20250108),
  3 de l'article 283 du CGI). « Réglée » range `tva-reglee:<id>` dans `comptaSettings` : la facture
  n'est pas modifiée.
- **Vraiment disponible** = solde − à mettre de côté.
- **Ce que je prends** (par collab) : commission HT, cotisations, net.
- **Deux façons d'encaisser** par collab (fiche collab) : l'agence encaisse puis reverse, ou le
  créateur encaisse et l'agence lui facture sa commission (« Créer la facture » prépare la bonne).
  Défaut : le « mandat d'encaissement » du contrat de représentation du créateur, sinon l'agence.

## L'année (onglet « L'année », depuis le 16 décembre 2026)

- Calculs dans `src/lib/comptaAnnee.ts`, à partir des mêmes lignes que le compte pro. Chaque mois, au
  centime : encaissé = TVA + part des créateurs + part de l'agence. Reste = part de l'agence − URSSAF
  (avant les dépenses, pas suivies). Une facture compte au jour du paiement, à l'heure de Paris.
- Le reste peut être négatif : une facture au nom de l'agence fait cotiser sur tout son HT, part du
  créateur comprise.
- Seuils : d'après les encaissements et les seuils 2026, sans prorata la première année.
- « À compléter » constate (numéros manquants, dates, adresse et SIRET des clients, mentions de
  l'émetteur) et ne corrige rien.
- « Télécharger » : classeur Excel (`comptaDossier.ts`, `comptaDossierFichier.ts`), 8 onglets. Le mode
  de règlement vient de la facture ; vide sur les anciennes, il reste à compléter à la main.

## Déclarations (« À déclarer », depuis le 30 novembre 2026)

- La page Compta écrit chaque période en clair : « URSSAF du 4e trimestre 2026 : chiffre
  d'affaires, cotisations, à déclarer avant le 31 janv. 2027 ». Le bouton « C'est déclaré »
  apparaît une fois la période terminée ; il range `declared:urssaf:<période>` (date, prénom)
  dans la clé d'argent `comptaSettings` (fondateurs, pas de SQL). « Annuler » reste possible
  30 jours.
- Une période ne sort plus de « À mettre de côté » parce que sa date limite est passée : seulement
  par « C'est déclaré ». Échue sans déclaration, elle passe « En retard ».
- **Anciennes périodes** : avant cette nouveauté, l'app supposait réglée toute période échue.
  Celles dont la date limite est passée avant le 1er décembre 2026 (`DECLARATIONS_FROM`) restent
  considérées comme déclarées : pas d'alerte sur un passé déjà réglé. Le 4e trimestre 2026 est
  la première période à déclarer dans l'app.
- **Accueil** : une ligne « Déclarer l'URSSAF du … » 7 jours avant la date limite, jusqu'à
  « C'est déclaré » (fondateurs seulement), montant et date compris. Elle passe dans « Demain »
  la veille, puis dans « Aujourd'hui » le dernier jour et tant qu'elle est en retard. Son
  panneau a le même bouton « C'est déclaré » que la page Compta (pas de « C'est fait », qui
  n'enregistrerait rien) ; « Annuler » reste dans la page Compta. L'outil `compta` du
  connecteur (Alfred) liste les mêmes déclarations à faire.
- **TVA** (agence assujettie seulement ; en franchise rien n'est compté) : montant par période et
  « C'est déclaré » à part, mais **aucune date limite** : elle dépend du régime de TVA (CA3
  mensuelle ou trimestrielle, CA12 annuelle avec acomptes), que l'app ne connaît pas. Pas de
  rappel à l'Accueil pour la TVA.
- **Pas modélisé** : la déclaration à zéro d'une période sans chiffre d'affaires (aucune ligne
  ne s'affiche alors). Changer « Chaque mois / Chaque trimestre » change les périodes : une
  déclaration notée sur l'ancien découpage ne compte plus.

**Limite** : la date de paiement (`paid_at`) est le jour où la facture est passée « Payée » dans l'app,
pas forcément celui du virement. Sans elle (anciennes factures), une facture compte à sa date
d'émission, sinon à son échéance.

## Mentions des factures

Depuis le lot 2 (16 décembre 2026), `src/lib/factureMentions.ts` écrit et contrôle les mentions :

- « EI » suit le nom d'une micro-entreprise qui ne l'écrit nulle part
  ([service-public.gouv.fr, F31808](https://entreprendre.service-public.gouv.fr/vosdroits/F31808)).
- SIREN du client (les 9 premiers chiffres du SIRET) et « Prestation de services » : demandés aux
  micro-entreprises au 1er septembre 2027, écrits dès maintenant.
- « Il manque : … » prévient avant d'émettre, sans bloquer.
- Mode de règlement : choisi sur la facture (virement par défaut), repris dans le livre des recettes.
  Vide sur les anciennes factures : l'app ne devine pas.

**Facture émise** (depuis le 30 décembre 2026) : la base en garde une copie complète
(`factures_figees`) et refuse tout changement de client, montant, échéance ou numéro. Le PDF est rangé
une seule fois. « Corriger » fait l'avoir, puis ouvre une nouvelle facture qui cite celle qu'elle
remplace. La commission, jamais imprimée, reste modifiable.

**Numéro faux** : « Changer le numéro » (menu d'une facture, d'un devis ou d'un contrat, fondateurs pour
les factures). Jamais un numéro déjà pris, ni une facture qui a un avoir. L'ancien numéro reste noté
(`factures_figees.anciens`), le PDF est refait et l'ancien fichier reste rangé. La fenêtre dit les numéros
qui manqueront dans la suite : il faut pouvoir l'expliquer au comptable. Une facture déjà reçue par le
client se corrige normalement par « Corriger ».

**Acompte** : l'acompte d'un devis est une « Facture d'acompte » ; la facture finale le retire, avec
son numéro et sa date.

**Avoir** : il cite le numéro et la date de la facture annulée
(BOI-TVA-DECLA-30-20-20-20, V). Table `avoirs`,
suite à part « AV-AAAA-NNN », créé par la fonction `facture_avoir` qui annule aussi la facture.
Les avoirs sont dans le dossier Excel. Aucune source officielle trouvée n'impose ni n'interdit une
suite à part : à confirmer avec un comptable.

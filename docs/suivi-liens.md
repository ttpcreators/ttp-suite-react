# Qui a ouvert les liens envoyés

Demande de Gianni, avec l'accord de Marc (1er janvier 2027) : pour chaque personne à qui l'agence écrit, savoir si elle a ouvert le media kit ou la page de vente, même trois mois après, pour mieux cibler la prospection. Ce choix remplace celui du 16 décembre 2026 (compteur sans nom, qui continue à côté).

## Le parcours

1. **Envoyer.** Rien ne change pour celui qui écrit : le lien reste `ttpcreators.pro/mediakit/ana/`. Le code du destinataire s'ajoute au moment où le mail part (`?c=3fa9c1d27b60`). Un brouillon n'en contient jamais, et un lien recopié d'un autre mail reçoit le bon code.
2. **Ouvrir.** La page compte une ouverture après 5 secondes d'affichage et un vrai geste (défiler, toucher). Un antivirus ouvre la page sans la lire : il ne compte presque jamais. Le code disparaît de l'adresse, pour qu'un lien recopié vers un collègue ne porte pas le nom d'un autre.
3. **Lire.** Fiche d'un contact (« Liens envoyés »), page Envois › Media kits (7 jours, 30 jours, 3 mois, 1 an), et outil `ouvertures_liens` du connecteur (n'importe quelles dates). L'app et l'outil lisent les mêmes chiffres, calculés par la base (`suivi_bilan`).

## Ce qui est suivi

| Lien | Suivi |
|---|---|
| Media kit de l'agence, d'un créateur, en anglais, UGC | oui |
| Page de vente | oui |
| Un créateur vu depuis le media kit de l'agence | oui, sur la même personne |
| PDF d'un media kit, autres pages | non |
| Mail parti de la file d'envoi, d'Alfred, du connecteur ou de l'app | oui |
| Mail ou brouillon envoyé à la main depuis Gmail ou Spark | non |
| Lien donné sur LinkedIn, WhatsApp ou en DM | non |

## Les chiffres d'une période

- **Ont ouvert** : sur les personnes à qui un lien est parti pendant la période, celles qui ont ouvert après cet envoi, même des mois plus tard. Une personne compte une fois. Le taux d'une semaine récente monte donc encore les jours suivants.
- **Dans les 7 jours** : le chiffre pour comparer deux périodes d'âge différent.
- **Ouvertures pendant la période** : ce qui a été ouvert, même envoyé avant.
- Chaque envoi est gardé avec sa date (`suivi_envois`) : une relance n'efface pas le premier envoi.
- Deux ouvertures dans la même demi-heure n'en font qu'une.

## Les règles

- **Une personne, un code.** Tiré au hasard par la base (48 bits), il ne contient ni nom ni adresse. C'est la première adresse « À » ; jamais l'agence ni un créateur du roster.
- **Le strict minimum** : le contact, la page, la date. Ni adresse IP, ni appareil, ni cookie.
- **Rien n'est ajouté au mail** (Gianni, 1er janvier 2027 : « enlève la ligne grise »). L'information est dans `/confidentialite/` du site et en bas de la page de vente. Un refus arrive par mail ; il efface tout et les prochains liens partent sans code : `select public.lien_refus(code) from public.suivi_contacts where email = '…';`
- **« Ne pas me suivre »** demandé par le navigateur : rien n'est compté.
- **13 mois** après le dernier envoi ou la dernière ouverture, tout s'efface. Seul le refus reste.
- **On ne dit jamais à un contact qu'on a vu son ouverture.**
- **Le suivi ne bloque jamais un mail** : base lente, SQL absent, mail illisible, il part tel quel.

La CNIL demande en principe d'informer la personne et d'avoir son accord avant un suivi individuel, même entre professionnels. Gianni et Marc ont choisi de le faire en le sachant. Pour tout arrêter : retirer l'appel à `codeSuivi` (`ttp-mcp/gmail.ts`, `gmail-send`), redéployer, puis vider les trois tables.

## Ce que l'app ne sait pas

- « Pas ouvert » : le lien n'a pas été ouvert. Le mail, lui, a pu être lu.
- Le créateur en copie cachée reçoit le même lien : s'il l'ouvre, cela compte pour la marque. Un navigateur où il s'est connecté à TTP Suite (app.ttpcreators.pro), ou qui a ouvert un media kit depuis l'app, est reconnu et ne compte pas (`marquerMaison`). Le navigateur intégré de son app mail, non.
- Un mail transféré : le collègue compte pour la première personne.

## Où c'est

| Quoi | Où |
|---|---|
| Repérer les liens, poser le code, période, taux | `supabase/functions/_shared/suiviLiens.ts` (testé) |
| Code du destinataire, note « parti » | `supabase/functions/_shared/suiviLiensDb.ts` |
| Envois | `ttp-mcp/gmail.ts` (`sendDraft`, `sendMail`), `gmail-send` |
| Lecture sur les media kits | dépôt du site, `mediakit/_assets/ouvertures.js` |
| Lecture sur la page de vente | `public/proposition/page.js`, fonction `proposition` |
| Affichage | `src/components/liens-ouverts.tsx`, `src/lib/suiviLiens.ts` |
| Base | `supabase/sql/2027-01-01-suivi-liens.sql` |

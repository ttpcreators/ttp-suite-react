# Qui a ouvert les liens envoyés

Demande de Gianni, avec l'accord de Marc (1er janvier 2027) : pour chaque personne à qui l'agence écrit, savoir si elle a ouvert le media kit ou la page de vente, même trois mois après, pour mieux cibler la prospection. Ce choix remplace celui du 16 décembre 2026 (compteur sans nom, qui continue à côté).

## Le parcours

1. **Envoyer.** Rien ne change pour celui qui écrit : le lien reste `ttpcreators.pro/mediakit/ana/`. Le code du destinataire s'ajoute au moment où le mail part (`?c=3fa9c1d27b60`). Un brouillon n'en contient jamais, et un lien recopié d'un autre mail reçoit le bon code.
2. **Ouvrir.** La page compte une ouverture après 5 secondes d'affichage et un vrai geste (défiler, toucher). Un antivirus ouvre la page sans la lire : il ne compte presque jamais. Le code disparaît de l'adresse, pour qu'un lien recopié vers un collègue ne porte pas le nom d'un autre.
3. **Lire.** Fiche d'un contact (« Liens envoyés »), page Envois › Media kits, et outil `ouvertures_liens` du connecteur.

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

## Les règles

- **Une personne, un code.** Tiré au hasard par la base (48 bits), il ne contient ni nom ni adresse. C'est la première adresse « À » ; jamais l'agence ni un créateur du roster.
- **Le strict minimum** : le contact, la page, la date. Ni adresse IP, ni appareil, ni cookie.
- **Le mail le dit** : une ligne grise en bas (« Nos liens nous indiquent si la page a été consultée. Ne pas suivre mes visites »). Un refus efface tout ; les prochains liens partent sans code. Détail dans `/confidentialite/` du site.
- **« Ne pas me suivre »** demandé par le navigateur : rien n'est compté.
- **13 mois** après le dernier envoi ou la dernière ouverture, tout s'efface. Seul le refus reste.
- **On ne dit jamais à un contact qu'on a vu son ouverture.**
- **Le suivi ne bloque jamais un mail** : base lente, SQL absent, mail illisible, il part tel quel.

La CNIL demande en principe l'accord de la personne avant un suivi individuel, même entre professionnels. Gianni et Marc ont choisi de le faire en le sachant. Pour tout arrêter : retirer l'appel à `codeSuivi` (`ttp-mcp/gmail.ts`, `gmail-send`), redéployer, puis vider les trois tables.

## Ce que l'app ne sait pas

- « Pas ouvert » : le lien n'a pas été ouvert. Le mail, lui, a pu être lu.
- Le créateur en copie cachée reçoit le même lien : s'il l'ouvre, cela compte pour la marque. Un appareil qui a ouvert un media kit depuis TTP Suite est reconnu et ne compte plus.
- Un mail transféré : le collègue compte pour la première personne.

## Où c'est

| Quoi | Où |
|---|---|
| Repérer les liens, poser le code, mention | `supabase/functions/_shared/suiviLiens.ts` (testé) |
| Code du destinataire, note « parti » | `supabase/functions/_shared/suiviLiensDb.ts` |
| Envois | `ttp-mcp/gmail.ts` (`sendDraft`, `sendMail`), `gmail-send` |
| Lecture sur les media kits | dépôt du site, `mediakit/_assets/ouvertures.js` |
| Lecture sur la page de vente | `public/proposition/page.js`, fonction `proposition` |
| Affichage | `src/components/liens-ouverts.tsx`, `src/lib/suiviLiens.ts` |
| Base | `supabase/sql/2027-01-01-suivi-liens.sql` |

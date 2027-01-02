#!/usr/bin/env bash
# Test des droits d'un compte freelance, sur une base Supabase LOCALE (jamais la prod).
#
# Prérequis : Docker (ou Colima) et la CLI Supabase.
#   1. dans un dossier vide : supabase init, puis supabase start
#   2. depuis la racine du dépôt :
#      bash scripts/rls-freelance/lancer.sh <dossier du supabase local> <conteneur db>
#      (conteneur : supabase_db_<project_id>, `docker ps` le donne)
#
# Le script recrée le schéma (SETUP.sql, deux passages pour l'ordre), vérifie que ses droits
# suffisent sur un projet neuf (droits-setup.sql), donne aux rôles ceux du projet de l'agence,
# applique la migration freelance, puis lance test.sql (tout dans une transaction annulée à la
# fin) et api.mjs (vrais appels HTTP).
set -euo pipefail
LOCAL="${1:?dossier du supabase local}"
DB="${2:-supabase_db_fltest}"
ICI="$(cd "$(dirname "$0")" && pwd)"
RACINE="$(cd "$ICI/../.." && pwd)"

psql_local() { docker exec -i "$DB" psql -U postgres -d postgres -v ON_ERROR_STOP="${STOP:-1}" -q "$@"; }

echo "→ Schéma (SETUP.sql, deux passages)"
STOP=0 psql_local < "$RACINE/supabase/SETUP.sql" > /dev/null 2>&1 || true
echo "→ Droits d'un projet neuf (ceux de SETUP.sql, et rien d'autre)"
psql_local < "$ICI/droits-setup.sql"
# Les projets Supabase récents ne donnent plus de droits par défaut aux rôles de l'API ;
# le projet de l'agence, plus ancien, les a, visiteurs compris. On les remet pour tester comme en
# prod (les règles d'accès doivent tout bloquer seules), puis SETUP.sql (2e passage) applique ses
# propres retraits.
psql_local -c "grant usage on schema public, agent to anon, authenticated, service_role;
  grant all on all tables in schema public, agent to anon, authenticated, service_role;
  grant all on all sequences in schema public, agent to anon, authenticated, service_role;" > /dev/null
STOP=0 psql_local < "$RACINE/supabase/SETUP.sql" 2>&1 | grep -E "^psql.*ERROR" || true

echo "→ Migration freelance (deux fois : elle doit être relançable)"
for f in "$RACINE"/supabase/sql/2026-12-20-acces-freelance*.sql; do
  psql_local < "$f" > /dev/null 2>&1 || psql_local < "$f"
  psql_local < "$f" > /dev/null
done

echo "→ Migration « qui s'en charge » (deux fois)"
for f in "$RACINE"/supabase/sql/2026-12-20-taches-responsable.sql; do
  psql_local < "$f" > /dev/null
  psql_local < "$f" > /dev/null
done

echo "→ Migration « favoris des contacts » (deux fois)"
psql_local < "$RACINE/supabase/sql/2026-12-21-contacts-favoris.sql" > /dev/null
psql_local < "$RACINE/supabase/sql/2026-12-21-contacts-favoris.sql" > /dev/null

echo "→ Migration « tâches d'un freelance » (deux fois)"
psql_local < "$RACINE/supabase/sql/2026-12-29-taches-freelance.sql" > /dev/null
psql_local < "$RACINE/supabase/sql/2026-12-29-taches-freelance.sql" > /dev/null

echo "→ Migration « mails envoyés pour toi » (deux fois)"
psql_local < "$RACINE/supabase/sql/2026-12-30-mails-pour-createur.sql" > /dev/null
psql_local < "$RACINE/supabase/sql/2026-12-30-mails-pour-createur.sql" > /dev/null

echo "→ Migrations « factures » : numéro à l'émission, avoirs, factures figées (deux fois)"
for f in 2026-12-01-factures-numero-a-lemission 2026-12-16-factures-avoirs 2026-12-30-factures-figees; do
  psql_local < "$RACINE/supabase/sql/$f.sql" > /dev/null
  psql_local < "$RACINE/supabase/sql/$f.sql" > /dev/null
done

echo "→ Migration « documents envoyés par lien » (deux fois)"
psql_local < "$RACINE/supabase/sql/2026-12-31-envois.sql" > /dev/null
psql_local < "$RACINE/supabase/sql/2026-12-31-envois.sql" > /dev/null

echo "→ Migration « appels de Marc » (deux fois)"
psql_local < "$RACINE/supabase/sql/2027-01-01-appels.sql" > /dev/null 2>&1
psql_local < "$RACINE/supabase/sql/2027-01-01-appels.sql" > /dev/null 2>&1
psql_local < "$RACINE/supabase/sql/2027-01-01-appels-internes.sql" > /dev/null 2>&1
psql_local < "$RACINE/supabase/sql/2027-01-01-appels-internes.sql" > /dev/null 2>&1

echo "→ Migration « actions des créateurs dans la cloche » (deux fois)"
psql_local < "$RACINE/supabase/sql/2027-01-02-actions-createurs-cloche.sql" > /dev/null
psql_local < "$RACINE/supabase/sql/2027-01-02-actions-createurs-cloche.sql" > /dev/null

echo "→ Test SQL"
psql_local -At < "$ICI/test.sql" | grep -Ev '^[0-9a-f-]{36}$|^$' | tee /tmp/rls-freelance-sql.txt | grep -Ev '^OK ' || true
grep -q ", 0 échec(s)" /tmp/rls-freelance-sql.txt

echo "→ Test « qui s'en charge »"
psql_local -At < "$ICI/test-responsable.sql" | grep -E "^(OK|ÉCHEC)|tests responsable" | grep -Ev '^OK ' | tee /tmp/rls-responsable.txt
grep -q "tests responsable, 0 échec(s)" /tmp/rls-responsable.txt

echo "→ Test « favoris des contacts »"
psql_local -At < "$ICI/test-favoris.sql" | grep -E "^(OK|ÉCHEC)|tests favoris" | grep -Ev '^OK ' | tee /tmp/rls-favoris.txt
grep -q "tests favoris, 0 échec(s)" /tmp/rls-favoris.txt

echo "→ Test « mails envoyés pour toi »"
psql_local -At < "$ICI/test-mails-createur.sql" | grep -E "^(OK|ÉCHEC)|tests mails du créateur" | grep -Ev '^OK ' | tee /tmp/rls-mails-createur.txt
grep -q "tests mails du créateur, 0 échec(s)" /tmp/rls-mails-createur.txt

echo "→ Test « factures émises »"
psql_local -At < "$ICI/test-factures.sql" | grep -E "^(OK|ÉCHEC)|tests factures" | grep -Ev '^OK ' | tee /tmp/rls-factures.txt
grep -q "tests factures, 0 échec(s)" /tmp/rls-factures.txt

echo "→ Test « documents envoyés par lien »"
psql_local -At < "$ICI/test-envois.sql" | grep -E "^(OK|ÉCHEC)|tests envois" | grep -Ev '^OK ' | tee /tmp/rls-envois.txt
grep -q "tests envois, 0 échec(s)" /tmp/rls-envois.txt

echo "→ Test « appels de Marc »"
sed -e "/^-- MIGRATION/r $RACINE/supabase/sql/2027-01-01-appels.sql" "$ICI/test-appels.sql" | psql_local -At | grep -E "^(OK|ÉCHEC)|tests appels" | grep -Ev '^OK ' | tee /tmp/rls-appels.txt
grep -q "tests appels, 0 échec(s)" /tmp/rls-appels.txt

echo "→ Test « actions des créateurs dans la cloche »"
psql_local -At < "$ICI/test-cloche.sql" | grep -E "^(OK|ÉCHEC)|tests cloche" | grep -Ev '^OK ' | tee /tmp/rls-cloche.txt
grep -q "tests cloche, 0 échec(s)" /tmp/rls-cloche.txt

echo "→ Test API (HTTP)"
eval "$(cd "$LOCAL" && supabase status -o env 2>/dev/null | grep -E '^(API_URL|ANON_KEY|SERVICE_ROLE_KEY)=' | sed 's/^/export /')"
node "$ICI/api.mjs"

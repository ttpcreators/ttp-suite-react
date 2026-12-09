-- TITRE : TTP Suite · Mémoire créateur, refus et envie (2026-12-09)
-- ============================================================================
-- Deux nouvelles catégories pour agent.memoire_createurs : « refus » (une marque, un
-- secteur, un format ou une condition qu'un créateur refuse) et « envie » (ce qu'il
-- aimerait faire). Avant, un refus allait dans preference_tournage et une envie dans
-- objectif, reconnus seulement par un préfixe « REFUS : » ou « ENVIE : » dans le texte.
--   1) La contrainte check de la colonne categorie accepte les deux nouvelles valeurs.
--   2) Les lignes existantes ne bougent pas (le texte garde son préfixe, l'app et le
--      connecteur reconnaissent les deux formes).
-- Le connecteur (ttp-mcp) marche avant ce SQL : la base refuse « refus » ou « envie »,
-- il réessaie avec l'ancienne catégorie et le préfixe.
-- Rien à déployer pour ce SQL. Relançable sans risque. Retour arrière : remettre la
-- contrainte d'avant (sans refus ni envie), après avoir rangé les lignes refus et envie.
-- ============================================================================
do $do$
declare c text;
begin
  -- Toutes les contraintes check qui portent sur categorie (le nom donné par Postgres peut varier).
  for c in
    select con.conname from pg_constraint con
      join pg_class t on t.oid = con.conrelid
      join pg_namespace n on n.oid = t.relnamespace
     where n.nspname = 'agent' and t.relname = 'memoire_createurs' and con.contype = 'c'
       and pg_get_constraintdef(con.oid) ilike '%categorie%'
  loop
    execute format('alter table agent.memoire_createurs drop constraint %I', c);
  end loop;
  alter table agent.memoire_createurs add constraint memoire_createurs_categorie_check check (categorie in
    ('anniversaire','projet','voyage','examen','objectif','preference_tournage','disponibilite','refus','envie'));
end $do$;

-- Contrôle : une seule contrainte, qui cite 'refus' et 'envie' → true · true
select pg_get_constraintdef(con.oid) ilike '%''refus''%' as refus,
       pg_get_constraintdef(con.oid) ilike '%''envie''%' as envie
  from pg_constraint con
  join pg_class t on t.oid = con.conrelid
  join pg_namespace n on n.oid = t.relnamespace
 where n.nspname = 'agent' and t.relname = 'memoire_createurs' and con.contype = 'c'
   and pg_get_constraintdef(con.oid) ilike '%categorie%';

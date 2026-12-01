-- TITRE : TTP Suite · « Dis Siri, Alfred » : l'auteur d'une demande venue du serveur (2026-12-02)
-- La fonction alfred-raccourci (raccourci Siri de Marc, protégé par un code secret) dépose ses
-- demandes avec la clé de service : il n'y a pas de session, donc le déclencheur
-- alfred_demande_auteur effaçait l'auteur. Désormais : une demande insérée par le serveur (rôle
-- service_role, jamais le navigateur) garde l'auteur qu'il a écrit ; toutes les autres prennent,
-- comme avant, le nom du compte connecté. Relançable sans risque.

create or replace function agent.demande_auteur() returns trigger
language plpgsql security definer set search_path = public, agent as $$
begin
  if coalesce(auth.role(), '') = 'service_role' and nullif(trim(new.auteur), '') is not null then
    new.auteur_id := null;
    return new;
  end if;
  new.auteur := agent.qui_agit();
  new.auteur_id := auth.uid();
  return new;
end $$;
revoke all on function agent.demande_auteur() from public, anon, authenticated;

-- Contrôle : la fonction contient bien la branche du serveur.
select position('service_role' in pg_get_functiondef('agent.demande_auteur()'::regprocedure)) > 0 as serveur_garde_auteur;

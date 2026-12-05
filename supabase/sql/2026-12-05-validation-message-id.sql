-- TITRE : TTP Suite · TTP Validation : les messages du groupe suivent l'état (2026-12-05)
-- ============================================================================
-- Histoire 3 de agents/alfred/specs/001-validation-fluide (demande de Marc, 5 décembre 2026) :
-- après « Tout envoyer », ou une proposition validée dans la page Agents, les anciens messages
-- du groupe TTP Validation gardaient leurs boutons. Maintenant, chaque message suit l'état de sa
-- proposition, par n'importe quel chemin : ✅ Validé ou ❌ Refusé en tête, sans boutons.
--
--   • agent.actions.telegram_message_id : l'identifiant du message posté dans le groupe
--     (rempli par ttp-mcp, proposer_action, juste après l'envoi) ;
--   • un déclencheur : quand le statut quitte « a_valider » et que la colonne est remplie, un
--     appel pg_net réveille la fonction validation-telegram (route /maj), qui relit la
--     proposition et met son message à jour, une seule fois.
--
-- Les clics dans le groupe (Confirmer, Refuser, Modifier, Ne pas répondre) mettent leur message
-- à jour eux mêmes et effacent l'identifiant avant : la route ne repasse pas derrière.
-- Un message de plus de 48 h que Telegram ne laisse plus modifier : la route ignore le refus.
-- Le déclencheur ne bloque jamais l'écriture (toute erreur est avalée).
-- Rien de destructif. Peut être relancé sans risque.
-- ============================================================================

alter table agent.actions add column if not exists telegram_message_id bigint;

create or replace function agent.maj_message_validation() returns trigger
language plpgsql security definer set search_path = public, agent, pg_temp as $$
begin
  if old.statut = 'a_valider' and new.statut is distinct from 'a_valider' and new.telegram_message_id is not null then
    begin
      perform net.http_post(
        url := 'https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/validation-telegram/maj',
        body := jsonb_build_object('id', new.id),
        headers := '{"Content-Type": "application/json"}'::jsonb
      );
    exception when others then null;
    end;
  end if;
  return new;
exception when others then
  return new;
end $$;
revoke execute on function agent.maj_message_validation() from public, anon, authenticated;

drop trigger if exists maj_message_validation on agent.actions;
create trigger maj_message_validation after update of statut on agent.actions
  for each row execute function agent.maj_message_validation();

-- Contrôle (une ligne) : attendu « true · true · true »
select
  exists (select 1 from information_schema.columns where table_schema = 'agent' and table_name = 'actions' and column_name = 'telegram_message_id') as colonne_ok,
  exists (select 1 from pg_proc where proname = 'maj_message_validation' and pronamespace = 'agent'::regnamespace)                                as fonction_ok,
  exists (select 1 from pg_trigger where tgname = 'maj_message_validation' and tgrelid = 'agent.actions'::regclass and not tgisinternal)          as declencheur_ok;

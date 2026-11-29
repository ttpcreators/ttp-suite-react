-- ============================================================================
-- 2026-11-29 · Carte du vendredi « Ce que l'agence a fait pour toi »
-- Titre Supabase : « Carte du vendredi : cron »
-- ----------------------------------------------------------------------------
-- Pourquoi : chaque vendredi, chaque créateur voit dans son Accueil ce que l'agence a fait
-- pour lui dans la semaine (tâches faites qui lui sont visibles, étapes de collab, briefs et
-- documents envoyés) et reçoit une notification. La carte s'affiche dans l'app dès que la
-- fonction carte-vendredi est déployée ; ce fichier n'ajoute que la notification.
--
-- Quoi : le job carte-vendredi, le vendredi à 15 h et 16 h UTC. La fonction ne garde que le
-- passage où il est 17 h à Paris (17 h toute l'année, été comme hiver) et n'envoie rien à un
-- créateur sans ligne cette semaine. Réglage : Paramètres › Notifications › Carte du vendredi.
--
-- Secret : rien en clair ici (dépôt public). Le CRON_SECRET est repris dans la commande du
-- job ttp-weekly-digest déjà en place, comme 2026-11-18-alfred-relie-a-l-app.sql.
--
-- Ordre : déployer d'abord la fonction carte-vendredi (verify_jwt = false dans
-- supabase/config.toml), puis lancer ce fichier. Relançable : le job est remplacé.
-- Retour arrière : select cron.unschedule('carte-vendredi');
--
-- Contrôle : la requête à la fin. Attendu : carte-vendredi · 0 15,16 * * 5 · true
-- ============================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $do$
declare v_secret text;
begin
  select substring(command from 'Bearer ([^'']+)') into v_secret
    from cron.job where jobname = 'ttp-weekly-digest' limit 1;
  if v_secret is null then
    raise exception 'Job ttp-weekly-digest introuvable : créer carte-vendredi à la main (POST de /functions/v1/carte-vendredi, corps {"kind":"vendredi"}, en-tête Bearer <CRON_SECRET>).';
  end if;
  if exists (select 1 from cron.job where jobname = 'carte-vendredi') then
    perform cron.unschedule('carte-vendredi');
  end if;
  perform cron.schedule('carte-vendredi', '0 15,16 * * 5', format($cmd$
    select net.http_post(
      url := 'https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/carte-vendredi',
      headers := jsonb_build_object('Authorization', 'Bearer %s', 'Content-Type', 'application/json'),
      body := '{"kind":"vendredi"}'::jsonb,
      timeout_milliseconds := 120000
    );
  $cmd$, v_secret));
end $do$;

-- Contrôle : carte-vendredi · 0 15,16 * * 5 · true (la commande, qui porte le secret, n'est pas affichée).
select jobname, schedule, active from cron.job where jobname = 'carte-vendredi';

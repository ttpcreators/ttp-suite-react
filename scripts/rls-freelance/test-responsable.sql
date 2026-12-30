-- Test « qui s'en charge » (sql/2026-12-20-taches-responsable.sql), base LOCALE seulement.
-- Comptes et fiches fictives ZZZ-*, tout est annulé à la fin. Lancé par lancer.sh.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
begin;
create temp table r (n serial, ok boolean, test text);
grant all on r to authenticated; grant all on r_n_seq to authenticated;

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000001a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'zzz-r-a@exemple.test', 'x', now(), now(), now()),
  ('00000000-0000-4000-8000-0000000001a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'zzz-r-b@exemple.test', 'x', now(), now(), now()),
  ('00000000-0000-4000-8000-0000000001f1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'zzz-r-f@exemple.test', 'x', now(), now(), now()),
  ('00000000-0000-4000-8000-0000000001c1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'zzz-r-c@exemple.test', 'x', now(), now(), now())
on conflict (id) do nothing;
update public.profiles set role = 'agency', agency_role = 'founder', display_name = 'ZZZ A' where user_id = '00000000-0000-4000-8000-0000000001a1';
update public.profiles set role = 'agency', agency_role = 'member', display_name = 'ZZZ B' where user_id = '00000000-0000-4000-8000-0000000001a2';
update public.profiles set role = 'freelance', creator_name = null, display_name = 'ZZZ F' where user_id = '00000000-0000-4000-8000-0000000001f1';
update public.profiles set role = 'creator', creator_name = 'ZZZ-RHors' where user_id = '00000000-0000-4000-8000-0000000001c1';
insert into public.creators (name) values ('ZZZ-RSuivi'), ('ZZZ-RHors') on conflict do nothing;
insert into public.freelance_createurs (user_id, creator) values ('00000000-0000-4000-8000-0000000001f1', 'ZZZ-RSuivi');
-- Tâche système (sans compte) : Libre.
insert into public.todos (id, text, creator) values ('00000000-0000-4000-8000-00000000e001', 'Libre suivie', 'ZZZ-RSuivi');
insert into public.todos (id, text) values ('00000000-0000-4000-8000-00000000e002', 'Libre agence');
insert into public.todos (id, text, creator) values ('00000000-0000-4000-8000-00000000e003', 'Libre cachée', 'ZZZ-RHors');
insert into r (ok, test) select assignee is null, 'tâche système : Libre' from public.todos where id = '00000000-0000-4000-8000-00000000e001';

-- Compte A (agence)
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000001a1","role":"authenticated"}';
set local role authenticated;
insert into public.todos (id, text) values ('00000000-0000-4000-8000-00000000e010', 'Créée par A');
insert into r (ok, test) select assignee = '00000000-0000-4000-8000-0000000001a1' and assigned_by = assignee, 'par défaut : à celui qui la crée' from public.todos where id = '00000000-0000-4000-8000-00000000e010';
insert into public.todos (id, text, assignee) values ('00000000-0000-4000-8000-00000000e011', 'Libre choisie', null);
insert into r (ok, test) select assignee is null, 'Libre choisie à la création' from public.todos where id = '00000000-0000-4000-8000-00000000e011';
update public.todos set assignee = '00000000-0000-4000-8000-0000000001a2', assigned_by = '00000000-0000-4000-8000-0000000001a2' where id = '00000000-0000-4000-8000-00000000e010';
insert into r (ok, test) select assigned_by = '00000000-0000-4000-8000-0000000001a1', 'donnée à B : « de A », assigned_by non faussé' from public.todos where id = '00000000-0000-4000-8000-00000000e010';
insert into r (ok, test) select count(*) >= 3, 'taches_personnes : agence et freelance' from public.taches_personnes();
do $$ begin
  update public.todos set assignee = '00000000-0000-4000-8000-0000000001f1' where id = '00000000-0000-4000-8000-00000000e003';
  insert into r (ok, test) values (false, 'freelance + créateur non suivi : accepté');
exception when others then insert into r (ok, test) values (sqlerrm = 'createur_non_assigne', 'freelance + créateur non suivi : refusé');
end $$;
do $$ begin
  update public.todos set assignee = '00000000-0000-4000-8000-0000000001c1' where id = '00000000-0000-4000-8000-00000000e002';
  insert into r (ok, test) values (false, 'créateur responsable : accepté');
exception when others then insert into r (ok, test) values (sqlerrm = 'responsable_invalide', 'créateur responsable : refusé');
end $$;
update public.todos set assignee = '00000000-0000-4000-8000-0000000001f1' where id = '00000000-0000-4000-8000-00000000e002';
reset role;
insert into r (ok, test) select count(*) = 2, 'notifications : B et F prévenus, pas A' from public.todo_designations
  where todo_id in ('00000000-0000-4000-8000-00000000e010', '00000000-0000-4000-8000-00000000e002')
    and assignee <> '00000000-0000-4000-8000-0000000001a1';
insert into r (ok, test) select count(*) = 0, 'créée pour soi : pas de notification' from public.todo_designations where todo_id = '00000000-0000-4000-8000-00000000e011';

-- Créateur : ne touche pas au responsable
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000001c1","role":"authenticated"}';
set local role authenticated;
insert into public.todos (id, text, creator, assignee) values ('00000000-0000-4000-8000-00000000e020', 'Du créateur', 'ZZZ-RHors', '00000000-0000-4000-8000-0000000001a1');
reset role;
insert into r (ok, test) select assignee is null, 'créateur : ne choisit pas le responsable' from public.todos where id = '00000000-0000-4000-8000-00000000e020';

-- Freelance
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000001f1","role":"authenticated"}';
set local role authenticated;
insert into r (ok, test) select bool_or(id = '00000000-0000-4000-8000-00000000e002' and a_moi) and bool_or(id = '00000000-0000-4000-8000-00000000e001' and libre)
  and not bool_or(id = '00000000-0000-4000-8000-00000000e003') and not bool_or(id = '00000000-0000-4000-8000-00000000e011'),
  'freelance : les siennes + libres de ses créateurs, rien d''autre' from public.fl_taches();
select public.fl_prendre_tache('00000000-0000-4000-8000-00000000e001', true);
insert into r (ok, test) select a_moi, 'freelance : « Je m''en charge »' from public.fl_taches() where id = '00000000-0000-4000-8000-00000000e001';
do $$ begin
  perform public.fl_prendre_tache('00000000-0000-4000-8000-00000000e003', true);
  insert into r (ok, test) values (false, 'freelance : prend une tâche cachée');
exception when others then insert into r (ok, test) values (true, 'freelance : tâche cachée refusée');
end $$;
select public.fl_cocher_tache('00000000-0000-4000-8000-00000000e002', true);
insert into r (ok, test) select done, 'freelance : coche une tâche à elle sans créateur' from public.fl_taches() where id = '00000000-0000-4000-8000-00000000e002';
do $$ begin
  perform 1 from public.taches_personnes();
  insert into r (ok, test) select count(*) = 0, 'freelance : taches_personnes vide' from public.taches_personnes();
end $$;
-- Ce qu'il ajoute reste à l'agence (sql/2026-12-29-taches-freelance.sql).
select public.fl_ajouter_tache('ZZZ-RSuivi', 'Note interne', null);
select public.fl_ajouter_idee('ZZZ-RSuivi', 'Idée du freelance');
insert into r (ok, test) select bool_or(a_moi), 'freelance : la tâche ajoutée est à lui' from public.fl_taches() where text = 'Note interne';
reset role;
insert into r (ok, test) select bool_and(source = 'agency' and not visible_createur), 'freelance : la tâche ajoutée reste interne' from public.todos where text = 'Note interne';
insert into r (ok, test) select bool_and(source = 'agency'), 'freelance : l''idée ajoutée vient de l''agence' from public.ideas where text = 'Idée du freelance';

-- Le créateur suivi : la garde tient toujours pour lui.
update public.profiles set creator_name = 'ZZZ-RSuivi' where user_id = '00000000-0000-4000-8000-0000000001c1';
update public.todos set visible_createur = true where id = '00000000-0000-4000-8000-00000000e001';
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000001c1","role":"authenticated"}';
set local role authenticated;
insert into r (ok, test) select count(*) = 0, 'créateur : ne lit pas la tâche interne du freelance' from public.todos where text = 'Note interne';
insert into r (ok, test) select count(*) = 1, 'créateur : lit la tâche rendue visible' from public.todos where id = '00000000-0000-4000-8000-00000000e001';
do $$ begin
  update public.todos set done = true where id = '00000000-0000-4000-8000-00000000e001';
  insert into r (ok, test) values (false, 'créateur : coche une tâche suivie par l''agence');
exception when others then insert into r (ok, test) values (sqlerrm = 'Tâche suivie par ton agence', 'créateur : tâche suivie par l''agence refusée');
end $$;
insert into public.todos (text, creator, source) values ('Dite de l''agence', 'ZZZ-RSuivi', 'agency');
reset role;
insert into r (ok, test) select bool_and(source = 'creator'), 'créateur : la tâche qu''il écrit reste la sienne' from public.todos where text = 'Dite de l''agence';

select case when ok then 'OK    ' else 'ÉCHEC ' end || test from r order by ok, n;
select format('%s tests responsable, %s échec(s)', count(*), count(*) filter (where not ok)) from r;
rollback;

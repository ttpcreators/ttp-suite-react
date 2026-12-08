-- TITRE : TTP Suite · tâches anciennes repassées en interne (2026-12-08)
-- ============================================================================
-- Le contrôle des données du 8 décembre 2026 a trouvé 17 tâches de l'agence encore
-- visibles dans l'espace de 7 créateurs alors qu'elles citent une adresse mail hors agence,
-- un montant, un taux de commission ou un autre créateur (règle tache_indiscrete,
-- _shared/controleCreateurs.ts). Toutes datent du 6 au 25 novembre 2026, avant le garde-fou
-- du 29 novembre (creer_tache, creer_element et modifier_element les écrivent désormais en
-- interne d'office). Depuis le 30 novembre, aucune tâche de ce genre n'a été créée visible.
-- Ce SQL passe ces 17 tâches en interne, comme le bouton « Passer en interne » de l'app.
-- Données seulement : rien à folder dans SETUP.sql. Relançable sans risque.
-- ============================================================================

update todos
set visible_createur = false, pour_createur = false
where done = false
  and source = 'agency'
  and id in (
    '892c6bce-d080-471e-8b8e-1e8160a6d94d', '29e6014a-ed59-4f89-8fae-cd5889796598',
    'f4987ab3-7783-49f3-bd46-cd229724dfb4', '658cf01d-b6c0-4b2c-9e4b-0149c479d790',
    'dbecdeaf-e1a2-4296-915a-1828dbb711dd', '01c9fef5-5186-429b-ac5f-86bd8684f34b',
    '6abb85f6-46da-4e59-a217-d2c6677fbaff', '6f81a78d-59e8-4e64-adf3-9f26398c70c0',
    '04eb7704-61ed-4f6a-af8e-ef1abb4af863', '3b8352ac-13ef-4970-8524-1a4d102def7b',
    '52382144-2b15-442d-9c4a-cd139038f233', '740d3a46-b3d4-40de-9dd3-0d766ebf2ec4',
    '701cf7e0-5cda-4bb9-82cf-321d14c3fe1c', '5909dc8a-da48-49a2-a7a1-4dba1dba178d',
    '6ddecf69-fd8c-42e3-9897-b1f602e13086', 'f2eed70a-d4a8-4c0c-a4dc-7719c09a2869',
    '7a9497e1-b5d7-421f-8b0a-51c3a77818e8'
  );

-- Contrôle : 0 attendu (aucune des 17 n'est encore lue par un créateur).
select count(*) as encore_visibles
from todos
where id in (
    '892c6bce-d080-471e-8b8e-1e8160a6d94d', '29e6014a-ed59-4f89-8fae-cd5889796598',
    'f4987ab3-7783-49f3-bd46-cd229724dfb4', '658cf01d-b6c0-4b2c-9e4b-0149c479d790',
    'dbecdeaf-e1a2-4296-915a-1828dbb711dd', '01c9fef5-5186-429b-ac5f-86bd8684f34b',
    '6abb85f6-46da-4e59-a217-d2c6677fbaff', '6f81a78d-59e8-4e64-adf3-9f26398c70c0',
    '04eb7704-61ed-4f6a-af8e-ef1abb4af863', '3b8352ac-13ef-4970-8524-1a4d102def7b',
    '52382144-2b15-442d-9c4a-cd139038f233', '740d3a46-b3d4-40de-9dd3-0d766ebf2ec4',
    '701cf7e0-5cda-4bb9-82cf-321d14c3fe1c', '5909dc8a-da48-49a2-a7a1-4dba1dba178d',
    '6ddecf69-fd8c-42e3-9897-b1f602e13086', 'f2eed70a-d4a8-4c0c-a4dc-7719c09a2869',
    '7a9497e1-b5d7-421f-8b0a-51c3a77818e8'
  )
  and (visible_createur = true or pour_createur = true);

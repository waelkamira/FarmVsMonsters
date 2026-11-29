-- Permanently retire plants removed from the game.
delete from public.stage_one_plant_catalog
where plant_key in ('radish', 'double-radish', 'electric-mushroom', 'electric-mushroom-level-1');

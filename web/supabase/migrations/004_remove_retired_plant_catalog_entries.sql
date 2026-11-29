-- Remove retired plant identities from existing player catalogues and inventories.
-- Historical coin transactions are retained as an audit trail.
delete from public.player_inventory
where item_key in ('radish', 'radish-level-1', 'double-radish', 'electric-mushroom', 'electric-mushroom-level-1');

delete from public.stage_one_plant_catalog
where plant_key in ('radish', 'radish-level-1', 'double-radish', 'electric-mushroom', 'electric-mushroom-level-1');

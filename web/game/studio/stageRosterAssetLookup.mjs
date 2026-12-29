function normalizeId(value){return String(value??"").trim().toLowerCase();}

function plantBaseId(value){return normalizeId(value).replace(/-level-\\d+$/,"");}

/**
 * Resolve the source Studio record for an existing stage roster entry.
 * Selection eligibility is intentionally separate: archived or otherwise
 * non-selectable records may still be referenced by a saved stage and must
 * retain their artwork in the roster preview.
 */
export function findStageRosterAsset(assets,type,id){
 const wanted=normalizeId(id);
 if(!wanted)return null;
 const candidates=(Array.isArray(assets)?assets:[]).filter(asset=>asset?.type===type&&normalizeId(asset.id));
 const exact=candidates.find(asset=>normalizeId(asset.id)===wanted);
 if(exact)return exact;
 if(type!=="plant")return null;
 const base=plantBaseId(wanted);
 return candidates.find(asset=>plantBaseId(asset.id)===base)||null;
}

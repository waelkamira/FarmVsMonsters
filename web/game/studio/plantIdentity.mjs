const PLANT_ID_ALIASES = Object.freeze({"energy-mushroom":"mushroom","hazelnut":"hazelnut-level-1"});
export function canonicalPlantId(id){const value=String(id||"").trim().toLowerCase();return PLANT_ID_ALIASES[value]||value;}
export function mergePlantLibraryEntries(_legacyBuiltIns,assets){
 const entries=new Map();
 for(const asset of Array.isArray(assets)?assets:[]){
  if(!asset||asset.type!=="plant"||typeof asset.id!=="string"||!asset.id.trim())continue;
  entries.set(asset.id,{...asset,type:"plant",builtin:false});
 }
 return [...entries.values()];
}

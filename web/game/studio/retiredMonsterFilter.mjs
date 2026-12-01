const RETIRED_MONSTER_IDS=new Set(["hyena","hyena-01","monster-hyena","dragon","dragon-01","monster-dragon"]);
export function isRetiredEnemyAsset(asset){
 if(asset?.type!=="monster")return false;
 const id=String(asset.id||"").trim().toLowerCase();
 const name=String(asset.name||"").trim().toLowerCase();
 return RETIRED_MONSTER_IDS.has(id)||name==="hyena"||name==="dragon";
}

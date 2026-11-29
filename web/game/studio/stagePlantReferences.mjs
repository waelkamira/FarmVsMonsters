import { canonicalPlantId } from "./plantIdentity.mjs";
export function validateStagePlantReferences(config,assets=[]){
 const available=new Set();
 for(const asset of Array.isArray(assets)?assets:[]){
  if(asset?.type==="plant"&&asset?.status!=="archived"&&typeof asset.id==="string")available.add(canonicalPlantId(asset.id));
 }
 const missing=[];
 const stages=config?.stages&&typeof config.stages==="object"?config.stages:{};
 for(const [stageId,stage] of Object.entries(stages)){
  for(const entry of Array.isArray(stage?.plants)?stage.plants:[]){
   const id=String(entry?.id||"").trim().toLowerCase();
   if(id&&!available.has(canonicalPlantId(id)))missing.push({stageId:String(stageId),id,enabled:entry.enabled!==false});
  }
 }
 return missing;
}

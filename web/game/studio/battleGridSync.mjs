function sameValue(left,right){return JSON.stringify(left??null)===JSON.stringify(right??null);}
export function mergeBattleGridLayouts({base,local,remote}){
 for(const [label,value] of [["base",base],["local",local],["remote",remote]]){
  if(!value||typeof value!=="object"||Array.isArray(value)||!value.stages||typeof value.stages!=="object"||Array.isArray(value.stages))throw new TypeError("Invalid "+label+" battle grid layout.");
 }
 const stages={};
 const keys=new Set([...Object.keys(base.stages),...Object.keys(local.stages),...Object.keys(remote.stages)]);
 for(const stageId of keys){
  const before=base.stages[stageId]??null;
  const localValue=local.stages[stageId]??null;
  const remoteValue=remote.stages[stageId]??null;
  let next;
  if(sameValue(localValue,before))next=remoteValue;
  else if(sameValue(remoteValue,before)||sameValue(localValue,remoteValue))next=localValue;
  else throw new Error("Battle grid sync conflict on stage "+stageId+": both local Studio and studio/assets changed this stage. Local draft was preserved.");
  if(next!==null)stages[stageId]=next;
 }
 return {...remote,...local,version:1,stages};
}

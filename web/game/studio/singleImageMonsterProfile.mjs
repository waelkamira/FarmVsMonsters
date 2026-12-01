const TEMPLATES=Object.freeze({
 "monster-standard":Object.freeze({archetype:"monster",intensity:1,speed:1}),
 "monster-heavy":Object.freeze({archetype:"monster",intensity:1.2,speed:.78}),
 "monster-fast":Object.freeze({archetype:"monster",intensity:.82,speed:1.35}),
 "monster-boss":Object.freeze({archetype:"monster",intensity:1.55,speed:.9})
});
const STATES=Object.freeze(["burn","freeze","electric-shock","poison","stun-stars","attack","hit","death","explosion"]);
const bounded=(value,min,max,fallback)=>{const n=Number(value??fallback);if(!Number.isFinite(n))throw new TypeError("قيمة الحركة يجب أن تكون رقماً.");return Math.round(Math.max(min,Math.min(max,n))*100)/100;};
export const SINGLE_IMAGE_MONSTER_STATES=STATES;
export const SINGLE_IMAGE_MONSTER_TEMPLATES=Object.freeze(Object.entries(TEMPLATES).map(([id,value])=>({id,...value})));
export function createSingleImageMonsterProfile(input={}) {
 const p=input&&typeof input==="object"?input:{};
 const templateId=TEMPLATES[p.templateId]?p.templateId:"monster-standard";
 const template=TEMPLATES[templateId];
 const states=p.states&&typeof p.states==="object"&&!Array.isArray(p.states)?p.states:{};
 const enabledStates={}; for(const id of STATES) enabledStates[id]=states[id]!==false; for(const [id,value] of Object.entries(states)) if(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)&&id.length<=48) enabledStates[id]=value!==false;
 return Object.freeze({version:1,enabled:p.enabled!==false,mode:"single-image",templateId,archetype:"monster",
  intensity:bounded(p.intensity,0,2.5,template.intensity),speed:bounded(p.speed,.25,3,template.speed),
  idle:p.idle!==false,locomotion:p.locomotion!==false,attack:p.attack!==false,hurt:p.hurt!==false,death:p.death!==false,spawn:p.spawn!==false,
  states:Object.freeze(enabledStates),motionOverrides:Object.freeze(Object.fromEntries(Object.entries(p.motionOverrides&&typeof p.motionOverrides==="object"?p.motionOverrides:{}).filter(([state])=>["idle","walk","run","attack","hurt","death","spawn","jump"].includes(state)).map(([state,values])=>[state,Object.freeze(Object.fromEntries(Object.entries(values&&typeof values==="object"?values:{}).filter(([key])=>["duration","windup","strike","recover","lean","recoil","tilt","fall","drop","height","squash","squashX","squashY","breath","sway","bob","speed","pop"].includes(key)).map(([key,value])=>[key,bounded(value,key==="duration"?80:0,key==="duration"?3000:200,0)]))) ]))),updatedAt:typeof p.updatedAt==="string"?p.updatedAt:null});
}

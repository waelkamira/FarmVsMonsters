import { createSkeletalRigProfile } from "./skeletalAnimation.mjs";

const HUMANOID = [
  ["root",null,0,0,"root"],["pelvis","root",0,-54,"pelvis"],["torso","pelvis",0,-48,"torso"],
  ["head","torso",0,-76,"head"],["arm_back","torso",-34,-38,"arm_back"],["forearm_back","arm_back",0,34,"forearm_back"],
  ["hand_back","forearm_back",0,30,"hand_back"],["arm_front","torso",36,-38,"arm_front"],["forearm_front","arm_front",0,34,"forearm_front"],
  ["hand_front","forearm_front",0,30,"hand_front"],["leg_back","pelvis",-17,0,"leg_back"],["shin_back","leg_back",0,34,"shin_back"],
  ["foot_back","shin_back",0,30,"foot_back"],["leg_front","pelvis",17,0,"leg_front"],["shin_front","leg_front",0,34,"shin_front"],
  ["foot_front","shin_front",0,30,"foot_front"]
];
const RIDER = [
  ...HUMANOID,
  ["mount_root","root",0,10,"mount_root"],["mount_body","mount_root",0,-34,"mount_body"],
  ["mount_head","mount_body",54,-20,"mount_head"],["mount_leg_front","mount_body",35,28,"mount_leg_front"],
  ["mount_leg_back","mount_body",-35,28,"mount_leg_back"]
];
const PLANT_STEM = [
  ["root",null,0,0,"root"],["stem","root",0,-40,"stem"],["head","stem",0,-62,"head"],
  ["leaf_back","stem",-32,-22,"leaf_back"],["leaf_front","stem",32,-22,"leaf_front"]
];
const PLANT_STATIC = [["root",null,0,0,"root"],["body","root",0,-20,"body"]];
const TEMPLATE_ROWS = Object.freeze({
  humanoid: HUMANOID, rider: RIDER, plant_stem: PLANT_STEM, plant_static: PLANT_STATIC
});
const ATTACHMENTS = Object.freeze({
  humanoid: [["hand_front","hand_front",0,0],["hand_back","hand_back",0,0],["head_top","head",0,-42],["fx_head","head",0,-24],["fx_center","torso",0,0],["fx_feet","root",0,0]],
  rider: [["hand_front","hand_front",0,0],["head_top","head",0,-42],["mount_front","mount_head",30,0],["fx_head","head",0,-24],["fx_center","torso",0,0],["fx_feet","root",0,0]],
  plant_stem: [["fx_head","head",0,-20],["fx_center","stem",0,0],["fx_feet","root",0,0],["leaf_front","leaf_front",0,0]],
  plant_static: [["fx_center","body",0,0],["fx_feet","root",0,0]]
});
const CLIP_IDS = Object.freeze(["idle","walk","move","attack","hurt","hit","die","death","frozen"]);
const LOOPING = new Set(["idle","walk","move","frozen"]);
const CLIP_ALIASES = Object.freeze({move:"walk",hit:"hurt",death:"die"});
const MOTIONS = Object.freeze({
  humanoid: {
    idle:{head:2,torso:1,arm_front:2,arm_back:-2},
    walk:{arm_front:-24,arm_back:24,leg_front:28,leg_back:-28,shin_front:-12,shin_back:12,head:1},
    attack:{arm_front:-78,forearm_front:34,torso:-5},
    hurt:{torso:-12,head:10,arm_front:38,arm_back:-30},
    die:{torso:82,head:18,arm_front:65,arm_back:-65,leg_front:38,leg_back:-38}
  },
  rider: {
    idle:{head:2,torso:1,mount_body:1,mount_head:2},
    walk:{arm_front:-20,arm_back:20,leg_front:24,leg_back:-24,mount_body:4,mount_leg_front:18,mount_leg_back:-18},
    attack:{arm_front:-78,forearm_front:34,torso:-5},
    hurt:{torso:-12,head:10,mount_body:-4},
    die:{torso:82,head:18,mount_body:40,arm_front:65,arm_back:-65}
  },
  plant_stem:{idle:{stem:2,head:2,leaf_front:5,leaf_back:-5},walk:{stem:3,head:4,leaf_front:18,leaf_back:-18},attack:{stem:-8,head:-12,leaf_front:-35,leaf_back:35},hurt:{stem:12,head:15},die:{stem:75,head:35,leaf_front:55,leaf_back:-55}},
  plant_static:{idle:{body:1},walk:{body:2},attack:{body:-8},hurt:{body:12},die:{body:70}}
});
function keyframe(timeMs, rotation, x, y, ease="inout") { return {timeMs,rotation,x,y,ease}; }
function buildClips(rigId, bones, motion={}, tuning={}) {
  const speedInput=Number(tuning.speedMul),ampInput=Number(tuning.amp);
  const speedMul=Math.max(0.1,Math.min(4,Number.isFinite(speedInput)?speedInput:1));
  const amp=Math.max(0,Math.min(4,Number.isFinite(ampInput)?ampInput:1));
  return CLIP_IDS.map((id) => {
    const sourceId=CLIP_ALIASES[id]||id;
    const baseDuration=id==="idle"?1200:(id==="walk"||id==="move")?720:(id==="attack")?520:(id==="hurt"||id==="hit")?360:(id==="frozen")?1000:700;
    const durationMs=Math.max(1,Math.round(baseDuration/(id==="idle"||id==="frozen"?1:speedMul)));
    const tracks = [];
    for (const bone of bones) {
      const amount = Number(motion[sourceId]?.[bone.id] || 0)*amp;
      if (!amount) continue;
      const base = {x:bone.x,y:bone.y};
      const sign = id==="idle" ? 1 : -1;
      const mid = keyframe(Math.round(durationMs/2), amount*sign, base.x, base.y);
      const end = keyframe(durationMs, id==="idle"||id==="walk"||id==="move" ? -amount*sign : 0, base.x, base.y);
      tracks.push({boneId:bone.id,keyframes:[keyframe(0,0,base.x,base.y),mid,end]});
    }
    return {id,name:id,durationMs,fps:24,loop:LOOPING.has(id),tracks};
  });
}
export function listStandardRigTemplates() {
  return Object.keys(TEMPLATE_ROWS).map((id)=>({id,boneCount:TEMPLATE_ROWS[id].length,clipIds:[...CLIP_IDS]}));
}
export function createStandardRigProfile({rigId="humanoid",parts={},equipment={},canvas={width:256,height:256},motion={},id="character",overrides={}}={}) {
  const rows=TEMPLATE_ROWS[rigId];
  if(!rows) throw new RangeError("Unknown standard rig template: "+rigId);
  const bones=rows.map(([boneId,parentId,x,y,slot])=>{
    const descriptor=parts[slot];
    return {
      id:boneId,name:slot,parentId,x,y,rotation:0,scaleX:1,scaleY:1,
      pivot:{x:Number(descriptor?.pivot?.x)||0,y:Number(descriptor?.pivot?.y)||0},
      part:descriptor?{assetId:descriptor.assetId||descriptor,frame:Number(descriptor.frame)||0}:null
    };
  });
  const equipmentParents={hand_front:"hand_front",hand_back:"hand_back",head_top:"head",mount_front:"mount_head"};
  for(const [slot,entry] of Object.entries(equipment)) {
    const parentId=equipmentParents[slot];
    if(!parentId||!bones.some((bone)=>bone.id===parentId)) throw new RangeError("Equipment slot is not supported by "+rigId+": "+slot);
    const assetId=typeof entry==="string"?entry:entry?.assetId;
    if(typeof assetId!=="string"||!assetId.trim()) throw new TypeError("Equipment "+slot+" requires an assetId.");
    bones.push({
      id:"gear-"+slot.replace(/_/g,"-"),name:"equipment:"+slot,parentId,
      x:Number.isFinite(Number(entry?.x))?Number(entry.x):0,
      y:Number.isFinite(Number(entry?.y))?Number(entry.y):(slot==="head_top"?-42:0),
      rotation:Number.isFinite(Number(entry?.rotation))?Number(entry.rotation):0,
      scaleX:Number.isFinite(Number(entry?.scaleX))&&Number(entry.scaleX)>0?Number(entry.scaleX):1,
      scaleY:Number.isFinite(Number(entry?.scaleY))&&Number(entry.scaleY)>0?Number(entry.scaleY):1,
      pivot:{x:Number.isFinite(Number(entry?.pivot?.x))?Number(entry.pivot.x):0,y:Number.isFinite(Number(entry?.pivot?.y))?Number(entry.pivot.y):0},
      part:{assetId,frame:Number(entry?.frame)||0}
    });
  }
  const {speedMul=1,amp=1,...clipMotion}=motion;
  const clipOverrides=Object.fromEntries(Object.entries(clipMotion).map(([clipId,values])=>[clipId,{...(MOTIONS[rigId][CLIP_ALIASES[clipId]||clipId]||{}),...values}]));
  const clips=buildClips(rigId,bones,{...MOTIONS[rigId],...clipOverrides},{speedMul,amp});
  const attachments=(ATTACHMENTS[rigId]||[]).map(([attachmentId,boneId,x,y])=>({id:attachmentId,name:attachmentId,boneId,x,y}));
  const profile={
    version:1,canvas,bones,attachments,hitboxes:[],clips,
    ...overrides
  };
  return createSkeletalRigProfile(profile);
}
export function createCharacterRigDefinition({id,rig="humanoid",parts={},equipment={},motion={},stats={},attachments={}}={}) {
  if(typeof id!=="string"||!id.trim()) throw new TypeError("Character id is required.");
  const base=createStandardRigProfile({rigId:rig,parts,equipment,motion});
  const attachmentIds=new Set(base.attachments.map((entry)=>entry.id));
  for(const name of Object.keys(attachments)) if(!attachmentIds.has(name)) throw new RangeError("Unknown standard attachment: "+name);
  const patchedAttachments=base.attachments.map((entry)=>({...entry,...(attachments[entry.id]||{})}));
  return Object.freeze({
    version:1,id,rig,rigProfile:createSkeletalRigProfile({...base,attachments:patchedAttachments}),
    equipment:Object.freeze({...equipment}),
    motion:Object.freeze({
      speedMul:Math.max(0.1,Math.min(4,Number.isFinite(Number(motion.speedMul))?Number(motion.speedMul):1)),
      amp:Math.max(0,Math.min(4,Number.isFinite(Number(motion.amp))?Number(motion.amp):1))
    }),
    stats:Object.freeze({hp:100,speed:30,...stats})
  });
}
export { CLIP_IDS as STANDARD_RIG_CLIPS };

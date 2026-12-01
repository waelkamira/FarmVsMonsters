export const STUDIO_MONSTER_ARCHETYPES = Object.freeze(["standard"]);
const LIMITS = Object.freeze({ hpMultiplier:[0.25,4], speedMultiplier:[0.25,2], damageMultiplier:[0.25,3], attackIntervalMultiplier:[0.25,3], widthScale:[0.5,2], heightScale:[0.5,2], spawnWeight:[0,100], firstWave:[1,10] });
function bounded(value, field, fallback) { const number=Number(value??fallback); const [min,max]=LIMITS[field]; if(!Number.isFinite(number)) throw new RangeError(field+" must be finite."); if((field==="spawnWeight"||field==="firstWave")&&!Number.isInteger(number)) throw new RangeError(field+" must be a whole number."); if(number<min||number>max) throw new RangeError(field+" must be between "+min+" and "+max+"."); return field==="spawnWeight"||field==="firstWave"?number:Math.round(number*100)/100; }
export function createStudioMonsterProfile(input={}) { const p=input&&typeof input==="object"?input:{}; const requestedArchetype=String(p.baseArchetype||"standard").trim().toLowerCase(); const baseArchetype=({generic:"standard",normal:"standard",default:"standard",basic:"standard"})[requestedArchetype]||requestedArchetype; if(!STUDIO_MONSTER_ARCHETYPES.includes(baseArchetype)) throw new RangeError("Choose a supported generic combat baseline."); return Object.freeze({baseArchetype,hpMultiplier:bounded(p.hpMultiplier,"hpMultiplier",1),speedMultiplier:bounded(p.speedMultiplier,"speedMultiplier",1),damageMultiplier:bounded(p.damageMultiplier,"damageMultiplier",1),attackIntervalMultiplier:bounded(p.attackIntervalMultiplier,"attackIntervalMultiplier",1),widthScale:bounded(p.widthScale,"widthScale",1),heightScale:bounded(p.heightScale,"heightScale",1),spawnWeight:bounded(p.spawnWeight,"spawnWeight",0),firstWave:bounded(p.firstWave,"firstWave",1)}); }
export function resolveStudioMonsterRuntimeProfile(base,custom,combat=null) {
  if(!base||!custom) throw new TypeError("A base combat profile and a Studio monster profile are required.");
  const combatConfig=combat&&typeof combat==="object"?combat:null;
  const authoredHp=Number(combatConfig?.hp);
  const authoredDamage=Number(combatConfig?.damage);
  const authoredCooldown=Number(combatConfig?.cooldownMs);
  const hp=Number.isFinite(authoredHp)&&authoredHp>0
    ? Math.round(authoredHp*custom.hpMultiplier)
    : Math.round(base.hp*custom.hpMultiplier);
  const plantDamage=Number.isFinite(authoredDamage)&&authoredDamage>=0
    ? Math.round(authoredDamage*custom.damageMultiplier)
    : Math.round(base.plantDamage*custom.damageMultiplier);
  const attackIntervalMs=Number.isFinite(authoredCooldown)&&authoredCooldown>=250
    ? Math.round(authoredCooldown*custom.attackIntervalMultiplier)
    : Math.round(base.attackIntervalMs*custom.attackIntervalMultiplier);
  return Object.freeze({
    ...base,
    hp:Math.max(1,hp),
    maxHp:Math.max(1,hp),
    speed:base.speed*custom.speedMultiplier,
    plantDamage:Math.max(0,plantDamage),
    attackIntervalMs:Math.max(250,attackIntervalMs),
    attackRange:Number.isFinite(Number(combatConfig?.range))?Math.max(24,Math.round(Number(combatConfig.range))):170,
    projectileSpeed:Number.isFinite(Number(combatConfig?.projectileSpeed))?Math.max(60,Math.round(Number(combatConfig.projectileSpeed))):460,
    projectileSizePercent:Number.isFinite(Number(combatConfig?.projectileSizePercent))?Math.max(25,Math.min(200,Math.round(Number(combatConfig.projectileSizePercent)))):100,
    projectileTrajectoryType:String(combatConfig?.projectileTrajectoryType||"straight"),
    projectilePathPoints:Array.isArray(combatConfig?.projectilePathPoints)?combatConfig.projectilePathPoints:null,
    projectileCurveX:Number(combatConfig?.projectileCurveX)||0,
    projectileCurveY:Number(combatConfig?.projectileCurveY)||0,
    projectileTargetOffsetX:Number(combatConfig?.projectileTargetOffsetX)||0,
    projectileTargetOffsetY:Number(combatConfig?.projectileTargetOffsetY)||0,
    projectileLaunchOffsetX:Number(combatConfig?.projectileLaunchOffsetX)||0,
    projectileLaunchOffsetY:Number(combatConfig?.projectileLaunchOffsetY)||0,
    projectileRotationMode:String(combatConfig?.projectileRotationMode||"auto"),
    projectileRotation:Number(combatConfig?.projectileRotation)||0,
    projectileRotationOffset:Number(combatConfig?.projectileRotationOffset)||0,
    projectileRotationSmoothing:Number(combatConfig?.projectileRotationSmoothing)||35,
    projectileRotationKeyframes:Array.isArray(combatConfig?.projectileRotationKeyframes)?combatConfig.projectileRotationKeyframes:null,
    damageType:String(combatConfig?.damageType||""),
    attackType:String(combatConfig?.attackType||combatConfig?.mode||"melee"),
    widthScale:base.widthScale*custom.widthScale* (Number(combatConfig?.sizePercent)||100)/100,
    heightScale:base.heightScale*custom.heightScale* (Number(combatConfig?.sizePercent)||100)/100
  });
}
export function selectWeightedStudioMonster(monsters,wave,randomInt) { if(!Array.isArray(monsters)||typeof randomInt!=="function") return null; const candidates=monsters.filter(m=>m?.monsterProfile?.spawnWeight>0&&m.monsterProfile.firstWave<=wave); const total=candidates.reduce((s,m)=>s+m.monsterProfile.spawnWeight,0); if(!total||randomInt(1,100)>Math.min(100,total)) return null; let roll=randomInt(1,total); for(const m of candidates){roll-=m.monsterProfile.spawnWeight;if(roll<=0)return m;} return candidates[candidates.length-1]||null; }

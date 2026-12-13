export const STUDIO_MONSTER_ARCHETYPES = Object.freeze(["standard","tank","fast","ranged","armored","boss"]);
const LIMITS = Object.freeze({ hpMultiplier:[0.25,4], speedMultiplier:[0.25,2], damageMultiplier:[0.25,3], attackIntervalMultiplier:[0.25,3], widthScale:[0.5,2], heightScale:[0.5,2], spawnWeight:[0,100], firstWave:[1,10] });
function bounded(value, field, fallback) { const number=Number(value??fallback); const [min,max]=LIMITS[field]; if(!Number.isFinite(number)) throw new RangeError(field+" must be finite."); if((field==="spawnWeight"||field==="firstWave")&&!Number.isInteger(number)) throw new RangeError(field+" must be a whole number."); if(number<min||number>max) throw new RangeError(field+" must be between "+min+" and "+max+"."); return field==="spawnWeight"||field==="firstWave"?number:Math.round(number*100)/100; }
export function createStudioMonsterProfile(input={}) {
  const p=input&&typeof input==="object"?input:{};
  const requestedArchetype=String(p.baseArchetype||"standard").trim().toLowerCase();
  const baseArchetype=({generic:"standard",normal:"standard",default:"standard",basic:"standard"})[requestedArchetype]||requestedArchetype;
  if(!STUDIO_MONSTER_ARCHETYPES.includes(baseArchetype)) throw new RangeError("Choose a supported monster combat archetype.");
  return Object.freeze({
    baseArchetype,
    hpMultiplier:bounded(p.hpMultiplier,"hpMultiplier",1),
    speedMultiplier:bounded(p.speedMultiplier,"speedMultiplier",1),
    damageMultiplier:bounded(p.damageMultiplier,"damageMultiplier",1),
    attackIntervalMultiplier:bounded(p.attackIntervalMultiplier,"attackIntervalMultiplier",1),
    widthScale:bounded(p.widthScale,"widthScale",1),
    heightScale:bounded(p.heightScale,"heightScale",1),
    spawnWeight:bounded(p.spawnWeight,"spawnWeight",0),
    firstWave:bounded(p.firstWave,"firstWave",1)
  });
}

export function normalizeStudioMonsterProjectile(asset) {
  if (!asset || typeof asset !== "object") return null;
  const combat=asset.combat&&typeof asset.combat==="object"?asset.combat:null;
  const fxAttachment=asset.fxProfile?.profile?.projectileAttachment||null;
  const managed=combat?.projectile&&typeof combat.projectile==="object"?combat.projectile:null;
  const unified=asset.projectile&&typeof asset.projectile==="object"?asset.projectile:null;
  if (combat?.mode !== "projectile" && !fxAttachment?.assetId) return null;
  const assetId=unified?.assetId||managed?.id||fxAttachment?.assetId||null;
  const path=unified?.path||managed?.path||fxAttachment?.path||null;
  if (!assetId || !path) return null;
  return Object.freeze({
    assetId,
    path,
    managed:Boolean(managed?.managed),
    speed:Math.max(0,Math.min(1200,Number.isFinite(Number(combat?.projectileSpeed))?Number(combat.projectileSpeed):Number.isFinite(Number(unified?.speed))?Number(unified.speed):460)),
    sizePercent:Math.max(25,Math.min(200,Number(combat?.projectileSizePercent)||Number(unified?.sizePercent)||100)),
    projectileBaked:Boolean(combat?.projectileBaked),
    trajectoryType:String(combat?.projectileTrajectoryType||unified?.trajectoryType||"straight"),
    curveX:Number(combat?.projectileCurveX)||0,
    curveY:Number(combat?.projectileCurveY)||0,
    height:Number(combat?.projectileHeight)||0,
    pathPoints:Array.isArray(combat?.projectilePathPoints)?combat.projectilePathPoints:null,
    launchOffsetX:Number(combat?.projectileLaunchOffsetX)||Number(unified?.launchOffsetX)||0,
    launchOffsetY:Number(combat?.projectileLaunchOffsetY)||Number(unified?.launchOffsetY)||0,
    targetOffsetX:Number(combat?.projectileTargetOffsetX)||Number(unified?.targetOffsetX)||0,
    targetOffsetY:Number(combat?.projectileTargetOffsetY)||Number(unified?.targetOffsetY)||0,
    collisionRadius:Math.max(4,Math.min(100,Number(combat?.projectileCollisionRadius)||Number(unified?.collisionRadius)||22)),
    rotationMode:String(combat?.projectileRotationMode||"auto"),
    rotation:Number(combat?.projectileRotation)||0,
    rotationOffset:Number(combat?.projectileRotationOffset)||0,
    rotationSmoothing:Number(combat?.projectileRotationSmoothing)||35,
    rotationKeyframes:Array.isArray(combat?.projectileRotationKeyframes)?combat.projectileRotationKeyframes:null,
    anchor:fxAttachment?.anchor||null,
    impactAnchor:asset.projectileImpactAnchor||null,
    effects:Array.isArray(fxAttachment?.effects)?fxAttachment.effects.slice(0,4):Array.isArray(fxAttachment?.projectileProfile?.effects)?fxAttachment.projectileProfile.effects.slice(0,4):[],
    projectileProfile:fxAttachment?.projectileProfile||null
  });
}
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
    projectileSpeed:Number.isFinite(Number(combatConfig?.projectileSpeed))?Math.max(0,Math.min(1200,Math.round(Number(combatConfig.projectileSpeed)))):460,
    projectileSizePercent:Number.isFinite(Number(combatConfig?.projectileSizePercent))?Math.max(25,Math.min(200,Math.round(Number(combatConfig.projectileSizePercent)))):100,
    projectileCollisionRadius:Number.isFinite(Number(combatConfig?.projectileCollisionRadius))?Math.max(4,Math.min(100,Math.round(Number(combatConfig.projectileCollisionRadius)))):22,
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

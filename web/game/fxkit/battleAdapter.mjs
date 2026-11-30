import { ATTACK } from "./anim.mjs";
const clamp=(value,min,max)=>Math.max(min,Math.min(max,Number(value)||0));
const color=(value,fallback=0xffffff)=>{const parsed=Number.parseInt(String(value||"" ).replace("#",""),16);return Number.isFinite(parsed)?parsed:fallback;};
const range=(value,fallback)=>Array.isArray(value)&&value.length===2?value:fallback;
const shapeFor=(type)=>type==="spark"?"spark":type==="splash"?"drop":type==="flash"?"dot":"puff";

/** Adapt original FX Studio particle settings to the game's pooled EffectDirector. */
export function createFxKitEffectDefinition(profile,channel,{height=80,id="fxkit"}={}){
 if(!profile||typeof profile!=="object")return null;
 let source=null,mode="burst",shape="puff",count=0,hex=0xffffff,size=[.25,.55],life=360,speed=[30,90],spread=[0,360],gravity=0;
 if(channel==="fire"){source=profile.muzzleFx;if(!source?.enabled)return null;shape=shapeFor(source.type);count=clamp(source.count,1,24);hex=color(source.color,0xffe9a8);size=range(source.size,[.03,.06]).map(v=>clamp(v*height/32,.05,1.8));life=Math.round((range(source.life,[200,420])[0]+range(source.life,[200,420])[1])/2);const velocity=clamp(source.speed,.05,2)*height;speed=[velocity*.35,velocity*1.1];}
 else if(channel==="impact"){source=profile.projectile?.impact;if(!source?.enabled)return null;shape=shapeFor(source.type);count=clamp(source.count,1,28);hex=color(source.color,0xcdb88f);size=range(source.size,[.03,.07]).map(v=>clamp(v*height/32,.05,1.8));life=Math.round((range(source.life,[250,500])[0]+range(source.life,[250,500])[1])/2);const velocity=clamp(source.speed,.05,2)*height;speed=[velocity*.35,velocity*1.15];}
 else if(channel==="trail"){source=profile.projectile?.trail;if(!source?.enabled)return null;mode="rise";shape="spark";count=clamp(Math.round(source.rate/12),1,8);hex=color(source.color,0xffffff);size=range(source.size,[.015,.035]).map(v=>clamp(v*height/32,.04,.8));life=Math.round((range(source.life,[200,420])[0]+range(source.life,[200,420])[1])/2);speed=[8,24];}
 else if(channel==="hit"){source=profile.hit;if(!source)return null;shape="spark";count=5;hex=color(source.flashColor,0xff7070);size=[.18,.42];life=clamp(source.flash,80,500);speed=[24,80];}
 else if(channel==="death"){source=profile.hit;if(!source||!source.deathPuff)return null;shape="puff";count=clamp(source.deathPuff,1,24);hex=color(source.deathColor,0xd8d8d8);size=[.25,.65];life=650;speed=[16,52];}
 else if(channel==="dust"){source=profile.dust;if(!source?.enabled)return null;shape="puff";count=clamp(source.stepBurst,1,10);hex=color(source.color,0xcdb88f);size=range(source.size,[.05,.1]).map(v=>clamp(v*height/32,.05,1));life=Math.round((range(source.life,[300,650])[0]+range(source.life,[300,650])[1])/2);speed=[8,30];gravity=12;}
 else if(channel==="smoke"){source=profile.smoke;if(!source?.enabled)return null;mode="rise";shape="puff";count=clamp(Math.round(source.rate/8),1,6);hex=color(source.color,0xe6e6e6);size=range(source.size,[.04,.08]).map(v=>clamp(v*height/32,.05,1.2));life=Math.round((range(source.life,[700,1300])[0]+range(source.life,[700,1300])[1])/2);speed=[Math.max(4,source.rise*height*.2),Math.max(8,source.rise*height*.8)];}
 else return null;
 const layer=mode==="rise"
  ?{type:"rise",shape,count,colors:[hex],speed,size,life,spreadX:Math.max(2,height*(channel==="smoke"?(source.jitter||.04):.04)),additive:false}
  :{type:"burst",shape,count,colors:[hex],speed,gravity,life,size,spread,additive:channel==="trail"};
 return {id:id+"-"+channel,trigger:channel,layers:[layer]};
}

export function playFxKitProfileEffect(effectDirector,profile,channel,context={}){
 const effect=createFxKitEffectDefinition(profile,channel,{height:context.height||80,id:context.assetId||"fxkit"});
 if(!effect||!effectDirector?.play)return false;
 return Boolean(effectDirector.play(effect,context));
}

const PRESET_ARC = Object.freeze({ lob: 0.35, shoot: 0, thrust: 0.04, whip: 0.08, swing: 0.1, smash: 0.14, ram: 0 });
/** Resolve original attack timing and power into bounded native battle tuning. */
export function resolveFxKitAttackRuntime(profile) {
 const attack = profile?.attack || {};
 const preset = Object.hasOwn(ATTACK, attack.preset) ? attack.preset : null;
 if (!preset) return { preset: null, durationMs: null, power: 1, arc: null, fireAt: null, keys: null, dash: false };
 const definition = ATTACK[preset];
 const durationScale = clamp(attack.durScale ?? 1, 0.5, 2);
 return {
  preset,
  durationMs: clamp(definition.dur * durationScale, 250, 2200),
  power: clamp(attack.power ?? 1, 0, 2.5),
  arc: PRESET_ARC[preset],
  fireAt: clamp(definition.fireAt, 0, 1),
  keys: definition.keys,
  dash: Boolean(definition.dash)
 };
}

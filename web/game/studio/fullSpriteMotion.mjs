/**
 * Shared procedural animation for whole-image characters.
 *
 * One controller is reused by every plant, monster, and machine. It animates
 * the complete sprite (never cuts artwork into parts) and is deterministic,
 * allocation-light, and independent from Phaser.
 */
const clamp=(value,min,max)=>Math.max(min,Math.min(max,Number.isFinite(Number(value))?Number(value):min));
const TAU=Math.PI*2;
const PRESETS=Object.freeze({
  plant:Object.freeze({idle:{breath:.018,sway:2.2,bob:.006,speed:1.15},walk:{breath:.012,sway:4,bob:.035,lean:2.5,speed:7},run:{breath:.015,sway:6,bob:.065,lean:5,speed:10},attack:{duration:460,windup:.12,strike:.22,recover:.66,squashX:.16,squashY:.18,lean:9},hurt:{duration:260,recoil:5,squashX:.12,squashY:.16,tilt:8},death:{duration:760,fall:78,squash:.22},spawn:{duration:420,pop:.24}}),
  monster:Object.freeze({land:{duration:0,squashX:0,squashY:0,drop:0,intensity:0},burn:{duration:0,sway:0,bob:0,speed:0,intensity:0},freeze:{duration:0,intensity:0,sway:0},poison:{duration:0,sway:0,bob:0,speed:0,intensity:0},"electric-shock":{duration:0,sway:0,bob:0,speed:0,intensity:0},"stun-stars":{duration:0,sway:0,bob:0,speed:0,intensity:0},explosion:{duration:0,pop:0,drop:0,fall:0,intensity:0},idle:{breath:0,sway:0,bob:0,speed:0},walk:{breath:0,sway:0,bob:0,lean:0,speed:0},run:{breath:0,sway:0,bob:0,lean:0,speed:0},attack:{duration:0,windup:0,strike:0,recover:0,squashX:0,squashY:0,lean:0,recoil:0},hurt:{duration:0,recoil:0,squashX:0,squashY:0,tilt:0},death:{duration:0,fall:0,drop:0,squash:0},spawn:{duration:0,pop:0},jump:{duration:0,height:0,squashX:0,squashY:0,speed:0}}),
  machine:Object.freeze({idle:{breath:.006,sway:.5,bob:.002,speed:.6},walk:{breath:.004,sway:1.2,bob:.018,lean:1.5,speed:5},run:{breath:.006,sway:1.8,bob:.03,lean:2.5,speed:7},attack:{duration:600,windup:.2,strike:.18,recover:.62,squashX:.08,squashY:.07,lean:5},hurt:{duration:240,recoil:3,squashX:.06,squashY:.08,tilt:3},death:{duration:900,fall:42,squash:.12},spawn:{duration:500,pop:.16}}),
  generic:Object.freeze({idle:{breath:.018,sway:2,bob:.006,speed:1},walk:{breath:.012,sway:4,bob:.03,lean:3,speed:6},run:{breath:.015,sway:6,bob:.055,lean:5,speed:9},attack:{duration:480,windup:.14,strike:.2,recover:.66,squashX:.16,squashY:.16,lean:9},hurt:{duration:280,recoil:6,squashX:.13,squashY:.16,tilt:8},death:{duration:820,fall:75,squash:.22},spawn:{duration:440,pop:.22}})
});
const DEFAULT_PROFILE=Object.freeze({enabled:true,intensity:1,speed:1,idle:true,locomotion:true,attack:true,hurt:true,death:true,spawn:true,jump:true});
const EASE=(t)=>t*t*(3-2*t);
function readProfile(input={},archetype="generic") {
  const p=input&&typeof input==="object"?input:{};
  return Object.freeze({...DEFAULT_PROFILE,...p,
    enabled:p.enabled!==false,
    intensity:clamp(p.intensity??1,0,2.5),
    speed:clamp(p.speed??1,archetype==="monster"?0:.25,3)
  });
}
function mix(a,b,t){return a+(b-a)*t;}
function pulse(t){return Math.sin(Math.PI*clamp(t,0,1));}
function statePreset(preset,state,custom) {
  const base=preset[state]||preset.idle;
  return custom&&typeof custom==="object"?{...base,...custom}:base;
}
export function getFullSpriteMotionDefaults(archetype="generic") {
  return PRESETS[PRESETS[archetype]?archetype:"generic"];
}
export function createFullSpriteMotionController(options={}) {
  const archetype=PRESETS[options.archetype]?options.archetype:"generic";
  const isMonster=archetype==="monster";
  const preset=PRESETS[archetype];
  const profile=readProfile(options.profile,archetype);
  let state="idle",elapsed=0,phase=0,disposed=false;
  let lastDelta=0;
  const overrides=options.overrides&&typeof options.overrides==="object"?options.overrides:{};
  function setState(next,{restart=true}={}) {
    if(disposed||typeof next!=="string"||next.length>48||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(next))return false;
    if(next===state&&!restart)return false;
    state=next;elapsed=0;return true;
  }
  function update(deltaMs=0,context={}) {
    if(disposed)return null;
    const dt=clamp(deltaMs,0,100);
    lastDelta=dt;phase+=dt/1000*profile.speed;
    const custom=context.motionOverride||overrides[state];
    const motionEnabled=context.enabled!==false;
    const p=statePreset(preset,state,custom);
    const intensity=clamp(p.intensity??profile.intensity,0,2.5);
    const t=p.duration?clamp(elapsed/p.duration,0,1):0;
    if(!profile.enabled||!motionEnabled){elapsed+=dt;return Object.freeze({state,elapsedMs:elapsed,progress:t,x:0,y:0,rotation:0,sx:1,sy:1,alpha:1,complete:Boolean(p.duration&&elapsed>=p.duration),deltaMs:lastDelta});}
    let x=0,y=0,rotation=0,sx=1,sy=1,alpha=1;
    const moving=state==="walk"||state==="run";
    if((state==="idle"&&profile.idle)||!preset[state]){
      const wave=Math.sin(phase*(Number(p.speed??(isMonster?0:1)))*Math.max(0,intensity)*TAU);
      const breath=(Number(p.breath)||0)*intensity;
      y-=Math.abs(wave)*((Number(p.bob)||0)*100)*intensity;
      sx+=breath*wave;sy-=breath*wave;
      rotation+=Math.sin(phase*(Number(p.speed??(isMonster?0:1)))*TAU*.5)*(Number(p.sway)||0)*intensity;
    } else if(moving&&profile.locomotion){
      const rate=(Number(p.speed??(isMonster?0:6)))*profile.speed*Math.max(0,intensity);
      const wave=Math.sin(phase*rate);
      const amp=intensity*(state==="run"?1.25:1);
      y-=Math.abs(wave)*(Number(p.bob)||0)*100*amp;
      x+=Math.cos(phase*rate)*(isMonster?Number(p.bob??0):1.2)*amp;
      rotation+=(Math.sin(phase*rate)* (Number(p.sway)||0) - (Number(p.lean)||0))*amp;
      sx+=Math.abs(wave)*(isMonster?Number(p.breath??0):.018)*amp;sy-=Math.abs(wave)*(isMonster?Number(p.breath??0):.025)*amp;
    } else if(state==="attack"&&profile.attack){
      const windup=Number(p.windup??0),strikeDuration=Number(p.strike??0),recoverDuration=Number(p.recover??0);
      const wind=windup>0?clamp(t/windup,0,1):1,strike=strikeDuration>0?clamp((t-windup)/strikeDuration,0,1):(t>=windup?1:0),recover=recoverDuration>0?clamp((t-windup-strikeDuration)/recoverDuration,0,1):(t>=windup+strikeDuration?1:0);
      const hit=pulse(strike);
      const windEase=EASE(wind),recoverEase=EASE(recover);
      const lean=Number(p.lean??(isMonster?0:9));
      rotation+=mix(-lean,lean,windEase)*(t<windup?1:0)+(1-recoverEase)*lean*.45;
      x+=mix(isMonster?0:-3,Number(p.recoil??(isMonster?0:7)),hit)*intensity;
      sx+=((Number(p.squashX??(isMonster?0:.16)))*hit-(Number(p.squashX??(isMonster?0:.16)))*.35*windEase)*intensity;
      sy-=((Number(p.squashY??(isMonster?0:.16)))*hit-(Number(p.squashY??(isMonster?0:.16)))*.25*windEase)*intensity;
    } else if(state==="hurt"&&profile.hurt){
      const decay=1-EASE(t);
      x+=(Number(p.recoil??(isMonster?0:6)))*decay*intensity;
      rotation+=(Number(p.tilt??(isMonster?0:8)))*decay*intensity;
      sx+=(Number(p.squashX??(isMonster?0:.13)))*pulse(t)*intensity;
      sy-=(Number(p.squashY??(isMonster?0:.16)))*pulse(t)*intensity;
    } else if(state==="death"&&profile.death){
      const fall=EASE(t);
      rotation+=(Number(p.fall??(isMonster?0:75)))*fall;
      y+=(Number(p.drop??(isMonster?0:8)))*fall;
      sy-= (Number(p.squash??(isMonster?0:.22)))*pulse(t);
      alpha=1-(isMonster?0:.12)*fall;
    } else if(state==="spawn"&&profile.spawn){
      const pop=EASE(t);
      const amount=(Number(p.pop??(isMonster?0:.22)))*intensity;
      sx=sy=Math.max(.05,mix(1-amount,1+amount*.18,pop));
      y-=isMonster?pulse(t)*(Number(p.pop??0))*10:pulse(t)*4;
    } else if(state==="land") {
      const impact=pulse(t);
      sx+=Number(p.squashX??0)*impact*intensity;
      sy-=Number(p.squashY??0)*impact*intensity;
      y+=impact*(Number(p.drop??0));
    } else if(state==="burn") {
      const wave=Math.sin(phase*(Number(p.speed??0))*TAU);
      rotation+=wave*(Number(p.sway??0))*.12*intensity;
      y-=Math.abs(wave)*(Number(p.bob??0))*35*intensity;
      
    } else if(state==="freeze") {
      const tremor=Math.sin(phase*TAU*2);
      rotation+=tremor*(Number(p.sway??0))*.08*intensity;
    } else if(state==="poison") {
      const wave=Math.sin(phase*(Number(p.speed??0))*TAU);
      rotation+=wave*(Number(p.sway??0))*.18*intensity;
      x+=wave*(Number(p.sway??0))*.15*intensity;
      
    } else if(state==="electric-shock") {
      const wave=Math.sin(phase*(Number(p.speed??0))*TAU);
      x+=wave*(Number(p.sway??0))*.22*intensity;
      rotation+=wave*(Number(p.sway??0))*.35*intensity;
      
    } else if(state==="stun-stars") {
      const wave=Math.sin(phase*(Number(p.speed??0))*TAU);
      rotation+=wave*(Number(p.sway??0))*.2*intensity;
      y-=Math.abs(wave)*(Number(p.bob??0))*30*intensity;
    } else if(state==="explosion") {
      const pop=EASE(t);
      const amount=(Number(p.pop??0))*intensity;
      sx=sy=Math.max(.05,mix(1+amount,1-amount*.35,pop));
      rotation+=(Number(p.fall??0))*pulse(t)*intensity;
      y+=(Number(p.drop??0))*pop;
      alpha=1-.35*pop;
    } else if(state==="jump"&&profile.jump){
      const arc=Math.sin(Math.PI*t);
      const jumpHeight=Number.isFinite(Number(p.height))?Number(p.height):(isMonster?0:28);
      const jumpSquashY=Number.isFinite(Number(p.squashY))?Number(p.squashY):(isMonster?0:.05);
      const jumpSquashX=Number.isFinite(Number(p.squashX))?Number(p.squashX):(isMonster?0:.025);
      y-=arc*jumpHeight*intensity;
      sy+=arc*jumpSquashY*intensity;sx-=arc*jumpSquashX*intensity;
    }
    elapsed+=dt*profile.speed;
    const duration=Number(p.duration)||0;
    const complete=duration>0&&elapsed>=duration;
    const result=Object.freeze({state,elapsedMs:elapsed,progress:t,x,y,rotation,sx,sy,alpha,complete,deltaMs:lastDelta});
    return result;
  }
  function reset(){state="idle";elapsed=0;phase=0;}
  function destroy(){disposed=true;}
  return Object.freeze({setState,update,reset,destroy,get state(){return state;},get elapsedMs(){return elapsed;},get profile(){return profile;}});
}
export const FULL_SPRITE_MOTION_ARCHETYPES=Object.freeze(Object.keys(PRESETS));

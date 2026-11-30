// Original FX Studio particle simulation and profile defaults. Phaser-independent.
import { lerp } from "./anim.mjs";
export const mulberry32=(seed)=>()=>{seed|=0;seed=(seed+0x6d2b79f5)|0;let t=Math.imul(seed^(seed>>>15),1|seed);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};
export const hex=(s)=>parseInt(String(s).replace("#",""),16)||0;
export const toHex=(n)=>"#"+(n>>>0).toString(16).padStart(6,"0").slice(-6);
const rr=(rng,[a,b])=>a+(b-a)*rng();
export function jitterColor(c,v,rng){if(!v)return c;const t=(rng()*2-1)*v,tg=t>0?255:0,a=Math.abs(t),f=(x)=>Math.round(x+(tg-x)*a);return(f((c>>16)&255)<<16)|(f((c>>8)&255)<<8)|f(c&255);}
export const clone=(o)=>JSON.parse(JSON.stringify(o));
export function merge(base,over){if(over===undefined||over===null)return base;if(Array.isArray(base)||typeof base!=="object"||base===null)return clone(over);const out={...base};for(const k of Object.keys(over))out[k]=k in base?merge(base[k],over[k]):clone(over[k]);return out;}
export const BASE={
 move:{speed:9,bob:.018,tilt:3.5,squash:.03,stretch:0,lean:2,shake:0,idleAmp:.25,refSpeed:60,startSquash:.10,stopSquash:.06,fireSquash:.08,stepShake:0},
 dust:{enabled:true,rate:16,stepBurst:2,size:[.05,.10],grow:1.9,life:[300,650],color:"#cdb88f",colorVar:.1,alpha:[.55,0],spread:.28,drift:.30,rise:.10,ax:null,ay:1,front:true,reverse:false},
 smoke:{enabled:false,rate:7,idleFactor:.35,color:"#e6e6e6",colorVar:.15,alpha:[.55,0],size:[.04,.08],grow:3,life:[700,1300],rise:.25,drift:.25,wobble:.05,jitter:.04,behind:true,reverse:false,emitters:[{x:.12,y:.82}]},
 attack:{preset:null,role:null,power:1,durScale:1,shake:null},
 muzzleFx:{enabled:true,type:"puff",count:6,color:"#ffe9a8",size:[.03,.06],life:[200,420],speed:.6,smoke:false},
 projectile:{source:"sheet",frame:null,custom:null,scale:1,spin:null,arc:null,speed:.55,trail:{enabled:false,rate:30,color:"#ffffff",size:[.015,.035],life:[200,420],alpha:[.6,0]},impact:{enabled:true,type:"puff",count:8,color:"#cdb88f",size:[.03,.07],life:[250,500],speed:.5}},
 hit:{flashColor:"#ff7070",flash:120,shake:.01,knockback:1,deathPuff:10,deathColor:"#d8d8d8"},muzzle:null
};
export function defaultsFor(cfg){const P=clone(BASE),k=cfg.move||"foot";if(k==="cart"){Object.assign(P.move,{speed:14,bob:.008,tilt:1.2,squash:.012,lean:1.5,startSquash:.07});Object.assign(P.dust,{rate:22,spread:.35});P.smoke.enabled=true;P.smoke.color="#d0d0d0";}else if(k==="heavy"){Object.assign(P.move,{speed:4.5,bob:.012,tilt:2.5,squash:.025,startSquash:.06,stepShake:.002});Object.assign(P.dust,{rate:12,stepBurst:3,size:[.07,.14],life:[400,800],spread:.4});}return P;}
export class ParticleSim{
 constructor(rng){this.rng=rng||Math.random;this.list=[];}
 add(p){const q=Object.assign({age:0,ax:0,ay:0,drag:0,rot:0,vr:0,wob:0,wf:1,ph:0,tex:"puff",depth:0,size:p.s0,alpha:p.a0},p);this.list.push(q);return q;}
 update(dt,env={}){const s=Math.min(dt,100)/1000,cam=env.camVx||0;for(let i=this.list.length-1;i>=0;i--){const p=this.list[i];p.age+=s*1000;if(p.age>=p.life){this.list.splice(i,1);continue;}const k=p.age/p.life;p.vx+=p.ax*s;p.vy+=p.ay*s;if(p.drag){const f=Math.max(0,1-p.drag*s);p.vx*=f;p.vy*=f;}p.x+=(p.vx-cam)*s+(p.wob?Math.sin(p.age*.004*p.wf+p.ph)*p.wob*s:0);p.y+=p.vy*s;p.rot+=p.vr*s;p.size=lerp(p.s0,p.s1,k);p.alpha=lerp(p.a0,p.a1,k);}}
}
export class Rate{constructor(){this.acc=0;}take(rate,dtMs){this.acc+=(rate*dtMs)/1000;const n=Math.floor(this.acc);this.acc-=n;return n;}}
export function spawnDust(sim,D,c){const r=c.rng,s0=rr(r,D.size)*c.H;return sim.add({x:c.x+(r()*2-1)*D.spread*c.W*.5,y:c.y+(r()-.5)*.03*c.H,vx:-c.dir*(D.reverse?-1:1)*rr(r,[D.drift*.5,D.drift*1.2])*c.H,vy:-rr(r,[D.rise*.4,D.rise*1.2])*c.H,s0,s1:s0*D.grow,a0:D.alpha[0],a1:D.alpha[1],c:jitterColor(hex(D.color),D.colorVar,r),life:rr(r,D.life),depth:D.front?.5:-.5,rot:r()*6.28,vr:(r()-.5)*2});}
export function spawnSmoke(sim,S,c){const r=c.rng,s0=rr(r,S.size)*c.H;return sim.add({x:c.x+(r()*2-1)*S.jitter*c.W,y:c.y+(r()*2-1)*S.jitter*c.H*.5,vx:-c.dir*(S.reverse?-1:1)*rr(r,[S.drift*.5,S.drift*1.3])*c.H,vy:-rr(r,[S.rise*.5,S.rise*1.3])*c.H,s0,s1:s0*S.grow,a0:S.alpha[0],a1:S.alpha[1],c:jitterColor(hex(S.color),S.colorVar,r),life:rr(r,S.life),wob:S.wobble*c.H,wf:.6+r(),ph:r()*6.28,depth:S.behind?-.5:.5,rot:r()*6.28,vr:(r()-.5)});}
export function spawnBurst(sim,def,o,c){const r=c.rng,out=[];for(let i=0;i<def.count;i++){const s0=rr(r,def.size)*c.H,sp=def.speed*c.H,life=rr(r,def.life),base={x:o.x,y:o.y,c:hex(def.color),life,depth:.8,rot:r()*6.28};if(def.type==="flash")out.push(sim.add({...base,s0:s0*2.4,s1:s0*.4,a0:.95,a1:0,life:Math.min(life,120),vx:0,vy:0,tex:"puff"}));else if(def.type==="spark"){const a=(r()*2-1)*.9,v=sp*rr(r,[.8,2]);out.push(sim.add({...base,s0,s1:s0*.3,a0:1,a1:0,vx:Math.cos(a)*v*c.dir,vy:Math.sin(a)*v-sp*.4,ay:sp*3,tex:"spark",vr:(r()-.5)*8}));}else if(def.type==="splash"){const a=-Math.PI/2+(r()*2-1)*.9,v=sp*rr(r,[.6,1.5]);out.push(sim.add({...base,s0,s1:s0*.6,a0:.9,a1:0,vx:Math.cos(a)*v,vy:Math.sin(a)*v,ay:sp*3.2}));}else{const a=r()*6.28,v=sp*rr(r,[.3,1]);out.push(sim.add({...base,s0,s1:s0*2.2,a0:.7,a1:0,vx:Math.cos(a)*v,vy:Math.sin(a)*v,drag:2.5}));}}return out;}
export function spawnTrail(sim,T,p,c){const r=c.rng,s0=rr(r,T.size)*c.H;return sim.add({x:p.x+(r()-.5)*.02*c.H,y:p.y+(r()-.5)*.02*c.H,vx:0,vy:0,s0,s1:s0*.3,a0:T.alpha[0],a1:T.alpha[1],c:hex(T.color),life:rr(r,T.life),depth:.7});}

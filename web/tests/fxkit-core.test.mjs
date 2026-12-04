import test from "node:test";
import assert from "node:assert/strict";
import {ATTACK,Spring,sampleKeys,moveOffsets,projectileAt,NEUTRAL,defaultsFor,BASE,merge,ParticleSim,Rate,spawnDust,spawnSmoke,spawnBurst,spawnTrail,mulberry32,hex,jitterColor} from "../game/fxkit/index.mjs";

const near=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<e, a+" vs "+b);
test("original attack timelines start and finish at neutral pose",()=>{
 for(const profile of Object.values(ATTACK))for(const power of [.3,1,2.5]){
  const a=sampleKeys(profile.keys,0),b=sampleKeys(profile.keys,1);
  for(const key of ["x","y","r"]){near(a[key],0);near(b[key],0);}
  near(a.sx,1);near(b.sx,1);
 }
});
test("walking loop is periodic and amplitude-scaled",()=>{
 const move=defaultsFor({move:"foot"}).move;
 near(moveOffsets(move,0).y,moveOffsets(move,Math.PI*2*40).y);
 assert.ok(Math.abs(moveOffsets(move,1.3,.25).r)<Math.abs(moveOffsets(move,1.3,1).r));
});
test("spring settles after a kick",()=>{
 const spring=new Spring();spring.kick(.1);let peak=0;
 for(let i=0;i<300;i++){spring.step(16);peak=Math.max(peak,Math.abs(spring.x));}
 assert.ok(peak>.02&&peak<.2);near(spring.x,0,1e-3);near(spring.v,0,1e-2);
});
test("projectile arc reaches its apex",()=>near(projectileAt({sx:100,sy:300,tx:600,ty:300,arc:120},.5).y,180));
test("unit archetype defaults and nested profile merge remain intact",()=>{
 assert.equal(defaultsFor({move:"cart"}).smoke.enabled,true);
 assert.equal(defaultsFor({move:"foot"}).smoke.enabled,false);
 assert.ok(defaultsFor({move:"heavy"}).dust.size[1]>BASE.dust.size[1]);
 const merged=merge(defaultsFor({move:"foot"}),{dust:{rate:40,size:[.1,.2]}});
 assert.equal(merged.dust.rate,40);assert.equal(merged.dust.life[0],300);
});
test("particle simulation supports dust, smoke, burst and projectile trails",()=>{
 const context=(seed)=>({x:100,y:200,dir:1,H:100,W:80,rng:mulberry32(seed)});
 const sim=new ParticleSim();
 for(let i=0;i<12;i++)spawnDust(sim,defaultsFor({move:"foot"}).dust,context(i+1));
 const smoke={...defaultsFor({move:"cart"}).smoke,jitter:.25};
 for(let i=0;i<12;i++)spawnSmoke(sim,smoke,context(i+11));
 for(const type of ["puff","spark","splash","flash"])assert.equal(spawnBurst(sim,{type,count:5,color:"#ff0000",size:[.03,.06],life:[200,400],speed:.6},{x:0,y:0},context(2)).length,5);
 assert.equal(spawnTrail(sim,defaultsFor({move:"foot"}).projectile.trail,{x:10,y:20},context(3)).life>0,true);
 assert.ok(sim.list.length>=24);
});
test("rate accumulator and color helpers are deterministic",()=>{
 const rate=new Rate();let count=0;for(let i=0;i<100;i++)count+=rate.take(20,16.67);
 assert.ok(Math.abs(count-33)<=1);assert.equal(hex("#ff8800"),0xff8800);
 assert.equal(jitterColor(0x808080,0,mulberry32(1)),0x808080);
});

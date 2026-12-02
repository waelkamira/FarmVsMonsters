import test from "node:test";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {createFxKitEffectDefinition,resolveFxKitAttackRuntime,applyFxKitTimelineToAnimationProfile} from "../game/fxkit/battleAdapter.mjs";
import {createStudioCatalogRecord} from "../game/studio/catalogRecords.mjs";
import {snapshotStudioAsset,restoreStudioAssetRevision,cloneStudioAsset} from "../game/studio/assetVersions.mjs";

const profile={muzzleFx:{enabled:true,type:"spark",count:7,color:"#ffcc44",size:[.03,.06],life:[200,400],speed:.6,smoke:true},projectile:{impact:{enabled:true,type:"puff",count:9,color:"#aabbcc",size:[.03,.07],life:[200,500],speed:.5},trail:{enabled:true,rate:30,color:"#ffffff",size:[.015,.035],life:[200,420],alpha:[.6,0]}},hit:{flashColor:"#ff7070",flash:120,deathPuff:8,deathColor:"#dddddd"},smoke:{enabled:true,rate:8,color:"#bbbbbb",size:[.04,.08],life:[700,1300],rise:.25,jitter:.04,emitters:[{x:.2,y:.8}]},dust:{enabled:true,stepBurst:2,color:"#cdb88f",size:[.05,.1],life:[300,650]}};

test("FX profile maps to native battle burst and trail layers",()=>{
 const fire=createFxKitEffectDefinition(profile,"fire",{height:90,id:"plant-a"});
 const hit=createFxKitEffectDefinition(profile,"hit",{height:90,id:"plant-a"});
 const impact=createFxKitEffectDefinition(profile,"impact",{height:90,id:"plant-a"});
 const trail=createFxKitEffectDefinition(profile,"trail",{height:90,id:"plant-a"});
 const smoke=createFxKitEffectDefinition(profile,"smoke",{height:90,id:"plant-a"});
 const dust=createFxKitEffectDefinition(profile,"dust",{height:90,id:"plant-a"});
 assert.equal(fire.layers[0].type,"burst");
 assert.equal(fire.layers[0].shape,"spark");
 assert.equal(fire.layers[1].count,3);
 assert.equal(hit.layers[0].type,"tint");
 assert.equal(hit.layers[0].flicker,true);
 assert.equal(impact.layers[0].count,9);
 assert.equal(trail.layers[0].type,"rise");
 assert.equal(smoke.layers[0].type,"rise");
 assert.equal(smoke.layers[0].grow,3);
 assert.equal(smoke.layers[0].wobble,4.5);
 assert.equal(smoke.layers[0].depthOffset,-0.5);
 assert.equal(dust.layers[0].type,"rise");
 assert.equal(dust.layers[0].grow,1.9);
 assert.equal(dust.layers[0].alpha[0],.55);
 const reversedDust=createFxKitEffectDefinition({...profile,dust:{...profile.dust,drift:.4,reverse:true}},"dust",{height:90});
 const normalDust=createFxKitEffectDefinition({...profile,dust:{...profile.dust,drift:.4,reverse:false}},"dust",{height:90});
 const reversedSmoke=createFxKitEffectDefinition({...profile,smoke:{...profile.smoke,drift:.3,reverse:true}},"smoke",{height:90});
 const normalSmoke=createFxKitEffectDefinition({...profile,smoke:{...profile.smoke,drift:.3,reverse:false}},"smoke",{height:90});
 assert.ok(reversedDust.layers[0].driftX > 0);
 assert.ok(normalDust.layers[0].driftX < 0);
 assert.ok(reversedSmoke.layers[0].driftX > 0);
 assert.ok(normalSmoke.layers[0].driftX < 0);
 assert.equal(trail.layers[0].speed[0],0);
 assert.equal(createFxKitEffectDefinition({muzzleFx:{enabled:false}},"fire"),null);
});

test("FX profile is included in game catalog records",()=>{
 const record=createStudioCatalogRecord({id:"plant-a",type:"plant",path:"/assets/plant.png",fxProfile:{version:1,profile}});
 assert.deepEqual(record.fxProfile,{version:1,profile});
});

test("local testing catalogs serialize FX profiles even without projectile attachments",()=>{
 const route=readFileSync(new URL("../app/api/studio/assets/route.js",import.meta.url),"utf8");
 const localCatalog=route.slice(route.indexOf('if(localCatalog==="testing-monsters"'),route.indexOf('const gitStatus=await getLocalGitStatus()'));
 assert.equal((localCatalog.match(/fxProfile:serializeAssetFxProfile\\(registry\\.assets\\|\\|\\[\\],asset\\)/g)||[]).length,2);
 assert.ok(!localCatalog.includes("asset.fxProfile?.profile?.projectileAttachment?"));
});

test("FX profile survives asset snapshots, restoration and cloning",()=>{
 const asset={id:"plant-a",type:"plant",path:"/assets/plant.png",fxProfile:{version:1,profile},revision:2,versions:[]};
 const snapshot=snapshotStudioAsset(asset,2);
 assert.deepEqual(snapshot.fxProfile,asset.fxProfile);
 const restored=restoreStudioAssetRevision({...asset,versions:[snapshot]},2);
 assert.deepEqual(restored.fxProfile,asset.fxProfile);
 const cloned=cloneStudioAsset(asset,"plant-b","Plant B");
 assert.deepEqual(cloned.fxProfile,asset.fxProfile);
});

test("BattleScene consumes saved FX profiles on combat and projectile events",()=>{
 const battle=readFileSync(new URL("../game/scenes/BattleScene.js",import.meta.url),"utf8");
 assert.ok(battle.includes('import { playFxKitProfileEffect, resolveFxKitAttackRuntime, applyFxKitTimelineToAnimationProfile } from "../fxkit/battleAdapter.mjs"'));
 assert.ok(battle.includes('this.playFxKitProfileEffect(fxAsset, "fire"'));
 assert.ok(battle.includes('this.playFxKitProfileEffect(fxAsset, "hit"'));
 assert.ok(battle.includes('this.playFxKitProfileEffect(fxAsset, "death"'));
 assert.ok(battle.includes('this.playFxKitProfileEffect(fxAsset, "impact"'));
 assert.ok(battle.includes('this.playFxKitProfileEffect(fxAsset, "trail"'));
 assert.ok(battle.includes('scale: action.scale, alpha: action.alpha, rotation: action.rotation,'));
 assert.ok(battle.includes('intensity: action.intensity, speed: action.speed, durationMs: action.durationMs'));
 assert.ok(battle.includes('"studio-fx-projectile-" + variant + "-" + entry.id'));
 assert.ok(battle.includes("fxProjectile.speed"));
 assert.ok(battle.includes("fxProjectile.arc"));
 assert.ok(battle.includes("resolveFxKitAttackRuntime(plant.studioPlant.fxProfile?.profile)"));
 assert.ok(battle.includes("sprite.anims.timeScale"));
 assert.ok(battle.includes("applyFxKitTimelineToAnimationProfile(plant.animationProfile, plant.fxProfile?.profile?.timeline)"));
 assert.ok(battle.includes("entry.fxProfile?.profile?.timeline"));
 assert.ok(battle.includes("sampleKeys(attackTuning.keys, tween.getValue())"));
 assert.ok(battle.includes("sampleKeys(HIT_KEYS, tween.getValue())"));
 assert.ok(battle.includes("attackTuning.fireAt"));
 assert.ok(battle.includes("fireProjectile();"));
 assert.ok(battle.includes("scalePose(sampleKeys(attackTuning.keys"));
 assert.ok(battle.includes("applyFxKitPlantIdleMotion"));
 assert.ok(battle.includes("applyFxKitRootMotion(plant, studioPlant"));
 assert.ok(battle.includes("const speedFactor = Math.max(0, Math.min(1.6"));
 assert.ok(battle.includes("playFxKitAttackPose(plant.view"));
 assert.ok(battle.includes("playFxKitAttackPose(monster.view"));
 assert.ok(battle.includes("applyFxKitMonsterMotion"));
 assert.ok(battle.includes("moveOffsets(move, state.phase, amplitude)"));
 assert.ok(battle.includes("fxPowerScale"));
 assert.ok(battle.includes("fxAttack.arc * 220"));
 assert.ok(battle.includes("projectileSpin: Number(fxProjectile.spin) || 0"));
 assert.ok(battle.includes('fxProjectile.source !== "none"'));
 assert.ok(battle.includes("this.load.image(fxProjectileTextureKey, fxProjectile.custom)"));
 assert.ok(battle.includes('this.playFxKitProfileEffect(asset, "smoke"'));
 assert.ok(battle.includes('this.playFxKitProfileEffect(fxAsset, "dust"'));
 assert.ok(battle.includes("profile.muzzle.x"));
 assert.ok(battle.includes("dust.ax"));
 assert.ok(battle.includes("emitter.x ?? 0.5"));
 assert.ok(battle.includes('channel === "hit" && Number(profile.hit?.shake) > 0'));
 assert.ok(battle.includes("sampleKeys(HIT_KEYS, tween.getValue())"));
 assert.ok(battle.includes("isIdle && Math.random() > idleFactor"));
 assert.ok(battle.includes("const dustInterval = Number.isFinite(authoredDustRate)"));
 assert.ok(battle.includes("applyFxKitMonsterMotion"));
});

test("FX frame timeline overrides native per-frame animation durations",()=>{
 const profile={idle:{startFrame:0,endFrame:2,fps:10},attack:{startFrame:3,endFrame:4,fps:5}};
 const timeline={frameOrder:["plant-a__frame_0","plant-a__frame_1","plant-a__frame_2","plant-a__frame_3","plant-a__frame_4"],frameDurations:{"plant-a__frame_0":120,"plant-a__frame_1":80,"plant-a__frame_4":250}};
 const resolved=applyFxKitTimelineToAnimationProfile(profile,timeline);
 assert.deepEqual(resolved.idle.frameDurationsMs,[120,80,100]);
 assert.deepEqual(resolved.attack.frameDurationsMs,[200,250]);
 assert.equal(profile.idle.frameDurationsMs,undefined);
 assert.equal(applyFxKitTimelineToAnimationProfile(profile,{}),profile);
});

test("original FX attack presets resolve to bounded native timing, power and trajectory",()=>{
 const lob=resolveFxKitAttackRuntime({attack:{preset:"lob",power:1.5,durScale:1.2,shake:.012}});
 assert.equal(lob.preset,"lob");
 assert.equal(lob.durationMs,1080);
 assert.equal(lob.power,1.5);
 assert.equal(lob.arc,0.35);
 assert.equal(lob.fireAt,0.4);
 assert.equal(lob.keys.length,7);
 assert.equal(lob.keys[2].t,0.38);
 assert.equal(lob.dash,false);
 assert.equal(lob.shake,.012);
 const ram=resolveFxKitAttackRuntime({attack:{preset:"ram",power:9,durScale:0.1}});
 assert.equal(ram.durationMs,500);
 assert.equal(ram.power,2.5);
 assert.equal(ram.arc,0);
 assert.equal(ram.dash,true);
 assert.equal(ram.keys.length,5);
 assert.equal(resolveFxKitAttackRuntime({attack:{preset:"unknown"}}).preset,null);
});

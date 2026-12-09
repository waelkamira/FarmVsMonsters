import * as Phaser from "phaser";
import { resumeAudioContext } from "../audioContextLifecycle.mjs";
/* Original uploaded PVZ status-effects engine, adapted for the FarmVsMonsters runtime. */
/* ===== PVZ Effects — تأثيرات النباتات على الوحوش (Phaser 3.60+) =====
 الاستخدام:
   PVZ.init(scene);                                          // مرة واحدة في create()
   const fx = PVZ.attach(scene, monsterSprite, {head:[0,-60]}); // لكل وحش (head = موضع الرأس من مركز الصورة)
   PVZ.shoot(scene, {x,y}, fx, 'burn', {dps:20});            // النبات يطلق القذيفة ثم يظهر التأثير عند الإصابة
   fx.add('freeze', {dur:2000});                             // أو تطبيق مباشر بلا قذيفة
   fx.stats  -> {speed, atk, dps, stunned, charmed}          // اقرأها كل إطار في منطق لعبتك (سرعة الحركة/الهجوم...)
   fx.onDamage = n => monster.hp -= n;                       // ضرر مستمر (dps) يصلك كل ثانية تقريبا
   fx.onHit = (id,p) => {...}                                // عند بدء أي تأثير (p.dmg ضرر لحظي)
 التأثيرات التراكمية (مثل freeze) تحمل cum:true — كرر PVZ.shoot/fx.add عليها دون fx.clear() لتتراكم الضربات.
 كل تأثير: p = قيم الضبط (dur مدة بالمللي ثانية، speed/atk مضاعفات، dps، dmg، tint...)
          pr = قيم القذيفة (c لون، sz حجم، spd سرعة، type: straight|lob|beam|none، arc ارتفاع القوس)
          img = الصور المطلوبة (يمكنك تحميل صورتك بنفس المفتاح k قبل PVZ.init وسيستخدمها بدل الرسم البرمجي) */
export const PVZStatusEffects=(()=>{
const rnd=(a,b)=>a+Math.random()*(b-a),pick=a=>a[(Math.random()*a.length)|0];
const mk=(w,h,f)=>{const c=document.createElement('canvas');c.width=w;c.height=h;f(c.getContext('2d'));return c;};
const rad=(s,st)=>mk(s,s,x=>{const g=x.createRadialGradient(s/2,s/2,0,s/2,s/2,s/2);st.forEach(([o,c])=>g.addColorStop(o,c));x.fillStyle=g;x.fillRect(0,0,s,s);});
const blob=(a,b)=>mk(128,128,x=>{const g=x.createRadialGradient(54,50,6,64,64,60);g.addColorStop(0,a);g.addColorStop(1,b);x.fillStyle=g;x.beginPath();
  for(let i=0;i<=24;i++){const t=i/24*6.283,r=46+rnd(-8,14);x[i?'lineTo':'moveTo'](64+Math.cos(t)*r,64+Math.sin(t)*r);}x.closePath();x.fill();
  x.fillStyle='rgba(255,255,255,.55)';x.beginPath();x.ellipse(46,44,12,7,-.6,0,7);x.fill();});
const kill=o=>{try{typeof o==='function'?o():(o instanceof Phaser.Tweens.Tween||o instanceof Phaser.Time.TimerEvent)?o.remove():o.destroy();}catch(e){}};
const zone=(a,sp)=>({type:'random',source:{getRandomPoint(v){const q=pick(a);v.x=q[0]*sp.scaleX*(sp.flipX?-1:1);v.y=q[1]*sp.scaleY;return v;}}});
const bolt=(g,x,y,a,n,col)=>{const q=[[x,y]];for(let j=0;j<n;j++){x+=Math.cos(a)*12+rnd(-9,9);y+=Math.sin(a)*12+rnd(-9,9);q.push([x,y]);}
  [[6,.3,col],[2,1,0xffffff]].forEach(([w,al,c])=>{g.lineStyle(w,c,al).beginPath().moveTo(...q[0]);q.slice(1).forEach(z=>g.lineTo(...z));g.strokePath();});};
// مسار صاعقة متعرج (الأطراف ثابتة والوسط يهتز) ورسمها بثلاث طبقات: توهج + خط + قلب أبيض
const path=(x1,y1,x2,y2,j)=>{const L=Math.hypot(x2-x1,y2-y1)||1,n=Math.max(4,L/16|0),nx=-(y2-y1)/L,ny=(x2-x1)/L,P=[[x1,y1]];
  for(let i=1;i<n;i++){const v=i/n,o=rnd(-j,j)*Math.min(1,Math.min(v,1-v)*4);P.push([x1+(x2-x1)*v+nx*o,y1+(y2-y1)*v+ny*o]);}P.push([x2,y2]);return P;};
const zig=(g,P,col,k=1)=>[[10*k,.25,col],[4*k,.7,col],[1.8*k,1,0xffffff]].forEach(([w,al,c])=>{g.lineStyle(w,c,al).beginPath().moveTo(...P[0]);P.slice(1).forEach(z=>g.lineTo(...z));g.strokePath();});
// صوت الصعق: إن حمّلت ملفا باسم pvz_zap (this.load.audio) يُستخدم، وإلا يُولَّد الصوت برمجيا (طقطقة + طنين + فرقعة)
let AX;
function zap(s,vol=.5,dur=900){try{
  if(s.cache.audio.exists('pvz_zap')){s.sound.play('pvz_zap',{volume:vol});return;}
  const a=AX||(AX=new(window.AudioContext||window.webkitAudioContext)());if(!resumeAudioContext(a,()=>{if(AX===a)AX=null;}))return;
  const t=a.currentTime,d=Math.min(dur,1500)/1000,out=a.createGain();out.gain.value=vol;out.connect(a.destination);
  const nb=a.createBuffer(1,a.sampleRate*d|0,a.sampleRate),nd=nb.getChannelData(0);for(let i=0;i<nd.length;i++)nd[i]=Math.random()*2-1;
  const ns=a.createBufferSource(),bp=a.createBiquadFilter(),ng=a.createGain();ns.buffer=nb;bp.type='bandpass';bp.frequency.value=3000;bp.Q.value=.7;
  ng.gain.setValueAtTime(0,t);for(let x=0;x<d;x+=.025)ng.gain.setValueAtTime(Math.random()<.65?rnd(.3,1)*(1-x/d):0,t+x);
  ns.connect(bp);bp.connect(ng);ng.connect(out);ns.start(t);
  const o=a.createOscillator(),og=a.createGain(),lp=a.createBiquadFilter();o.type='sawtooth';o.frequency.setValueAtTime(120,t);o.frequency.exponentialRampToValueAtTime(50,t+d);
  lp.type='lowpass';lp.frequency.value=700;og.gain.setValueAtTime(.35,t);og.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(lp);lp.connect(og);og.connect(out);o.start(t);o.stop(t+d);
  const c=a.createOscillator(),cg=a.createGain();c.type='square';c.frequency.setValueAtTime(4000,t);c.frequency.exponentialRampToValueAtTime(150,t+.15);
  cg.gain.setValueAtTime(.4,t);cg.gain.exponentialRampToValueAtTime(.001,t+.15);c.connect(cg);cg.connect(out);c.start(t);c.stop(t+.16);
}catch(x){}}
const ST='flat 2D cartoon game asset, thick dark outline, glossy highlights, Plants-vs-Zombies style, isolated on transparent background';

// ---------- الخامات (تُرسم برمجيا؛ ضع صورة بنفس المفتاح لتستبدلها) ----------
function init(s){
  const T=(k,c)=>{if(!s.textures.exists(k))s.textures.addCanvas(k,c);};
  T('pvz_glow',rad(64,[[0,'rgba(255,255,255,1)'],[.4,'rgba(255,255,255,.6)'],[1,'rgba(255,255,255,0)']]));
  T('pvz_spark',rad(16,[[0,'#fff'],[.5,'rgba(255,255,255,.8)'],[1,'rgba(255,255,255,0)']]));
  T('pvz_bubble',rad(48,[[0,'rgba(255,255,255,.15)'],[.7,'rgba(255,255,255,.3)'],[.9,'rgba(255,255,255,.95)'],[1,'rgba(255,255,255,0)']]));
  T('pvz_star',mk(48,48,x=>{const g=x.createRadialGradient(24,24,0,24,24,24);g.addColorStop(0,'rgba(255,255,255,.8)');g.addColorStop(1,'rgba(255,255,255,0)');
    x.fillStyle=g;x.fillRect(0,0,48,48);x.fillStyle='#fff';x.beginPath();x.moveTo(24,0);x.lineTo(28,20);x.lineTo(48,24);x.lineTo(28,28);x.lineTo(24,48);x.lineTo(20,28);x.lineTo(0,24);x.lineTo(20,20);x.closePath();x.fill();}));
  T('pvz_flame',mk(64,128,x=>{const g=x.createRadialGradient(32,90,2,32,84,54);   // لسان لهب بشكل دمعة مع توهج ناعم
    g.addColorStop(0,'rgba(255,255,235,1)');g.addColorStop(.25,'rgba(255,222,90,.95)');g.addColorStop(.6,'rgba(255,110,20,.75)');g.addColorStop(1,'rgba(200,30,0,0)');
    x.shadowColor='rgba(255,120,0,.9)';x.shadowBlur=10;x.fillStyle=g;x.beginPath();x.moveTo(32,120);x.bezierCurveTo(-2,106,8,62,26,38);x.bezierCurveTo(28,24,31,14,36,6);
    x.bezierCurveTo(37,24,42,36,46,50);x.bezierCurveTo(66,70,64,106,32,120);x.fill();}));
  T('pvz_ring',mk(128,128,x=>{x.strokeStyle='#fff';x.lineWidth=8;x.beginPath();x.arc(64,64,56,0,7);x.stroke();}));
  T('pvz_shard',mk(28,70,x=>{const g=x.createLinearGradient(0,0,28,0);g.addColorStop(0,'#fff');g.addColorStop(.5,'#bfe9ff');g.addColorStop(1,'#5fb4f0');x.fillStyle=g;
    x.beginPath();x.moveTo(14,0);x.lineTo(27,70);x.lineTo(1,70);x.closePath();x.fill();x.strokeStyle='rgba(255,255,255,.9)';x.lineWidth=1.5;x.stroke();}));
  T('pvz_heart',mk(40,40,x=>{x.fillStyle='#fff';x.beginPath();x.moveTo(20,36);x.bezierCurveTo(-8,16,6,-4,20,10);x.bezierCurveTo(34,-4,48,16,20,36);x.fill();}));
  T('pvz_hypno',mk(96,96,x=>{x.strokeStyle='#fff';x.lineWidth=7;x.beginPath();for(let a=0;a<18;a+=.2){const r=2+a*2.5;x.lineTo(48+Math.cos(a)*r,48+Math.sin(a)*r);}x.stroke();}));
  T('pvz_butter',blob('#fff6a8','#f2b81c'));
  T('pvz_sap',blob('#ffd27a','#c9741a'));
  T('pvz_spike',mk(24,50,x=>{const g=x.createLinearGradient(0,0,24,0);g.addColorStop(0,'#fff');g.addColorStop(1,'#8a8a96');x.fillStyle=g;x.beginPath();x.moveTo(12,0);x.lineTo(24,50);x.lineTo(0,50);x.fill();}));
  T('pvz_metal',mk(24,24,x=>{x.fillStyle='#9aa3ad';x.fillRect(2,2,20,20);x.fillStyle='#d6dde4';x.fillRect(2,2,20,6);}));
  T('pvz_vine',mk(40,120,x=>{x.lineCap='round';x.strokeStyle='#3fae3a';x.lineWidth=9;x.beginPath();x.moveTo(20,118);x.bezierCurveTo(-10,80,50,50,20,4);x.stroke();x.strokeStyle='#8ee05a';x.lineWidth=3;x.stroke();}));
}

// ---------- المتحكم بالوحش: يجمع كل التأثيرات النشطة ويحسب الإحصاءات ----------
class Fx{
  constructor(s,sp,o={}){
    this.s=s;this.sp=sp;this.o=o;this.a={};this.f=new Set();this.l={dx:0,dy:0,sx:1,sy:1,rot:0,al:1};this.acc=0;
    this.stats={speed:1,atk:1,dps:0,stunned:false,charmed:false};this.onDamage=null;this.onHit=null;this.pts=[];this.edge=[];
    const fr=sp.frame,W=fr.cutWidth,H=fr.cutHeight;this.W=W;this.H=H;this.S=Math.abs(sp.scaleX);
    const src=mk(W,H,x=>x.drawImage(sp.texture.getSourceImage(),fr.cutX,fr.cutY,W,H,0,0,W,H)),d=src.getContext('2d').getImageData(0,0,W,H).data;
    const al=(i,j)=>i<0||j<0||i>=W||j>=H?0:d[(j*W+i)*4+3];   // نقاط الجسم والحواف من قناة الشفافية
    for(let j=0;j<H;j+=3)for(let i=0;i<W;i+=3)if(al(i,j)>128){const p=[i-W/2,j-H/2];this.pts.push(p);if(al(i+5,j)<40||al(i-5,j)<40||al(i,j+5)<40||al(i,j-5)<40)this.edge.push(p);}
    if(!this.edge.length)this.edge=this.pts;
    this.sil='pvz_sil_'+sp.texture.key+fr.name;
    if(!s.textures.exists(this.sil))s.textures.addCanvas(this.sil,mk(W,H,x=>{x.drawImage(src,0,0);x.globalCompositeOperation='source-in';x.fillStyle='#fff';x.fillRect(0,0,W,H);}));
    s.events.on('update',this.up,this);sp.once('destroy',()=>this.destroy());
  }
  get hd(){const sp=this.sp,h=this.o.head||[0,-this.H*.3],v=this.visualOffset||{x:0,y:0};return [sp.x+h[0]*(sp.flipX?-1:1)*sp.scaleX+(v.x||0),sp.y+h[1]*sp.scaleY+(v.y||0)];}
  pt(a){const candidates=Array.isArray(a)?a:[],valid=candidates.filter(q=>Array.isArray(q)&&Number.isFinite(q[0])&&Number.isFinite(q[1])),q=pick(valid)||[0,0],sp=this.sp,v=this.visualOffset||{x:0,y:0};return [sp.x+q[0]*(sp.flipX?-1:1)*sp.scaleX+(v.x||0),sp.y+q[1]*sp.scaleY+(v.y||0)];}
  add(id,over={}){
    const D=FX[id]||(id==="chill"?FX.freeze:null);if(!D)return;const old=this.a[id];if(old&&old.hit){old.hit();this.fin(id,old.p);return old;}this.rm(id);
    const s=this.s,sp=this.sp,visual=over.visual&&typeof over.visual==="object"?over.visual:{},p={...D.p,...over},e={id,p,t0:s.time.now,c:[],tk:null};
    delete p.visual;
    const clamp=(v,min,max,fallback)=>Number.isFinite(Number(v))?Math.max(min,Math.min(max,Number(v))):fallback;
    const visualScale=clamp(visual.scale,.25,3,1),visualIntensity=clamp(visual.intensity,0,3,1),visualSpeed=clamp(visual.speed,.25,3,1),visualAlpha=clamp(visual.alpha,0,1,1),visualRotation=clamp(visual.rotation,-180,180,0);
    this.visualOffset={x:clamp(visual.offsetX,-100,100,0),y:clamp(visual.offsetY,-100,100,0)};
    const statusDuration=clamp(over.statusDurationMs,0,60000,0),visualDuration=clamp(visual.durationMs,0,10000,0);
    if(visualDuration>0)p[id==="freeze"?"hold":"dur"]=visualDuration;else if(statusDuration>0)p[id==="freeze"?"hold":"dur"]=statusDuration;
    for(const key of ["size","arc","dist","air","sink","pull","radius","height","width"])if(typeof p[key]==="number")p[key]*=visualScale;
    for(const key of ["bolts","branches","bits","n","hits"])if(typeof p[key]==="number")p[key]=Math.max(1,Math.round(p[key]*visualIntensity));
    // Gameplay damage and movement are owned by BattleScene's shared status resolver.
    p.dmg=0;p.dps=0;p.speed=1;p.atk=1;p.stun=false;p.charm=false;
    const tune=(value,factor)=>{if(typeof value==="number")return value*factor;if(Array.isArray(value))return value.map(item=>tune(item,factor));if(value&&typeof value==="object")return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,tune(item,factor)]));return value;};
    const addAngle=(value)=>{if(typeof value==="number")return value+visualRotation;if(Array.isArray(value))return value.map(addAngle);if(value&&typeof value==="object")return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,addAngle(item)]));return value;};
    const particleConfig=(config)=>{const out={...config};for(const key of ["scale","scaleX","scaleY","speed","speedX","speedY"])if(out[key]!==undefined)out[key]=tune(out[key],key.startsWith("scale")?visualScale:visualSpeed);if(out.alpha!==undefined)out.alpha=tune(out.alpha,visualAlpha);for(const key of ["angle","rotate"])if(out[key]!==undefined)out[key]=addAngle(out[key]);if(typeof out.quantity==="number")out.quantity=Math.max(1,Math.round(out.quantity*visualIntensity));return out;};
    e.add=o=>(e.c.push(o),o);
    e.tw=c=>{
      if(c.targets!==sp)return e.add(s.tweens.add({...c,duration:Math.max(1,(Number(c.duration)||300)/visualSpeed),delay:Math.max(0,(Number(c.delay)||0)/visualSpeed)}));
      const target=this.o.targetSprite?.active?this.o.targetSprite:sp,deltaX=Number.isFinite(c.x)?c.x-sp.x:0,deltaY=Number.isFinite(c.y)?c.y-sp.y:0,mapped={...c,targets:target};
      if(Number.isFinite(c.x))mapped.x=target.x+deltaX;
      if(Number.isFinite(c.y))mapped.y=target.y+deltaY;
      const onComplete=c.onComplete;
      let returnTween=null;
      mapped.onComplete=(tween,targets)=>{if(target.active)returnTween=s.tweens.add({targets:target,x:target.x-deltaX,y:target.y-deltaY,duration:180,ease:"Cubic.out"});onComplete?.(tween,targets);};
      const tween=s.tweens.add({...mapped,duration:Math.max(1,(Number(c.duration)||300)/visualSpeed),delay:Math.max(0,(Number(c.delay)||0)/visualSpeed)});
      return e.add(()=>{tween.remove();returnTween?.remove?.();if(target.active){target.x-=deltaX;target.y-=deltaY;}});
    };
    e.cnt=c=>e.add(s.tweens.addCounter({...c,duration:Math.max(1,(Number(c.duration)||300)/visualSpeed),delay:Math.max(0,(Number(c.delay)||0)/visualSpeed)}));
    e.at=(ms,fn)=>e.add(s.time.delayedCall(Math.max(1,ms/visualSpeed),fn));e.loop=(ms,fn)=>e.add(s.time.addEvent({delay:Math.max(1,ms/visualSpeed),loop:true,callback:fn}));
    e.gfx=()=>e.add(s.add.graphics().setPosition(this.visualOffset.x||0,this.visualOffset.y||0).setDepth(sp.depth+3));
    e.em=(tex,c,pts=this.pts)=>{const shifted=pts.map(([x,y])=>[x+(this.visualOffset.x||0)/(sp.scaleX||1),y+(this.visualOffset.y||0)/(sp.scaleY||1)]);return e.add(s.add.particles(0,0,tex,{follow:sp,emitZone:zone(shifted,sp),...particleConfig(c)}).setDepth(sp.depth+2));};
    e.burst=(tex,c,n,x=sp.x,y=sp.y)=>{const b=e.add(s.add.particles(x+this.visualOffset.x,y+this.visualOffset.y,tex,{emitting:false,...particleConfig(c)}).setDepth(sp.depth+3));b.explode(Math.max(1,Math.round(n*visualIntensity)));return b;};
    e.ov=(col,bl='ADD')=>{const o=s.add.image(sp.x+this.visualOffset.x,sp.y+this.visualOffset.y,this.sil).setTint(col).setAlpha(visualAlpha).setAngle(visualRotation).setBlendMode(bl).setDepth(sp.depth+1).setScale(sp.scaleX,sp.scaleY).setFlipX(sp.flipX);o._pvzRotation=visualRotation;this.f.add(o);e.add(()=>{this.f.delete(o);o.destroy();});return o;};
    this.a[id]=e;D.on(e,this,p);if(p.dur)e.at(p.dur,()=>this.rm(id));
    this.fin(id,p);return e;
  }
  fin(id,p){const s=this.s,sp=this.sp;
    if(p.dmg){const t=s.add.text(sp.x+rnd(-30,30),sp.y-this.H*this.S*.4,'-'+p.dmg,{fontFamily:'Impact,"Arial Black"',fontSize:'36px',color:'#ffd23a',stroke:'#000',strokeThickness:6}).setOrigin(.5).setDepth(90);
      s.tweens.add({targets:t,y:t.y-70,alpha:0,duration:900,delay:200,onComplete:()=>t.destroy()});}
    this.onHit&&this.onHit(id,p);
  }
  rm(id){const e=this.a[id];if(!e)return;delete this.a[id];e.c.forEach(kill);}
  clear(){Object.keys(this.a).forEach(k=>this.rm(k));}
  up(){
    const sp=this.sp;if(!sp.scene)return;const s=this.s,t=s.time.now,dt=s.game.loop.delta,m={dx:0,dy:0,sx:1,sy:1,rot:0,al:1},st=this.stats,E=Object.values(this.a);
    Object.assign(st,{speed:1,atk:1,dps:0,stunned:false,charmed:false});
    E.forEach(e=>{const p=e.p;e.tk&&e.tk(t,dt,m);if(p.speed!=null)st.speed*=p.speed;if(p.atk!=null)st.atk*=p.atk;st.dps+=p.dps||0;st.stunned=st.stunned||!!p.stun;st.charmed=st.charmed||!!p.charm;});
    m.sx=Math.max(m.sx,.001);m.sy=Math.max(m.sy,.001);m.al=Math.max(m.al,.001);m.dy+=(1-m.sy)*this.H*this.S/2;   // التمدد من القدمين
    m.sx=Math.max(.001,Number(m.sx)||1);m.sy=Math.max(.001,Number(m.sy)||1);m.al=Math.max(.001,Number(m.al)||1);
    const l=this.l;sp.x+=m.dx-l.dx;sp.y+=m.dy-l.dy;sp.scaleX*=m.sx/l.sx;sp.scaleY*=m.sy/l.sy;sp.angle+=m.rot-l.rot;sp.alpha*=m.al/l.al;
    const target=this.o.targetSprite;
    if(target?.active){target.x+=m.dx-l.dx;target.y+=m.dy-l.dy;target.scaleX*=m.sx/l.sx;target.scaleY*=m.sy/l.sy;target.angle+=m.rot-l.rot;target.alpha*=m.al/l.al;}
    this.l=m;
    if(sp.anims)sp.anims.timeScale=st.speed;
    if(target?.anims)target.anims.timeScale=st.speed;
    const te=E.filter(e=>e.p.tint!=null).pop(),A=Phaser.Display.Color;
    if(te){const c=A.Interpolate.ColorWithColor(A.ValueToColor(0xffffff),A.ValueToColor(te.p.tint),100,Math.min(1,(t-te.t0)/(te.p.tintMs||400))*100),tint=A.GetColor(c.r,c.g,c.b);sp.setTint(tint);target?.setTint?.(tint);}else if(this.tinted){sp.clearTint();target?.setTint?.(this.o.targetTint??0xffffff);}
    this.tinted=!!te;
    this.acc+=st.dps*dt/1000;if(this.acc>=1){const n=this.acc|0;this.acc-=n;this.onDamage&&this.onDamage(n);}
    this.f.forEach(o=>o.setPosition(sp.x+(this.visualOffset?.x||0),sp.y+(this.visualOffset?.y||0)).setScale(sp.scaleX,sp.scaleY).setAngle(sp.angle+(o._pvzRotation||0)).setFlipX(sp.flipX));
  }
  destroy(){this.clear();this.s.events.off('update',this.up,this);}
}

// ---------- القذيفة: تخرج من النبات وتصيب الوحش ثم يبدأ التأثير ----------
function shoot(s,from,fx,id,over={}){
  const D=FX[id],pr={...D.pr,...(over.pr||{})},go=()=>fx.add(id,{...over,src:from});
  if(pr.type==='none'||pr.type==='beam')return go();
  const sp=fx.sp,tx=sp.x,ty=sp.y,c=pr.c,g=s.add.image(from.x,from.y,'pvz_glow').setTint(c).setScale(pr.sz).setDepth(50).setBlendMode('ADD'),
    core=s.add.image(from.x,from.y,pr.tex||'pvz_spark').setScale(pr.cs||pr.sz*1.4).setDepth(51),
    tr=s.add.particles(0,0,'pvz_glow',{follow:g,lifespan:350,scale:{start:pr.sz*.6,end:0},alpha:{start:.7,end:0},tint:c,blendMode:'ADD',frequency:20}).setDepth(49),
    dur=Math.hypot(tx-from.x,ty-from.y)/(pr.spd||700)*1000;
  s.tweens.addCounter({from:0,to:1,duration:dur,onUpdate:tw=>{const v=tw.getValue(),x=from.x+(tx-from.x)*v,y=from.y+(ty-from.y)*v-(pr.type==='lob'?Math.sin(Math.PI*v)*(pr.arc||120):0);
      g.setPosition(x,y);core.setPosition(x,y).setAngle(v*360);},
    onComplete:()=>{g.destroy();core.destroy();tr.stop();s.time.delayedCall(400,()=>tr.destroy());
      const r=s.add.image(tx,ty,'pvz_ring').setTint(c).setScale(.2).setDepth(52);s.tweens.add({targets:r,scale:1,alpha:0,duration:350,onComplete:()=>r.destroy()});
      const b=s.add.particles(tx,ty,'pvz_star',{emitting:false,speed:{min:80,max:260},lifespan:500,scale:{start:.5,end:0},tint:c,blendMode:'ADD'}).setDepth(52);b.explode(12);s.time.delayedCall(700,()=>b.destroy());go();}});
}
function recoil(s,plant){s.tweens.add({targets:plant,scaleX:plant.scaleX*.9,scaleY:plant.scaleY*1.08,duration:80,yoyo:true});}

// =====================  كتالوج التأثيرات (23 تأثيرا)  =====================
const FX={
electric:{n:'الصعق الكهربائي',pl:'Electric Pea / Lightning Reed — البازلاء الكهربائية',
 d:'صاعقة ممتدة بخطوط كهربائية متفرعة من فوهة النبات إلى الوحش مع صوت صعق، ثم يرتجف الوحش وتظهر صواعق على حوافه ويتوقف عن الحركة والهجوم. arc مدة الصاعقة الممتدة، branches عدد التفرعات، sound/vol للصوت.',
 p:{dur:1800,speed:0,atk:0,dps:8,dmg:20,bolts:6,col:0x35c7ff,arc:700,branches:3,sound:true,vol:.5},pr:{type:'beam'},img:[],
 on(e,f,p){const s=f.s,sp=f.sp,g=e.gfx(),ga=e.gfx(),o=e.ov(0xfff36b),q0=p.src||{x:sp.x-350,y:sp.y},
   G=[0,1].map(()=>e.add(s.add.image(0,0,'pvz_glow').setTint(p.col).setBlendMode('ADD').setDepth(sp.depth+4).setAlpha(0)));let n=0,na=0;
  if(p.sound)zap(s,p.vol,p.dur);
  e.tk=(t,dt,m)=>{const el=t-e.t0;m.dx+=rnd(-3,3);m.dy+=rnd(-2,2);o.setAlpha(rnd(.05,.45));
   na-=dt;if(na<=0){na=55;ga.clear();
    if(el<p.arc){const L=Math.hypot(sp.x-q0.x,sp.y-q0.y)||1,ux=(sp.x-q0.x)/L,uy=(sp.y-q0.y)/L,r=f.W*f.S*.3,ex=sp.x-ux*r,ey=sp.y-uy*r,P=path(q0.x,q0.y,ex,ey,22);
     zig(ga,P,p.col);
     for(let b=0;b<p.branches;b++){const i=1+(Math.random()*(P.length-2)|0),a=Math.atan2(uy,ux)+rnd(-1.1,1.1),l=rnd(40,100);zig(ga,path(P[i][0],P[i][1],P[i][0]+Math.cos(a)*l,P[i][1]+Math.sin(a)*l,10),p.col,.5);}
     G[0].setPosition(q0.x,q0.y).setScale(rnd(.8,1.3)).setAlpha(rnd(.6,1));G[1].setPosition(ex,ey).setScale(rnd(1.2,1.9)).setAlpha(rnd(.6,1));}
    else G.forEach(x=>x.setAlpha(0));}
   n-=dt;if(n>0)return;n=70;g.clear();
   for(let k=0;k<p.bolts;k++){const q=pick(f.edge),[x,y]=f.pt([q]);bolt(g,x,y,Math.atan2(q[1],q[0])+rnd(-.6,.6),5,p.col);}};}},
chill:{n:'التبريد والإبطاء',pl:'Snow Pea — البازلاء الثلجية',
 d:'قذيفة جليدية تبطئ حركة الوحش وهجومه إلى النصف ويكتسب لونا أزرق وبرودة متصاعدة.',
 p:{dur:4000,speed:.5,atk:.5,dmg:15,tint:0x8fc8ff},pr:{c:0x9fe8ff,sz:.5,spd:700},img:[],
 on(e,f){e.em('pvz_spark',{lifespan:1300,speedY:{min:-14,max:10},scale:{start:.8,end:0},alpha:{start:1,end:0},frequency:70,tint:0xbff0ff,blendMode:'ADD'},f.edge);
  e.em('pvz_glow',{lifespan:2000,speedY:{min:5,max:30},scale:{start:.35,end:1},alpha:{start:.25,end:0},frequency:140,tint:0xcfeeff});}},
freeze:{n:'التجمد التراكمي (5 ضربات)',pl:'Snow Pea / Iceberg Lettuce — البازلاء الثلجية والخس الجليدي',
 d:'كل ضربة تضيف طبقة جليد جديدة فوق الطبقات السابقة: الأولى طبقة صغيرة رقيقة عند القدمين، ثم تصعد وتسمك مع كل ضربة (سرعة الوحش 80%، 60%، 40%، 20%). عند الضربة الخامسة يغطي جليد سميك لامع الوحش كاملا فيتجمد تماما. إن لم تأتِ ضربة خلال decay يذوب الجليد، وبعد hold من التجمد الكامل يتشقق ويتحطم. hits عدد الضربات المطلوبة. (cum: التأثير تراكمي — لا تمسحه بين الضربات.)',
 cum:true,
 p:{hits:5,decay:5000,hold:2500,tint:0x8fc8ff,dmg:10},pr:{c:0x9fe8ff,sz:.7,spd:650},
 img:[{k:'pvz_shard',size:'64×160',prompt:'one sharp ice crystal shard pointing up, '+ST}],
 on(e,f,p){
  const s=f.s,sp=f.sp,z=f.W*f.S/330,PD=28,cw=f.W+2*PD,ch=f.H+2*PD,
   LV=[.2,.42,.64,.84,1],            // ارتفاع الجليد من القدمين بعد كل ضربة
   TH=[3,5,8,12,17],                 // سماكة الطبقة (بكسل) خارج حدود الجسم
   IA=[.22,.32,.44,.58,.74],         // عتمة الجليد فوق الجسم نفسه
   SP=[.8,.6,.4,.2,0],SHD=[],CR=[],LY=[];
  let ph=0,ct=0,fl=0,hid=false,lv=0;e.n=0;
  const T=p.tint,src=s.textures.get(f.sil).getSourceImage();
  const mixc=(a,b,k)=>{const A=Phaser.Display.Color,c=A.Interpolate.ColorWithColor(A.ValueToColor(a),A.ValueToColor(b),100,k*100);return A.GetColor(c.r,c.g,c.b);};
  // ---- رسم طبقة جليد n (1..5) كخامة: تراكمية، كل مرحلة أسمك وأعلى من التي قبلها ----
  const top=n=>n>=5?0:Math.max(0,PD+f.H*(1-LV[n-1])-30);
  const rim=n=>{const k='pvz_ice_'+f.sil+'_'+n;if(s.textures.exists(k))return k;
   s.textures.addCanvas(k,mk(cw,ch,x=>{
    const r=TH[n-1],yT=PD+f.H*(1-LV[n-1]),full=n>=5;
    const shell=mk(cw,ch,q=>{[r,r*.66,r*.33].forEach(R=>{for(let a=0;a<360;a+=15)q.drawImage(src,PD+Math.cos(a*.01745)*R,PD+Math.sin(a*.01745)*R);});q.drawImage(src,PD,PD);});
    const tintC=(img,col)=>mk(cw,ch,q=>{q.drawImage(img,0,0);q.globalCompositeOperation='source-in';q.fillStyle=col;q.fillRect(0,0,cw,ch);});
    // 1) حدود داكنة زرقاء (ستايل الكرتون)
    const ol=tintC(shell,'#2b78b8'),ol2=mk(cw,ch,q=>{for(let a=0;a<360;a+=45)q.drawImage(ol,Math.cos(a*.01745)*2.5,Math.sin(a*.01745)*2.5);q.globalCompositeOperation='destination-out';q.drawImage(src,PD,PD);});x.drawImage(ol2,0,0);
    // 2) حلقة الجليد السميكة خارج الجسم (شبه معتمة)
    const rm=mk(cw,ch,q=>{q.drawImage(shell,0,0);q.globalCompositeOperation='destination-out';q.drawImage(src,PD,PD);q.globalCompositeOperation='source-atop';
      const g=q.createLinearGradient(0,0,cw,ch);g.addColorStop(0,'#ffffff');g.addColorStop(.45,'#c4e8ff');g.addColorStop(1,'#6db6ef');q.fillStyle=g;q.fillRect(0,0,cw,ch);});
    x.globalAlpha=.95;x.drawImage(rm,0,0);
    // 3) طبقة جليد شفافة فوق الجسم (تزداد عتمة مع الضربات)
    const inn=mk(cw,ch,q=>{q.drawImage(src,PD,PD);q.globalCompositeOperation='source-in';const g=q.createLinearGradient(0,yT,0,ch);g.addColorStop(0,'#ffffff');g.addColorStop(1,'#78bef5');q.fillStyle=g;q.fillRect(0,0,cw,ch);});
    x.globalAlpha=IA[n-1];x.drawImage(inn,0,0);x.globalAlpha=1;
    // 4) لمعان وشقوق داخل الجليد
    x.globalCompositeOperation='source-atop';
    for(let i=0;i<8+n*7;i++){const a=rnd(0,cw),b=rnd(Math.max(0,yT-10),ch),l=rnd(10,34)*(.6+n*.15);
      x.strokeStyle=Math.random()<.6?'rgba(255,255,255,.75)':'rgba(40,120,210,.35)';x.lineWidth=rnd(1.2,3);x.lineCap='round';x.beginPath();x.moveTo(a,b);x.lineTo(a-l*.45,b+l);x.stroke();}
    for(let i=0;i<3+n*2;i++){const a=rnd(PD,cw-PD),b=rnd(Math.max(PD,yT),ch-PD),R=rnd(3,7);x.fillStyle='rgba(255,255,255,.85)';
      x.beginPath();x.moveTo(a,b-R*2);x.lineTo(a+R*.5,b-R*.5);x.lineTo(a+R*2,b);x.lineTo(a+R*.5,b+R*.5);x.lineTo(a,b+R*2);x.lineTo(a-R*.5,b+R*.5);x.lineTo(a-R*2,b);x.lineTo(a-R*.5,b-R*.5);x.fill();}
    // 5) حافة علوية مسننة (جليد يتسلق للأعلى) ما لم يكتمل التغطية
    if(!full){const J=[];for(let X=0;X<=cw+8;X+=8){const sp=Math.random()<.22;J.push([X,yT+(sp?-rnd(14,30):rnd(-8,6))]);}
      x.globalCompositeOperation='destination-in';x.fillStyle='#fff';x.beginPath();x.moveTo(0,ch);J.forEach(q=>x.lineTo(q[0],q[1]));x.lineTo(cw,ch);x.closePath();x.fill();
      x.globalCompositeOperation='source-atop';x.strokeStyle='rgba(255,255,255,.95)';x.lineWidth=3;x.beginPath();J.forEach((q,i)=>i?x.lineTo(q[0],q[1]):x.moveTo(q[0],q[1]));x.stroke();
      x.strokeStyle='#2b78b8';x.lineWidth=1.5;x.stroke();}
    x.globalCompositeOperation='source-over';}));return k;};
  const sh=e.ov(0xffffff).setAlpha(0),g=e.gfx();
  const drop=o=>{f.f.delete(o);o.destroy();};
  const shard=(n,low,i)=>{for(let j=0;j<n;j++){const preferred=low?f.edge.filter(a=>a[1]>f.H*(.5-LV[i])):f.edge,q=pick(preferred.length?preferred:(f.edge.length?f.edge:f.pts))||[0,0],[x,y]=f.pt([q]),
    h=e.add(s.add.image(x,y,'pvz_shard').setOrigin(.5,1).setScale(0).setDepth(sp.depth+2).setAngle(Math.atan2(q[1],q[0])*57.3+90+rnd(-18,18)));SHD.push(h);
    e.tw({targets:h,scale:rnd(.3,.75)*z,duration:400,delay:rnd(0,300),ease:'Back.out'});}};
  const drops=(n,x,y)=>{const b=s.add.particles(x,y,'pvz_glow',{emitting:false,speed:{min:20,max:90},gravityY:500,lifespan:800,scale:{start:.25,end:.05},tint:0xbfe6ff}).setDepth(sp.depth+3);b.explode(n);s.time.delayedCall(900,()=>b.destroy());};
  const melt=()=>{drops(16,sp.x,sp.y);f.rm('freeze');};
  const brk=()=>{hid=true;p.tint=null;g.clear();LY.forEach(l=>l.o.setVisible(false));s.cameras.main.shake(250,.012);
    const b=s.add.particles(sp.x,sp.y,'pvz_shard',{emitting:false,speed:{min:120,max:420},gravityY:700,lifespan:900,scale:{start:.8*z,end:.2*z},rotate:{min:0,max:360},alpha:{start:1,end:0}}).setDepth(sp.depth+4);
    b.explode(32);s.time.delayedCall(1000,()=>b.destroy());
    const w=e.add(s.add.image(sp.x,sp.y,'pvz_star').setScale(2).setDepth(sp.depth+5).setBlendMode('ADD'));e.tw({targets:w,scale:8,alpha:0,duration:400});
    SHD.forEach(h=>e.tw({targets:h,alpha:0,y:h.y+30,duration:500}));p.speed=p.atk=.5;p.stun=false;e.at(350,()=>f.rm('freeze'));};
  const crack=()=>{ph=1;ct=s.time.now;
    for(let c=0;c<7;c++){let q=pick(f.pts),a=rnd(0,6.28);const r=[q];for(let j=0;j<6;j++){q=[q[0]+Math.cos(a)*16,q[1]+Math.sin(a)*16];a+=rnd(-.7,.7);r.push(q);}CR.push(r);}
    e.at(900,brk);};
  const life=(ms,fn)=>{if(e.lt)kill(e.lt);e.lt=e.at(ms,fn);};
  // ---- كل ضربة: طبقة جليد جديدة تنمو من الأسفل للأعلى فوق الطبقات السابقة ----
  e.hit=()=>{if(e.n>=p.hits||ph)return;const n=++e.n,i=Math.min(n,5)-1,full=n>=p.hits;
    const o=e.ov(0xffffff,'NORMAL').setTexture(rim(i+1)),L={o,k:0,y0:top(i+1),fade:0},prev=LY[LY.length-1];LY.push(L);
    e.cnt({from:0,to:1,duration:full?600:420,ease:'Cubic.out',onUpdate:t=>{L.k=t.getValue();if(prev&&L.k>.7)prev.o.setAlpha(Math.max(0,1-(L.k-.7)/.3));},
      onComplete:()=>{LY.filter(l=>l!==L&&!l.dead).forEach(l=>{l.dead=1;drop(l.o);});}});
    e.cnt({from:lv,to:LV[i],duration:420,ease:'Cubic.out',onUpdate:t=>{lv=t.getValue();}});
    p.speed=p.atk=SP[i];p.stun=full;fl=1;
    e.burst('pvz_spark',{speed:{min:30,max:120},lifespan:500,scale:{start:1,end:0},tint:0xdff6ff,blendMode:'ADD'},8+n*4,sp.x,sp.y+f.H*f.S/2-f.H*f.S*Math.min(LV[i],.95));
    shard(full?14:2+n,!full,i);
    if(full){const r=e.add(s.add.image(sp.x,sp.y,'pvz_ring').setTint(0xdffaff).setScale(.3).setDepth(sp.depth+3));e.tw({targets:r,scale:f.W*f.S*1.3/128,alpha:0,duration:450});
      e.loop(260,()=>{const q=pick(f.edge),[x,y]=f.pt([q]),st=e.add(s.add.image(x,y,'pvz_star').setScale(0).setDepth(sp.depth+4).setBlendMode('ADD'));
        e.tw({targets:st,scale:rnd(.5,.9),duration:220,yoyo:true,onComplete:()=>st.destroy()});});}
    life(full?p.hold:p.decay,full?crack:melt);};
  e.em('pvz_spark',{lifespan:1300,speedY:{min:-14,max:10},scale:{start:.8,end:0},alpha:{start:1,end:0},frequency:70,tint:0xbff0ff,blendMode:'ADD'},f.edge);
  e.em('pvz_glow',{lifespan:2000,speedY:{min:5,max:30},scale:{start:.35,end:1},alpha:{start:.25,end:0},frequency:140,tint:0xcfeeff});
  e.tk=(t,dt,m)=>{
    LY.forEach(l=>{if(l.dead)return;const cy=ch-(ch-l.y0)*l.k;l.o.setVisible(!hid&&l.k>0).setCrop(0,cy,cw,Math.max(ch-cy,1));});
    if(!hid)p.tint=mixc(0xffffff,T,Math.min(1,lv*1.1));p.tintMs=1;   // لون الوحش يزرق تدريجيا مع ارتفاع الجليد
    fl=Math.max(0,fl-dt/250);
    const fr=e.n>=p.hits;let amp=fr?0:[3,2.2,1.6,1,0][Math.max(e.n,1)-1];if(ph&&!hid)amp=1+Math.min(1,(t-ct)/900)*5;m.dx+=Math.sin(t/20)*amp;
    sh.setAlpha(Math.max(fl*.6,fr&&!hid?.12+.1*Math.sin(t/180):0));
    g.clear();if(ph&&!hid){const n=Math.min(1,(t-ct)/900*1.6);CR.forEach(c=>{const c2=c.slice(0,Math.max(2,Math.ceil(c.length*n)));
      [[5,.5,0x2a6fb0],[2,1,0xffffff]].forEach(([w,al,col])=>{g.lineStyle(w,col,al).beginPath();c2.forEach((q,j)=>{const [x,y]=f.pt([q]);j?g.lineTo(x,y):g.moveTo(x,y);});g.strokePath();});});}};
  e.hit();}},
burn:{n:'الحرق (لهب حقيقي)',pl:'Fire Pea / Torchwood — جذع النار',
 d:'لهب متعدد الطبقات يتفحم معه الوحش تدريجيا؛ في المرحلة الأخيرة ينطفئ اللهب ويتحول الجسم إلى فحم ورماد متطاير.',
 p:{dur:3500,speed:1.4,dps:12,dmg:25,size:1,tint:0x2a1d16,tintMs:2500},pr:{c:0xff7a1a,sz:.7,spd:650},img:[],
 on(e,f,p){const s=f.s,sp=f.sp,k=f.W*f.S/330*p.size,o=e.ov(0xff6a00),ash=e.ov(0x514b43,'NORMAL').setAlpha(0);
  const top=f.pts.filter(q=>q[1]<-f.H*.1),low=f.pts.filter(q=>q[1]>0);
  const smoke=e.em('pvz_glow',{lifespan:{min:900,max:1300},speedY:{min:-55*k,max:-25*k},speedX:{min:-8*k,max:8*k},scale:{start:.12*k,end:.38*k},alpha:{start:.2,end:0},frequency:180,tint:0x665b50},top);
  const flames=e.em('pvz_flame',{lifespan:{min:700,max:1100},blendMode:'ADD',speedY:{min:-60*k,max:-130*k},speedX:{min:-22,max:22},scaleX:{start:.55*k,end:.08*k},scaleY:{start:1.1*k,end:.25*k},
    alpha:{start:.85,end:0},color:[0xffd27a,0xff8a1a,0xe02a00,0x400800],colorEase:'quad.out',rotate:{min:-10,max:10},frequency:20,quantity:2});          // جسم اللهب
  const core=e.em('pvz_flame',{lifespan:{min:350,max:600},blendMode:'ADD',speedY:{min:-40*k,max:-90*k},scaleX:{start:.3*k,end:.05*k},scaleY:{start:.7*k,end:.15*k},alpha:{start:1,end:0},tint:0xfff2b0,frequency:30},low);
  const tongues=e.em('pvz_flame',{lifespan:{min:900,max:1400},blendMode:'ADD',speedY:{min:-110*k,max:-190*k},speedX:{min:-30,max:30},scaleX:{start:.45*k,end:.05*k},scaleY:{start:1.5*k,end:.2*k},
    alpha:{start:.8,end:0},color:[0xffb21c,0xff4a00,0x300600],colorEase:'quad.out',frequency:55},f.edge);                                                    // ألسنة الحواف
  const embers=e.em('pvz_spark',{lifespan:{min:1200,max:2200},speedX:{min:-50,max:50},speedY:{min:-200*k,max:-70*k},scale:{start:.7*k,end:0},color:[0xffe08a,0xff7a1a],blendMode:'ADD',frequency:60}); // جمر
  let ashStarted=false;
  e.tk=(t,dt,m)=>{const elapsed=t-e.t0,phase=Math.max(0,Math.min(1,(elapsed-1700)/800)),fl=.5+.5*Math.sin(t/55)*Math.sin(t/37);
   o.setAlpha((.12+.2*fl)*(1-phase));ash.setAlpha(.82*phase);
   if(elapsed>=1700&&!ashStarted){ashStarted=true;[smoke,flames,core,tongues,embers].forEach(emitter=>emitter.stop?.());p.tint=0x625d55;p.tintMs=1;
    e.em('pvz_glow',{lifespan:{min:650,max:1000},speedY:{min:-24*k,max:-10*k},speedX:{min:-7*k,max:7*k},scale:{start:.08*k,end:.24*k},alpha:{start:.18,end:0},frequency:90,tint:[0x77736b,0x514d46]},top);
    e.em('pvz_spark',{lifespan:{min:650,max:1050},speedX:{min:-28*k,max:28*k},speedY:{min:-85*k,max:-24*k},scale:{start:.16*k,end:0},alpha:{start:.7,end:0},frequency:45,tint:[0xaaa49a,0x706b63,0x45413c]},f.edge);
   }
   m.dx+=Math.sin(t/35)*2*(1-phase);m.rot+=Math.sin(t/50)*1.5*(1-phase);
  };}},
poison:{n:'التسمم',pl:'Toadstool / Poison Mushroom — الفطر السام',
 d:'يتحول الوحش للأخضر وتخرج منه فقاعات سامة وينتفخ ويتقلص، مع ضرر مستمر وإبطاء خفيف.',
 p:{dur:5000,speed:.8,dps:5,dmg:10,tint:0x8dff6a},pr:{c:0x66ff33,sz:.5,spd:600,type:'lob'},img:[],
 on(e,f){const o=e.ov(0x39ff14);e.tk=(t,dt,m)=>{o.setAlpha(.2+.12*Math.sin(t/200));m.sx*=1+.02*Math.sin(t/180);m.sy*=1-.02*Math.sin(t/180);};
  e.em('pvz_bubble',{lifespan:1400,speedY:{min:-90,max:-40},speedX:{min:-15,max:15},scale:{start:.3,end:.7},alpha:{start:.9,end:0},frequency:90,tint:0x66ff33});
  e.em('pvz_glow',{lifespan:1600,speedY:{min:-40,max:-15},scale:{start:.4,end:1.2},alpha:{start:.25,end:0},frequency:120,tint:0x44ff22});}},
fume:{n:'الغاز السام',pl:'Fume-shroom — فطر الدخان',
 d:'غاز بنفسجي يخترق الدروع، يصيب الوحش بالسعال ويضعف هجومه.',
 p:{dur:2500,speed:.9,atk:.6,dps:6,dmg:12,tint:0xc9a0ff,ignoreArmor:true},pr:{c:0xb36bff,sz:1.4,spd:500},img:[],
 on(e,f){e.tk=(t,dt,m)=>{const c=Math.max(0,Math.sin(t/260));m.dy-=c*c*6;m.rot+=Math.sin(t/90)*c*3;};
  e.em('pvz_glow',{lifespan:1500,speedX:{min:-40,max:40},speedY:{min:-60,max:-10},scale:{start:.7,end:2},alpha:{start:.5,end:0},frequency:60,tint:[0x9a5cff,0xc18bff,0x6a2fd0]});}},
butter:{n:'الزبدة (الشلل)',pl:'Kernel-pult — الذرة القاذفة',
 d:'كتلة زبدة تلتصق برأس الوحش فيتجمد مكانه ولا يتحرك ولا يهاجم، وتسيل الزبدة عليه.',
 p:{dur:4000,speed:0,atk:0,stun:true,dmg:15,tint:0xfff0a0},pr:{c:0xffe14a,sz:.5,spd:600,type:'lob',arc:140,tex:'pvz_butter',cs:.3},
 img:[{k:'pvz_butter',size:'256×256',prompt:'a glob of melted yellow butter splat with drips at the bottom, '+ST}],
 on(e,f){const h=f.hd,b=e.add(f.s.add.image(h[0],h[1],'pvz_butter').setDepth(f.sp.depth+2).setScale(0));
  e.tw({targets:b,scale:f.W*f.S*.45/128,duration:300,ease:'Back.out'});
  e.tk=(t,dt,m)=>{m.dx+=rnd(-1,1);b.setPosition(...f.hd);};
  e.em('pvz_glow',{lifespan:900,speedY:{min:40,max:90},scale:{start:.25,end:.05},alpha:{start:.9,end:0},frequency:120,tint:0xffd23a},f.pts);}},
sap:{n:'الصمغ اللزج',pl:'Sap-fling — قاذف الصمغ',
 d:'صمغ كهرماني يلصق قدمي الوحش: تنخفض سرعته إلى 30% ويتمدد جسمه كالمطاط وتتساقط القطرات.',
 p:{dur:5000,speed:.3,atk:.6,dmg:10,tint:0xffb84a},pr:{c:0xe69a1a,sz:.6,spd:600,type:'lob',tex:'pvz_sap',cs:.25},
 img:[{k:'pvz_sap',size:'256×256',prompt:'a sticky amber orange tree-sap puddle seen from a slight angle, drips and bubbles, '+ST}],
 on(e,f){const b=e.add(f.s.add.image(f.sp.x,f.sp.y+f.H*f.S/2-6,'pvz_sap').setDepth(f.sp.depth-1).setScale(0).setAlpha(.9));
  e.tw({targets:b,scaleX:f.W*f.S*.9/128,scaleY:.35,duration:350,ease:'Back.out'});
  e.tk=(t,dt,m)=>{const w=Math.sin(t/260);m.sy*=1+.03*w;m.sx*=1-.02*w;b.x=f.sp.x;};
  e.em('pvz_glow',{lifespan:1000,speedY:{min:30,max:80},scale:{start:.2,end:.05},alpha:{start:.9,end:0},frequency:150,tint:0xe69a1a});}},
hypno:{n:'التنويم المغناطيسي',pl:'Hypno-shroom — الفطر المنوّم',
 d:'دوامة ملونة في عيني الوحش وقلوب تتصاعد؛ يستدير ويصبح حليفا (stats.charmed) يقاتل في صفك.',
 p:{dur:0,charm:true,dmg:0,tint:0xff9ad8},pr:{c:0xff6fd0,sz:.6,spd:500,tex:'pvz_heart',cs:.8},
 img:[{k:'pvz_hypno',size:'128×128',prompt:'pink and purple hypnotic spiral swirl, bold concentric lines, circular, '+ST},
      {k:'pvz_heart',size:'64×64',prompt:'a glossy pink heart, '+ST}],
 on(e,f){const sp=f.sp,fl=sp.flipX;sp.setFlipX(!fl);e.add(()=>sp.setFlipX(fl));
  const sw=e.add(f.s.add.image(0,0,'pvz_hypno').setTint(0xff4fc8).setDepth(sp.depth+3).setScale(f.W*f.S*.2/96).setAlpha(.9));
  e.tk=(t)=>{sw.setPosition(...f.hd).setAngle(t/3);};
  e.em('pvz_heart',{lifespan:1500,speedY:{min:-70,max:-35},speedX:{min:-20,max:20},scale:{start:.25,end:.7},alpha:{start:1,end:0},frequency:230,tint:[0xff4fa8,0xff8ac8,0xffffff]});}},
shrink:{n:'التصغير',pl:'Shrinking Violet — البنفسجة المصغّرة',
 d:'يتقلص الوحش إلى نصف حجمه تقريبا فيضعف هجومه ويسهل إسقاطه.',
 p:{dur:5000,speed:1,atk:.5,scale:.55,dmg:10,tint:0xd9a8ff},pr:{c:0xb86bff,sz:.5,spd:700},img:[],
 on(e,f,p){e.tk=(t,dt,m)=>{const k=Math.min(1,(t-e.t0)/350),v=1+(p.scale-1)*(1-(1-k)**3);m.sx*=v;m.sy*=v;};
  e.em('pvz_spark',{lifespan:700,scale:{start:.8,end:0},alpha:{start:1,end:0},frequency:60,tint:0xd9a8ff,blendMode:'ADD'},f.edge);}},
knock:{n:'الارتداد للخلف',pl:'Chard Guard / Bonk Choy / Bowling Bulb — السلق الحارس',
 d:'ضربة تدفع الوحش للخلف (dist بكسل، dir اتجاه) ويتمدد جسمه من الصدمة مع غبار.',
 p:{dur:700,dist:120,dir:1,dmg:20},pr:{c:0x9fe05a,sz:.8,spd:800},img:[],
 on(e,f,p){e.tw({targets:f.sp,x:f.sp.x+p.dir*p.dist,duration:350,ease:'Cubic.out'});
  e.tk=(t,dt,m)=>{const k=Math.min(1,(t-e.t0)/300),w=Math.sin(Math.PI*k);m.sx*=1+.15*w;m.sy*=1-.12*w;m.rot-=p.dir*8*w;};
  e.burst('pvz_glow',{speedX:{min:-120*p.dir,max:-30*p.dir},speedY:{min:-60,max:-5},lifespan:600,scale:{start:.5,end:1.3},alpha:{start:.6,end:0},tint:0xc9b896},12,f.sp.x,f.sp.y+f.H*f.S/2-6);}},
splash:{n:'الانفجار الرذاذي',pl:'Melon-pult / Winter Melon — البطيخ القاذف',
 d:'بطيخة تنفجر على الوحش فيتهشم جسمه لحظة ويتطاير العصير في كل اتجاه مع ضرر عالٍ.',
 p:{dur:900,dmg:40,col:[0xff4f6a,0x4fd65a,0xffffff]},pr:{c:0xff4f6a,sz:1,spd:600,type:'lob',arc:200},img:[],
 on(e,f,p){e.tk=(t,dt,m)=>{const k=Math.min(1,(t-e.t0)/600),w=Math.sin(Math.PI*k)*(1-k);m.sy*=1-.25*w;m.sx*=1+.2*w;};
  e.burst('pvz_glow',{speed:{min:100,max:320},gravityY:500,lifespan:700,scale:{start:.5,end:.1},tint:p.col},26);}},
explode:{n:'الانفجار',pl:'Cherry Bomb / Doom-shroom — الكرز المتفجر',
 d:'انفجار هائل: وميض وحلقة صدمة ولهب، ثم يسوّد الوحش من السخام ويرتد للخلف.',
 p:{dur:2200,dmg:200,tint:0x1b1b1b,dir:1},pr:{type:'none'},img:[],
 on(e,f,p){const s=f.s;s.cameras.main.flash(250,255,230,170);s.cameras.main.shake(300,.015);
  e.burst('pvz_glow',{speed:{min:80,max:340},scale:{start:1.6,end:0},alpha:{start:.9,end:0},color:[0xfff3a8,0xffb21c,0xff4a00,0x3a0a00],colorEase:'quad.out',blendMode:'ADD',lifespan:{min:500,max:900}},40);
  e.burst('pvz_glow',{speed:{min:60,max:200},scale:{start:.6,end:2.2},alpha:{start:.7,end:0},tint:0x222222,lifespan:1400},14);
  const r=e.add(s.add.image(f.sp.x,f.sp.y,'pvz_ring').setTint(0xfff0b0).setScale(.3).setDepth(f.sp.depth+3));e.tw({targets:r,scale:4,alpha:0,duration:450});
  e.tk=(t,dt,m)=>{const w=Math.max(0,1-(t-e.t0)/400);m.rot+=p.dir*12*w;m.dx+=p.dir*60*w;};
  e.em('pvz_glow',{lifespan:1300,speedY:{min:-60,max:-25},scale:{start:.3,end:.9},alpha:{start:.5,end:0},frequency:90,tint:0x333333});}},
squash:{n:'السحق',pl:'Squash — القرع الساحق',
 d:'يسقط القرع على الوحش فيسطّحه ثم يعود تدريجيا لشكله الطبيعي مع غبار حول قدميه.',
 p:{dur:1100,dmg:90},pr:{type:'none'},img:[],
 on(e,f,p){e.tk=(t,dt,m)=>{const k=(t-e.t0)/p.dur,y=k<.12?1-.78*k/.12:k<.55?.22:.22+.78*Phaser.Math.Easing.Elastic.Out((k-.55)/.45);m.sy*=y;m.sx*=1+(1-y)*.5;};
  e.at(60,()=>{f.s.cameras.main.shake(200,.01);e.burst('pvz_glow',{speedX:{min:-220,max:220},speedY:{min:-60,max:-5},lifespan:600,scale:{start:.5,end:1.3},alpha:{start:.6,end:0},tint:0xc9b896},16,f.sp.x,f.sp.y+f.H*f.S/2);});}},
mine:{n:'القذف للأعلى',pl:'Potato Mine — لغم البطاطس',
 d:'انفجار من تحت الأرض يقذف الوحش للأعلى وهو يدور ثم يهبط مع دخان.',
 p:{dur:1100,dmg:150,air:220,dir:-1},pr:{type:'none'},img:[],
 on(e,f,p){const y=f.sp.y+f.H*f.S/2;e.burst('pvz_glow',{speed:{min:60,max:200},scale:{start:.6,end:1.8},alpha:{start:.7,end:0},tint:0x555555,lifespan:900},16,f.sp.x,y);
  e.tk=(t,dt,m)=>{const k=Math.min(1,(t-e.t0)/p.dur);m.dy-=Math.sin(Math.PI*k)*p.air;m.rot+=p.dir*360*Math.min(1,k*1.25);};
  e.at(p.dur-80,()=>{f.s.cameras.main.shake(150,.01);e.burst('pvz_glow',{speedX:{min:-200,max:200},speedY:{min:-50,max:-5},lifespan:600,scale:{start:.5,end:1.4},alpha:{start:.6,end:0},tint:0xc9b896},12,f.sp.x,y);});}},
chomp:{n:'البلع',pl:'Chomper — النبتة الآكلة',
 d:'يُبتلع الوحش بسرعة ويختفي أثناء المضغ مع سحب غبار عند النبات؛ عند انتهاء المدة اقتله أو أعده (onHit).',
 p:{dur:2500,speed:0,atk:0,stun:true,dmg:0},pr:{type:'none'},img:[],
 on(e,f,p){e.tk=(t,dt,m)=>{const k=Math.min(1,(t-e.t0)/400),v=1-k*k;m.sx*=v;m.sy*=v;m.al*=v;m.rot+=k*360;};
  e.loop(250,()=>{const q=p.src||{x:f.sp.x,y:f.sp.y};e.burst('pvz_glow',{speed:{min:30,max:90},scale:{start:.3,end:.8},alpha:{start:.6,end:0},tint:0xc9b896,lifespan:500},4,q.x,q.y);});}},
blow:{n:'النفخ بعيدا',pl:'Blover / Hurrikale — النافخة',
 d:'ريح قوية تقذف الوحش بعيدا وهو يدور في الهواء ثم يتلاشى (dist مسافة الطيران، dir اتجاهه).',
 p:{dur:1400,dmg:0,dist:700,dir:1},pr:{type:'none'},img:[],
 on(e,f,p){e.tk=(t,dt,m)=>{const k=Math.min(1,(t-e.t0)/p.dur),v=1-(1-k)**3;m.dx+=p.dir*p.dist*v;m.dy-=Math.sin(Math.PI*k)*90;m.rot+=p.dir*540*v;m.al*=1-Math.max(0,k-.6)/.4*.999;};
  e.em('pvz_glow',{lifespan:500,speedX:{min:p.dir*300,max:p.dir*600},scaleX:{start:3,end:1},scaleY:.08,alpha:{start:.5,end:0},frequency:25});}},
magnet:{n:'سحب المعادن',pl:'Magnet-shroom — فطر المغناطيس',
 d:'يسحب الفطر قطع الدروع المعدنية من الوحش فتطير نحوه، ويُجذب الوحش قليلا ويفقد درعه.',
 p:{dur:1500,speed:.7,dmg:0,bits:7,pull:14},pr:{type:'none'},
 img:[{k:'pvz_metal',size:'64×64',prompt:'small scrap pieces of dented metal armor, '+ST}],
 on(e,f,p){const q=p.src||{x:f.sp.x-300,y:f.sp.y};
  for(let i=0;i<p.bits;i++){const [x,y]=f.pt(f.pts),b=e.add(f.s.add.image(x,y,'pvz_metal').setDepth(f.sp.depth+3).setScale(rnd(.5,1.1)));
   e.tw({targets:b,x:q.x,y:q.y,angle:rnd(-360,360),duration:rnd(500,1000),delay:i*80,ease:'Quad.in',onComplete:()=>b.destroy()});}
  e.tk=(t,dt,m)=>{m.dx+=Math.sign(q.x-f.sp.x)*p.pull*Math.abs(Math.sin(t/60));};}},
spikes:{n:'الأشواك الأرضية',pl:'Spikeweed / Spikerock — شوك الأرض',
 d:'أشواك تبرز تحت قدمي الوحش فتجرحه ضررا متكررا وتبطئه، مع وميض أحمر عند كل طعنة.',
 p:{dur:2500,speed:.8,dps:15,dmg:15,n:6,tint:0xff9a9a},pr:{type:'none'},
 img:[{k:'pvz_spike',size:'48×100',prompt:'one sharp gray stone thorn spike pointing up, '+ST}],
 on(e,f,p){const y=f.sp.y+f.H*f.S/2-4,w=f.W*f.S*.7,sp=[...Array(p.n)].map((_,i)=>e.add(f.s.add.image(f.sp.x-w/2+w*i/(p.n-1),y,'pvz_spike').setOrigin(.5,1).setDepth(f.sp.depth+2).setScale(.9,0)));
  e.tw({targets:sp,scaleY:.9,duration:160,ease:'Back.out',delay:(a,b,c,i)=>i*30});
  const o=e.ov(0xff2020).setAlpha(0);e.loop(450,()=>{o.setAlpha(.5);e.tw({targets:o,alpha:0,duration:200});});}},
stun:{n:'الدوخة',pl:'Stunion / Bonk — الدوّار',
 d:'نجوم تدور حول رأس الوحش ويترنح فلا يتحرك ولا يهاجم طوال المدة.',
 p:{dur:2000,speed:0,atk:0,stun:true,dmg:10,tint:0xffc0c0},pr:{c:0xffd34a,sz:.5,spd:800},img:[],
 on(e,f){const st=[0,1,2,3].map(()=>e.add(f.s.add.image(0,0,'pvz_star').setTint(0xffd34a)));
  e.tk=(t,dt,m)=>{m.rot+=Math.sin(t/160)*5;m.dx+=Math.sin(t/200)*4;const [x,y]=f.hd,r=f.W*f.S*.16;
   st.forEach((o,k)=>{const a=t/250+k*Math.PI/2;o.setPosition(x+Math.cos(a)*r,y-r*.8+Math.sin(a)*r*.28).setScale(.5+.15*Math.sin(a)).setDepth(f.sp.depth+(Math.sin(a)>0?3:-1)).setAngle(t/4);});};}},
laser:{n:'الليزر',pl:'Laser Bean — الفاصولياء الليزرية',
 d:'شعاع ليزر يخترق الوحش من النبات مع شرر عند نقطة الإصابة وضرر عالٍ سريع.',
 p:{dur:700,dps:60,dmg:0,col:0xff3b3b},pr:{type:'beam'},img:[],
 on(e,f,p){const g=e.gfx(),q=p.src||{x:f.sp.x-400,y:f.sp.y};
  e.tk=()=>{g.clear();const dx=f.sp.x-q.x,dy=f.sp.y-q.y,L=Math.hypot(dx,dy)||1,ex=f.sp.x+dx/L*160,ey=f.sp.y+dy/L*160,w=rnd(.7,1.2);
   [[14*w,.25,p.col],[6*w,.6,p.col],[2.5,1,0xffffff]].forEach(([lw,al,c])=>g.lineStyle(lw,c,al).lineBetween(q.x,q.y,ex,ey));};
  e.em('pvz_spark',{speed:{min:80,max:260},lifespan:300,scale:{start:1,end:0},tint:0xffe08a,frequency:20,blendMode:'ADD'},[[0,0]]);}},
plasma:{n:'كرة البلازما',pl:'Citron — الحمضيات البلازمية',
 d:'كرة بلازما تلفّ الوحش بحلقات طاقة بنفسجية وتشلّه مؤقتا مع توهج وصعق.',
 p:{dur:1600,speed:0,atk:0,stun:true,dps:6,dmg:50,tint:0xb98aff},pr:{c:0x9a7bff,sz:1.3,spd:500},img:[],
 on(e,f){const o=e.ov(0xa87bff);e.tk=(t,dt,m)=>{o.setAlpha(.25+.2*Math.sin(t/50));m.dx+=rnd(-2,2);};
  e.loop(260,()=>{const r=f.s.add.image(f.sp.x,f.sp.y,'pvz_ring').setTint(0xc9a8ff).setScale(.2).setDepth(f.sp.depth+3);f.s.tweens.add({targets:r,scale:f.W*f.S*1.2/128,alpha:0,duration:500,onComplete:()=>r.destroy()});});
  e.em('pvz_spark',{lifespan:700,speed:{min:20,max:90},scale:{start:1,end:0},tint:[0xc9a8ff,0xffffff],blendMode:'ADD',frequency:40},f.edge);}},
tangle:{n:'التشابك والغرق',pl:'Tangle Kelp — عشب الفخ',
 d:'أعشاب خضراء تلتف حول الوحش وتسحبه للأسفل فتشل حركته تماما.',
 p:{dur:2500,speed:0,atk:0,stun:true,dmg:100,sink:70},pr:{type:'none'},
 img:[{k:'pvz_vine',size:'64×200',prompt:'a green thorny vine tendril curving upward like a kelp, '+ST}],
 on(e,f,p){const vs=[...Array(6)].map((_,i)=>e.add(f.s.add.image(f.sp.x+(i-2.5)*f.W*f.S*.14,f.sp.y+f.H*f.S/2,'pvz_vine').setOrigin(.5,1).setDepth(f.sp.depth+2).setScale(0).setAngle(rnd(-25,25)).setFlipX(i%2==1)));
  e.tw({targets:vs,scale:f.H*f.S*.9/120,duration:350,ease:'Back.out',delay:(a,b,c,i)=>i*60});
  e.tk=(t,dt,m)=>{m.dy+=p.sink*Math.min(1,(t-e.t0)/500);};}}
};
return {init,zap,attach:(s,sp,o)=>new Fx(s,sp,o),shoot,recoil,FX,list:()=>Object.entries(FX)};
})();

export default PVZStatusEffects;
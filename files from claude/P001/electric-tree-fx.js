/* electric-tree-fx.js — شرار + شحنات + أقواس كهربائية حول كرة شجرة البرق (P001)، فوق sprite الذي ينتجه RIG.make.
   الجذع والصورة لا يُلمسان: هذا الملف يرسم طبقة منفصلة فقط. دوران الكرة نفسه يأتي من pvz-rig.json (الجزء orb).
   الاستخدام (Phaser 3.90):
     const R = RIG.make(scene,'p001',src,DEF);  R.sprite.setPosition(x,y);
     const fx = ElectricTreeFX.attach(scene, R.sprite, {srcW:292, srcH:370, pad:8,
                 orb:{x:151.5,y:128.7,r:42}, ring:{x:150,y:132,rx:55,ry:78}});   // إحداثيات الصورة الأصلية (anchors.weapon = مركز الكرة)
     fx.setCharge(0..1)  // 0 خمول ، 1 شحن الهجوم (يزيد الشرر والأقواس)
     fx.flash()          // لحظة الإطلاق: موجة صدمة + شرر
     fx.worldPoint(x,y)  // موضع نقطة من الصورة بالعالم (مثلا لإطلاق المقذوف من anchors.weapon)
     fx.destroy() */
const ElectricTreeFX=(()=>{
const ADD=Phaser.BlendModes.ADD;
function tex(scene,key,size,stops){if(scene.textures.exists(key))return;const t=scene.textures.createCanvas(key,size,size),c=t.getContext(),r=size/2,g=c.createRadialGradient(r,r,0,r,r,r);
  stops.forEach(s=>g.addColorStop(s[0],s[1]));c.fillStyle=g;c.fillRect(0,0,size,size);t.refresh();}
function attach(scene,sprite,cfg){
  const {srcW,srcH,pad=8,orb,ring}=cfg,tw=srcW+pad*2,th=srcH+pad*2;
  tex(scene,'etfx-spark',16,[[0,'rgba(255,255,255,1)'],[.4,'rgba(150,220,255,.8)'],[1,'rgba(80,170,255,0)']]);
  const wp=(x,y)=>({x:sprite.x+(x+pad-tw/2)*sprite.scaleX*(sprite.flipX?-1:1),y:sprite.y+(y+pad-th/2)*sprite.scaleY});
  const sc=()=>Math.abs(sprite.scaleX);
  const arcs=scene.add.graphics().setBlendMode(ADD).setDepth(sprite.depth+1),dots=scene.add.graphics().setBlendMode(ADD).setDepth(sprite.depth+1);
  const em=scene.add.particles(0,0,'etfx-spark',{angle:{min:0,max:360},speed:{min:25,max:110},lifespan:{min:350,max:800},scale:{start:.9,end:0},alpha:{start:1,end:0},
    gravityY:50,blendMode:'ADD',tint:[0xffffff,0x9fe3ff,0x4db3ff],frequency:70,quantity:1,emitZone:{type:'edge',source:new Phaser.Geom.Circle(0,0,orb.r),quantity:48}}).setDepth(sprite.depth+1);
  const S={c:0,arcT:0,dots:[0,1,2,3].map(i=>({a:i*1.57,w:(i%2?-1:1)*(.0016+i*.0004),off:i*3}))};
  const bolt=(g,x1,y1,x2,y2,n,j)=>{const pts=[{x:x1,y:y1}],dx=x2-x1,dy=y2-y1,L=Math.hypot(dx,dy)||1,nx=-dy/L,ny=dx/L;
    for(let i=1;i<n;i++){const t=i/n,r=(Math.random()-.5)*j;pts.push({x:x1+dx*t+nx*r,y:y1+dy*t+ny*r});}pts.push({x:x2,y:y2});
    [[6,.22,0x4db3ff],[2,.95,0xffffff]].forEach(([w,a,col])=>{g.lineStyle(w,col,a).beginPath().moveTo(pts[0].x,pts[0].y);pts.slice(1).forEach(p=>g.lineTo(p.x,p.y));g.strokePath();});};
  const drawArcs=()=>{arcs.clear();const s=sc(),o=wp(orb.x,orb.y),e=wp(ring.x,ring.y),n=2+Math.floor(3*S.c+Math.random()*2),r0=orb.r*s*(1+.28*S.c);
    for(let i=0;i<n;i++){const a=Math.random()*6.283,b=a+(Math.random()-.5)*.5;
      bolt(arcs,o.x+Math.cos(a)*r0,o.y+Math.sin(a)*r0,e.x+Math.cos(b)*ring.rx*s,e.y+Math.sin(b)*ring.ry*s,7,16*s);}};
  const upd=(t,dt)=>{if(!sprite.scene){return;}const s=sc(),c=S.c,sp=1+3*c,o=wp(orb.x,orb.y);
    S.arcT-=dt;if(S.arcT<=0){S.arcT=110-70*c+Math.random()*60;drawArcs();}
    em.setPosition(o.x,o.y);em.setFrequency(Math.max(14,70-c*56),1);em.setScale(s);
    dots.clear();S.dots.forEach(d=>{d.a+=d.w*dt*sp;for(let j=0;j<8;j++){const an=d.a-j*.1*Math.sign(d.w),r=(orb.r+9+d.off)*s;
      dots.fillStyle(0xc4efff,(1-j/8)*.9).fillCircle(o.x+Math.cos(an)*r,o.y+Math.sin(an)*r*.95,(3.2-j*.3)*(1+c*.5)*Math.max(.6,s));}});};
  scene.events.on('update',upd);
  const api={setCharge(c){S.c=Math.max(0,Math.min(1,c));return api;},worldPoint:wp,
    flash(){const o=wp(orb.x,orb.y),s=sc(),g=scene.add.graphics().setBlendMode(ADD).setDepth(sprite.depth+2);
      scene.tweens.addCounter({from:0,to:1,duration:320,onUpdate:t=>{const v=t.getValue();g.clear().lineStyle(5*(1-v)+1,0xbfeaff,1-v).strokeCircle(o.x,o.y,(orb.r+v*90)*s);},onComplete:()=>g.destroy()});
      const b=scene.add.particles(o.x,o.y,'etfx-spark',{speed:{min:90,max:280},angle:{min:0,max:360},lifespan:500,scale:{start:1.5,end:0},blendMode:'ADD',emitting:false}).setDepth(sprite.depth+2);
      b.explode(26);scene.time.delayedCall(700,()=>b.destroy());return api;},
    destroy(){scene.events.off('update',upd);arcs.destroy();dots.destroy();em.destroy();}};
  sprite.once('destroy',api.destroy);return api;
}
return {attach};
})();
if(typeof window!=='undefined')window.ElectricTreeFX=ElectricTreeFX;
if(typeof module!=='undefined'&&module.exports)module.exports=ElectricTreeFX;

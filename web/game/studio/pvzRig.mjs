/* ===== PVZ Rig — تحريك أي شخصية من صورة واحدة (قصّ + مفاصل + عجلات + مثقب لولبي) =====
 الفكرة: الصورة الأصلية تبقى هي المصدر، وفي كل إطار تُرسم نسخة جديدة على canvas
 (جسم يهتز + أجزاء مقصوصة تتحرك حول مفاصلها + عجلات تدور + مثقب لولبي) وتُعرض كأنها صورة الوحش.
 لذلك تعمل مع PVZ.attach و كل التأثيرات (تجميد، حرق...) دون أي تعديل في pvz-effects.js.

 الاستخدام (في create()):
   PVZ.init(this);
   const R = RIG.make(this, 'monster3', img, DEF);   // img = كائن Image محمّل ، DEF = وصف الحركة (انظر الأسفل)
   R.sprite.setPosition(x,y).setScale(1.15).setFlipX(true);   // هذا هو الـ sprite الذي تستخدمه كالمعتاد
   const fx = PVZ.attach(this, R.sprite, {head:[-103,-78]});
   R.link(fx);        // يربط السرعة بالتأثيرات: التجميد/الدوخة يوقفان المشية تلقائيا (fx.stats.speed)
   R.play(1.4);       // سرعة المشية (1 = عادي) ،  R.play(0) = وقوف
   R.pose(0.3);       // تجميد عند لحظة معينة من الدورة (0..1)

 وصف DEF (كل الإحداثيات بإحداثيات الصورة الأصلية بالبكسل):
   { freq: 1.5,                       // عدد دورات المشية في الثانية
     pad: 8,                          // هامش شفاف حول الصورة كي لا يُقصّ الاهتزاز
     root: { pivot:[x,y], y:..., rot:..., sx:..., sy:... },    // حركة الجسم كله (ارتداد/ميلان/تمدد) — pivot = نقطة القدمين
     parts: [ ... ] }

 القنوات (x,y,rot بالدرجات,sx,sy): رقم ثابت أو دالة c=>قيمة حيث c = موضع الدورة (0..1، يزيد باستمرار).
   مساعدات:  RIG.S(سعة,تردد,طور,إزاحة) جيب  |  RIG.B(...) ارتداد |PIVOT  RIG.P(...) نبضة موجبة فقط
   التردد يجب أن يكون عددا صحيحا كي تتكرر الحركة بلا قفزة عند نهاية الدورة.

 أنواع الأجزاء (parts):
   1) قصّ ومفصل (الافتراضي):  {id, poly:[[x,y]..], pivot:[x,y], parent:'root'|id, cut:true|false, x,y,rot,sx,sy}
        poly = المنطقة المقصوصة من الصورة ، pivot = المفصل ، cut:true تُمحى المنطقة من الجسم الثابت (للأجزاء ذات الحركة الكبيرة كالساق)
        cut:false (الافتراضي) تُرسم النسخة فوق الأصل — مناسب للحركة الصغيرة (≤2px) كالرأس والذراع.
   2) عجلة:  {type:'wheel', c:[x,y] (مركز المحور), rx, ry, tilt:درجات ميل القطع, turns:لفات لكل دورة مشية}
        تدور المحتويات داخل قطع ناقص (بمنظور صحيح) — اجعل القطع داخل إطار العجلة كي يبقى الإطار والحد ثابتين.
   3) مثقب لولبي:  {type:'screw', axis:[[x0,y0],[x1,y1]] (من القاعدة للرأس), knots:[u..] مواضع اللفّات على المحور (بالبكسل من القاعدة)
        مع عقدة وهمية قبل الأولى, profile:[[u,نصف_القطر]..], win:[[x,y]..] نافذة التحريك, rate: لفّات لكل دورة, + قنوات x,y,rot اهتزاز}
        تنزلق اللفّات على جسم المخروط مع الحفاظ على شكله (تطبيع نصف القطر) فيبدو أنه يدور. */
const RIG=(()=>{
const TAU=Math.PI*2,D2R=Math.PI/180;
const S=(a,f=1,p=0,o=0)=>c=>o+a*Math.sin(TAU*(f*c+p));
const B=(a,f=1,p=0,o=0)=>c=>o+a*Math.abs(Math.sin(Math.PI*(f*c+p)));
const P=(a,f=1,p=0,o=0)=>c=>o+a*Math.max(0,Math.sin(TAU*(f*c+p)));
const ch=(v,c,d=0)=>v==null?d:typeof v==='function'?v(c):v;
const mk=(w,h)=>{const c=document.createElement('canvas');c.width=Math.max(1,Math.ceil(w));c.height=Math.max(1,Math.ceil(h));return c;};
const path=(x,Q,dx=0,dy=0)=>{x.beginPath();Q.forEach((q,i)=>x[i?'lineTo':'moveTo'](q[0]-dx,q[1]-dy));x.closePath();};
const bbox=(Q,m=3)=>{const xs=Q.map(q=>q[0]),ys=Q.map(q=>q[1]),x=Math.floor(Math.min(...xs))-m,y=Math.floor(Math.min(...ys))-m;
  return {x,y,w:Math.ceil(Math.max(...xs))+m-x,h:Math.ceil(Math.max(...ys))+m-y};};
// قناع المنطقة موسّع بمقدار بكسل (يمنع ظهور خط رفيع بين الجزء المقصوص والجسم)
const mask=(Q,bb)=>{const c=mk(bb.w,bb.h),x=c.getContext('2d');path(x,Q,bb.x,bb.y);x.fillStyle=x.strokeStyle='#000';x.lineWidth=2;x.lineJoin='round';x.fill();x.stroke();return c;};

class Rig{
  constructor(img,def){
    this.def=def;this.w=img.width;this.h=img.height;this.pad=def.pad==null?8:def.pad;
    this.freq=def.freq||1.5;this.stride=def.stride||34;this.loop=def.loop!==false;this.stateId=def.stateId||"walk";this.c=0;this.timeScale=1;
    this.src=mk(this.w,this.h);this.src.getContext('2d').drawImage(img,0,0);
    this.cv=mk(this.w+this.pad*2,this.h+this.pad*2);this.x=this.cv.getContext('2d');
    this.base=mk(this.w,this.h);this.bx=this.base.getContext('2d');
    this.root={id:'root',pivot:[this.w/2,this.h],...(def.root||{})};
    this.parts=(def.parts||[]).map((p,i)=>({id:'p'+i,...p}));
    this.by={root:this.root};this.parts.forEach(p=>this.by[p.id]=p);
    this.parts.forEach(p=>{
      if(p.type==='screw'){p.cut=true;p.poly=p.win;p.bb=bbox(p.win,3);p.mk=mask(p.win,p.bb);p.out=mk(p.bb.w,p.bb.h);p.ox=p.out.getContext('2d');p.id_=p.ox.createImageData(p.bb.w,p.bb.h);
        if(!this.px)this.px=this.src.getContext('2d').getImageData(0,0,this.w,this.h).data;
        const pf=p.profile,u0=pf[0][0],u1=pf[pf.length-1][0];p.lut=[];for(let i=0,n=Math.ceil((u1-u0)*4)+1;i<n;i++){const u=u0+i/4;let j=0;while(j<pf.length-2&&u>pf[j+1][0])j++;
          const t=Math.min(1,Math.max(0,(u-pf[j][0])/(pf[j+1][0]-pf[j][0])));p.lut.push(Math.max(2,pf[j][1]+t*(pf[j+1][1]-pf[j][1])));}p.u0=u0;}
      else if(p.type==='wheel'){}
      else{p.bb=bbox(p.poly,3);p.mk=mask(p.poly,p.bb);p.pc=mk(p.bb.w,p.bb.h);}
    });
    this.draw(0);
  }
  step(dt){
    if(!this.loop&&this.c>=1)return;
    const next=this.c+dt*this.freq*this.timeScale;
    this.c=this.loop?next:Math.min(1,next);
  }
  setDefinition(def){
    if(!def||!Array.isArray(def.parts)||def.parts.length!==this.parts.length)throw new TypeError("Cutout animation rig structure changed.");
    const incoming=new Map(def.parts.map(part=>[part.id,part]));
    for(const part of this.parts){
      const next=incoming.get(part.id);
      if(!next||next.type!==part.type||(next.parent||"root")!==(part.parent||"root"))throw new TypeError("Cutout animation part structure changed at "+part.id+".");
    }
    this.def=def;
    this.freq=Number(def.freq)||this.freq;
    this.stride=Number(def.stride)||this.stride;
    this.loop=def.loop!==false;
    this.stateId=def.stateId||"";
    const rootPivot=this.root.pivot;this.root={id:"root",pivot:rootPivot};this.by.root=this.root;
    for(const key of ["x","y","rot","sx","sy"])if(def.root?.[key]!==undefined)this.root[key]=def.root[key];
    for(const part of this.parts){
      const next=incoming.get(part.id);
      for(const key of ["x","y","rot","sx","sy"]){
        if(next[key]===undefined)delete part[key];else part[key]=next[key];
      }
      if(part.type==="wheel")part.turns=Number(next.turns)||0;
      else if(part.type==="screw"){part.rate=Number(next.rate)||0;part.dir=Number(next.dir)||1;}
    }
    this.c=0;
    this.draw(0);
    return this;
  }
  apply(x,p,c){const q=p===this.root?null:this.by[p.parent||'root'];if(q)this.apply(x,q,c);
    const v=p.pivot||[0,0];x.translate(v[0]+ch(p.x,c),v[1]+ch(p.y,c));x.rotate(ch(p.rot,c)*D2R);x.scale(ch(p.sx,c,1),ch(p.sy,c,1));x.translate(-v[0],-v[1]);}
  draw(c=this.c){
    const x=this.x,bx=this.bx;x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,this.cv.width,this.cv.height);
    bx.globalCompositeOperation='source-over';bx.clearRect(0,0,this.w,this.h);bx.drawImage(this.src,0,0);
    bx.globalCompositeOperation='destination-out';bx.fillStyle='#000';this.parts.forEach(p=>{if(p.cut){path(bx,p.poly);bx.fill();}});bx.globalCompositeOperation='source-over';
    x.save();x.translate(this.pad,this.pad);
    x.save();this.apply(x,this.root,c);x.drawImage(this.base,0,0);x.restore();
    this.parts.forEach(p=>{x.save();this.apply(x,p,c);
      if(p.type==='wheel')this.wheel(x,p,c);else if(p.type==='screw')this.screw(x,p,c);else{
        const pc=p.pc.getContext('2d');pc.globalCompositeOperation='source-over';pc.clearRect(0,0,p.bb.w,p.bb.h);pc.drawImage(this.src,-p.bb.x,-p.bb.y);
        pc.globalCompositeOperation='destination-in';pc.drawImage(p.mk,0,0);x.drawImage(p.pc,p.bb.x,p.bb.y);}
      x.restore();});
    x.restore();
  }
  // عجلة: دوران المحتوى داخل القطع الناقص في "فضاء الدائرة" ليبقى المنظور صحيحا
  wheel(x,p,c){const [cx,cy]=p.c,t=(p.tilt||0)*D2R;x.beginPath();x.ellipse(cx,cy,p.rx,p.ry,t,0,TAU);x.clip();
    x.translate(cx,cy);x.rotate(t);x.scale(p.rx,p.ry);x.rotate(TAU*p.turns*c);x.scale(1/p.rx,1/p.ry);x.rotate(-t);x.translate(-cx,-cy);x.drawImage(this.src,0,0);}
  // مثقب لولبي: انزلاق اللفّات على المحور مع تطبيع نصف القطر (يحفظ شكل المخروط) ، الحلقة مغلقة بلا قفزة
  screw(x,p,c){
    const [[ax,ay],[bx,by]]=p.axis,th=Math.atan2(by-ay,bx-ax),cs=Math.cos(th),sn=Math.sin(th),K=p.knots,n=K.length,
      ph=(((c*p.rate*(p.dir||1))%1)+1)%1,d=K.map((k,i)=>i<n-1?k+ph*(K[i+1]-K[i]):k),shift=K[2]-K[1],
      R=u=>p.lut[Math.min(p.lut.length-1,Math.max(0,Math.round((u-p.u0)*4)))],
      W=this.w,H=this.h,px=this.px,o=p.id_.data,bb=p.bb;
    for(let j=0;j<bb.h;j++)for(let i=0;i<bb.w;i++){
      const o4=(j*bb.w+i)*4,dx=bb.x+i+.5-ax,dy=bb.y+j+.5-ay,u=dx*cs+dy*sn,v=-dx*sn+dy*cs;
      o[o4+3]=0;if(u<d[0]||u>=d[n-1])continue;
      let k=0;while(k<n-2&&u>=d[k+1])k++;
      let us=K[k]+(u-d[k])/(d[k+1]-d[k])*(K[k+1]-K[k]);if(us<K[1])us+=shift;
      const vs=v*R(us)/R(u),sx=ax+us*cs-vs*sn-.5,sy=ay+us*sn+vs*cs-.5,x0=Math.floor(sx),y0=Math.floor(sy),fx=sx-x0,fy=sy-y0;
      let A=0,r=0,g=0,b=0;
      for(let q=0;q<4;q++){const xx=x0+(q&1),yy=y0+(q>>1);if(xx<0||yy<0||xx>=W||yy>=H)continue;
        const w=((q&1)?fx:1-fx)*((q>>1)?fy:1-fy),i4=(yy*W+xx)*4,a=px[i4+3]*w;A+=a;r+=px[i4]*a;g+=px[i4+1]*a;b+=px[i4+2]*a;}
      if(A>0){o[o4]=r/A;o[o4+1]=g/A;o[o4+2]=b/A;o[o4+3]=A;}
    }
    p.ox.putImageData(p.id_,0,0);p.ox.globalCompositeOperation='destination-in';p.ox.drawImage(p.mk,0,0);p.ox.globalCompositeOperation='source-over';
    x.drawImage(p.out,bb.x,bb.y);
  }
}

// ---------- ربط Phaser ----------
function make(scene,key,img,def){
  // img can be: an Image/canvas, or the KEY of a texture loaded with this.load.image(...) (use a different key from `key`)
  if(typeof img==='string'){if(!scene.textures.exists(img))throw new Error('RIG.make: texture "'+img+'" is not loaded');img=scene.textures.get(img).getSourceImage();}
  const rig=new Rig(img,def);
  if(scene.textures.exists(key))scene.textures.remove(key);
  const tex=scene.textures.createCanvas(key,rig.cv.width,rig.cv.height),sprite=scene.add.image(0,0,key);
  let disposed=false;
  const cleanup=()=>{
    if(disposed)return;
    disposed=true;
    scene.events.off('update',up);
    scene.events.off('shutdown',onSceneShutdown);
    if(scene.textures.exists(key))scene.textures.remove(key);
  };
  const onSpriteDestroy=()=>cleanup();
  const onSceneShutdown=()=>R.destroy();
  let completionHandler=null,completionFired=false,completionHoldMs=0;
  const R={rig,sprite,tex,fx:null,
    get state(){return rig.stateId;},
    get completed(){return !rig.loop&&rig.c>=1;},
    link(fx){R.fx=fx;return R;},
    onComplete(handler){completionHandler=typeof handler==="function"?handler:null;return R;},
    setDefinition(next){rig.setDefinition(next);completionFired=false;completionHoldMs=0;R.refresh();return R;},
    play(s=1){rig.timeScale=s;return R;},
    restart(){rig.c=0;completionFired=false;completionHoldMs=0;rig.draw(0);R.refresh();return R;},
    pose(c){rig.timeScale=0;rig.c=rig.loop?c:Math.max(0,Math.min(1,c));return R;},
    // px/second the GAME should move the sprite so the feet do not slide (uses def.stride = pixels per walk cycle, in source-image px)
    groundSpeed(){const st=R.fx&&R.fx.stats,k=st?(st.stunned?0:st.speed):1;return rig.stride*rig.freq*rig.timeScale*k*Math.abs(sprite.scaleX);},
    destroy(){
      if(disposed)return;
      // Destroy the display object while its Scene is still alive; Scene shutdown
      // runs this hook before Phaser tears down the DisplayList.
      if(sprite.scene)sprite.destroy();
      cleanup();
    },
    refresh(){if(disposed||!scene.sys?.isActive())return;tex.context.clearRect(0,0,rig.cv.width,rig.cv.height);tex.context.drawImage(rig.cv,0,0);tex.refresh();
      const fx=R.fx;if(fx&&fx.f&&fx.f.size){const st=scene.textures.get(fx.sil);if(st){const cv=st.getSourceImage(),g=cv.getContext('2d');
        g.globalCompositeOperation='source-over';g.clearRect(0,0,cv.width,cv.height);g.drawImage(rig.cv,0,0);
        g.globalCompositeOperation='source-in';g.fillStyle='#fff';g.fillRect(0,0,cv.width,cv.height);g.globalCompositeOperation='source-over';st.refresh();}}}};
  const up=(t,dt)=>{
    if(disposed||!sprite.scene)return;
    const st=R.fx&&R.fx.stats,k=st?st.speed:1,ts=rig.timeScale;
    rig.timeScale=ts*k;rig.step(dt/1000);rig.timeScale=ts;
    const completed=!rig.loop&&rig.c>=1&&!completionFired;
    if(completed){
      completionHoldMs+=Math.max(0,Number(dt)||0);
    }
    rig.draw();R.refresh();
    if(completed&&completionHoldMs>=120){
      completionFired=true;
      if(completionHandler)completionHandler(rig.stateId);
    }
  };
  scene.events.on('update',up);
  sprite.once('destroy',onSpriteDestroy);
  scene.events.once('shutdown',onSceneShutdown);
  R.refresh();return R;
}
return {Rig,make,S,B,P};
})();
export { RIG };

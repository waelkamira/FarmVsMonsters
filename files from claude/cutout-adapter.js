/* cutout-adapter.js — يحوّل ملفات الحزمة (pvz-rig.json + monster-def.json) إلى وصف DEF الذي يفهمه pvz-rig.js
   لا eval ولا Function: كل المنحنيات أوصاف بيانات (sin / bounce / pulse / const / sum / keyframes).
   الاستخدام:
     const DEF = CutoutAdapter.toDef(rigJson, 'walk', monsterDefJson);
     const src = CutoutAdapter.cropSource(previewImage, monsterDefJson);   // يقتطع الصورة الأصلية من لوحة 512x512
     const R = RIG.make(scene, 'M003', src, DEF);
*/
const CutoutAdapter=(()=>{
const TAU=Math.PI*2;
const EASE={linear:t=>t,in:t=>t*t,out:t=>1-(1-t)*(1-t),inout:t=>t<.5?2*t*t:1-2*(1-t)*(1-t),stepped:t=>0};
function curve(d){
  if(typeof d==='number')return d;
  const f=d.fn,a=d.a??1,fr=d.f??1,p=d.p??0,o=d.o??0;
  switch(f){
    case 'const':return d.value;
    case 'sin':return c=>o+a*Math.sin(TAU*(fr*c+p));
    case 'bounce':return c=>o+a*Math.abs(Math.sin(Math.PI*(fr*c+p)));
    case 'pulse':return c=>o+a*Math.max(0,Math.sin(TAU*(fr*c+p)));
    case 'sum':{const T=d.terms.map(curve);return c=>T.reduce((s,t)=>s+(typeof t==='function'?t(c):t),0);}
    case 'keyframes':{const K=[...d.points].sort((x,y)=>x.t-y.t),ez=EASE[d.easing||'linear']||EASE.linear;
      return c=>{c=((c%1)+1)%1;let i=0;while(i<K.length-2&&c>=K[i+1].t)i++;const A=K[i],B=K[Math.min(i+1,K.length-1)];
        if(B.t===A.t)return A.v;const t=Math.min(1,Math.max(0,(c-A.t)/(B.t-A.t)));return A.v+(B.v-A.v)*ez(t);};}
    default:throw new Error('unknown curve fn: '+f);
  }
}
const xy=o=>[o.x,o.y];
function toDef(rig,anim='walk'){
  if(rig.rigType!=='cutout-procedural')throw new Error('rigType must be cutout-procedural');
  const A=rig.animations[anim];if(!A)throw new Error('animation not found: '+anim);
  const T={};(A.tracks||[]).forEach(t=>{(T[t.target]=T[t.target]||{})[t.property]=curve(t.curve);});
  const ids=new Set(['root',...rig.parts.map(p=>p.id)]);
  (A.tracks||[]).forEach(t=>{if(!ids.has(t.target))throw new Error('track targets missing part: '+t.target);});
  rig.parts.forEach(p=>{if(p.parent&&!ids.has(p.parent))throw new Error('missing parent: '+p.parent);});
  const ch=(id)=>{const t=T[id]||{},o={};['x','y','rot','sx','sy'].forEach(k=>{if(t[k]!=null)o[k]=t[k];});return o;};
  const parts=rig.parts.map(p=>{
    const base={id:p.id,parent:p.parent||'root',...ch(p.id)},t=T[p.id]||{},dir=p.geometry&&p.geometry.rotationDirection||1;
    if(p.type==='sprite-part')return {...base,pivot:xy(p.pivot),poly:p.mask.polygon,cut:!!p.cutFromBody};
    if(p.type==='wheel'){const g=p.geometry;return {...base,type:'wheel',c:xy(p.center),rx:g.radiusX,ry:g.radiusY,tilt:g.tilt||0,turns:(t.turnsPerCycle??0)*dir};}
    if(p.type==='helical-cone'){const g=p.geometry;return {...base,type:'screw',pivot:xy(p.pivot),axis:[xy(p.axis.start),xy(p.axis.end)],
      knots:g.knots,profile:g.profile,win:g.window,rate:t.turnsPerCycle??0,dir};}
    throw new Error('unknown part type: '+p.type);
  });
  const rt=rig.root||{};
  return {freq:1000/A.durationMs,pad:rig.pad??8,root:{pivot:xy(rt.pivot),...ch('root')},parts};
}
// يقتطع الصورة الأصلية (مثلا 327x253) من لوحة المعاينة 512x512 حسب الإزاحة المسجلة في monster-def.json
function cropSource(img,def){const s=def.sourceImage,c=document.createElement('canvas');c.width=s.width;c.height=s.height;
  c.getContext('2d').drawImage(img,s.offsetX,s.offsetY,s.width,s.height,0,0,s.width,s.height);return c;}
return {toDef,cropSource,curve};
})();
if(typeof window!=='undefined')window.CutoutAdapter=CutoutAdapter;
if(typeof module!=='undefined'&&module.exports)module.exports=CutoutAdapter;

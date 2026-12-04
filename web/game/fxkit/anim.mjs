// Original FX Studio motion mathematics. Phaser-independent.
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const EASE = {
  lin: (t) => t, out: (t) => 1 - (1 - t) * (1 - t), in: (t) => t * t,
  inout: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
};
export const NEUTRAL = { x: 0, y: 0, r: 0, sx: 1, sy: 1 };
export function sampleKeys(keys, t) {
  t = clamp(t, 0, 1);
  if (t <= keys[0].t) return { ...NEUTRAL, ...keys[0] };
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1], b = keys[i];
    if (t <= b.t) {
      const k = EASE[b.e || "inout"]((t - a.t) / (b.t - a.t || 1)), A = { ...NEUTRAL, ...a }, B = { ...NEUTRAL, ...b };
      return { x: lerp(A.x, B.x, k), y: lerp(A.y, B.y, k), r: lerp(A.r, B.r, k), sx: lerp(A.sx, B.sx, k), sy: lerp(A.sy, B.sy, k) };
    }
  }
  return { ...NEUTRAL, ...keys[keys.length - 1] };
}
export function scalePose(o, power) {
  return { x: o.x * power, y: o.y * power, r: o.r * power, sx: 1 + (o.sx - 1) * power, sy: 1 + (o.sy - 1) * power };
}
export function moveOffsets(m, phase, amp = 1) {
  const s = Math.sin(phase), c = Math.sin(phase * 2), a = Math.abs(s), j = (m.shake || 0) * 0.01 * amp;
  return { x: Math.sin(phase * 11.7) * j, y: -a * m.bob * amp + Math.cos(phase * 13.1) * j, r: (m.lean || 0) * Math.min(1, amp * 1.5) + s * m.tilt * amp, sx: 1 + c * m.squash * amp - (m.stretch || 0) * 0.5 * a * amp, sy: 1 - c * m.squash * amp + (m.stretch || 0) * a * amp };
}
const K = (t, o) => ({ t, ...o });
export const ATTACK = {
  lob:{dur:900,fireAt:.40,keys:[K(0,{}),K(.22,{x:-.03,r:-8,sx:.96,sy:1.05}),K(.38,{x:-.05,r:-12,sx:.93,sy:1.08}),K(.46,{x:.03,r:6,sx:1.07,sy:.93,e:"out"}),K(.60,{x:-.04,r:-4,sx:.97,sy:1.03}),K(.82,{x:.01,r:1}),K(1,{})]},
  shoot:{dur:700,fireAt:.30,keys:[K(0,{}),K(.20,{x:-.025,r:-6,sx:.96,sy:1.04}),K(.30,{x:.02,r:4,sx:1.06,sy:.94,e:"out"}),K(.46,{x:-.06,r:-7,sx:.95,sy:1.05}),K(.75,{x:.01,r:1}),K(1,{})]},
  thrust:{dur:750,fireAt:.40,keys:[K(0,{}),K(.25,{x:-.04,r:-5}),K(.40,{x:.09,r:4,sx:1.04,sy:.97,e:"out"}),K(.60,{x:.05,r:2}),K(1,{})]},
  whip:{dur:800,fireAt:.45,keys:[K(0,{}),K(.30,{x:-.03,r:-10,sx:.97,sy:1.04}),K(.45,{x:.05,r:14,sx:1.08,sy:.95,e:"out"}),K(.70,{x:.01,r:2}),K(1,{})]},
  swing:{dur:700,fireAt:.40,keys:[K(0,{}),K(.25,{x:-.03,r:-9}),K(.40,{x:.05,r:12,sx:1.05,sy:.96,e:"out"}),K(.65,{x:.02,r:3}),K(1,{})]},
  smash:{dur:1100,fireAt:.50,keys:[K(0,{}),K(.35,{x:-.02,y:-.025,r:-7,sx:.97,sy:1.04}),K(.50,{x:.03,y:.01,r:8,sx:1.06,sy:.93,e:"in"}),K(.65,{x:.02,y:0,r:3}),K(1,{})]},
  ram:{dur:1000,fireAt:.45,dash:true,keys:[K(0,{}),K(.25,{x:-.06,r:-2,sx:.97}),K(.45,{x:.30,r:2,sx:1.03,e:"in"}),K(.58,{x:.28,r:0}),K(1,{})]}
};
export const HIT_KEYS=[K(0,{}),K(.25,{x:-.04,r:-4,sx:.95,sy:1.05,e:"out"}),K(1,{})];
export const DIE_KEYS=[K(0,{}),K(1,{x:-.05,y:.08,r:80,sx:1,sy:.9,e:"in"})];
export class Spring {
  constructor(k=180,c=14){this.x=0;this.v=0;this.k=k;this.c=c;}
  kick(amp){this.v+=amp*this.c;}
  step(dt){const s=Math.min(dt,50)/1000;this.v+=(-this.k*this.x-this.c*this.v)*s;this.x+=this.v*s;}
}
export function texToWorld(cfg,st,tx,ty){
 const o=st.off||NEUTRAL,S=st.scale,px=(tx-cfg.pivot.x*cfg.width)*S*o.sx,py=(ty-cfg.height)*S*o.sy,a=o.r*Math.PI/180,cos=Math.cos(a),sin=Math.sin(a);
 const lx=o.x*cfg.height*S+(px*cos-py*sin),ly=o.y*cfg.height*S+(px*sin+py*cos);
 return {x:st.x+lx*st.dir,y:st.y+ly};
}
export const normToWorld=(cfg,st,nx,ny)=>texToWorld(cfg,st,nx*cfg.width,ny*cfg.height);
export function worldToNorm(cfg,st,x,y){const lx=(x-st.x)*st.dir,ly=y-st.y,S=st.scale;return{x:(lx/S+cfg.pivot.x*cfg.width)/cfg.width,y:(ly/S+cfg.height)/cfg.height};}
export const muzzleWorld=(cfg,st)=>texToWorld(cfg,st,cfg.muzzle.x,cfg.muzzle.y);
export function projectileAt(p,t){t=clamp(t,0,1);return{x:lerp(p.sx,p.tx,t),y:lerp(p.sy,p.ty,t)-p.arc*4*t*(1-t),rot:Math.atan2(p.ty-p.sy-p.arc*4*(1-2*t),p.tx-p.sx)};}

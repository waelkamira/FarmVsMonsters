const DEFINITIONS = Object.freeze({
  freeze:{priority:50,stack:"refresh",blocksMovement:true,blocksAttack:true},
  burn:{priority:30,stack:"refresh",blocksMovement:false,blocksAttack:false},
  poison:{priority:20,stack:"refresh",blocksMovement:false,blocksAttack:false},
  shock:{priority:40,stack:"refresh",blocksMovement:true,blocksAttack:true},
  slow:{priority:10,stack:"strongest",blocksMovement:false,blocksAttack:false}
});
const finite=(value,fallback=0)=>Number.isFinite(Number(value))?Number(value):fallback;
function normalizeEffect(type,input={}) {
  const definition=DEFINITIONS[type];
  if(!definition) throw new RangeError("Unknown character status effect: "+type);
  const durationMs=Math.max(0,finite(input.durationMs,0));
  const intensity=Math.max(0,Math.min(10,finite(input.intensity,1)));
  const tickMs=Math.max(50,finite(input.tickMs,1000));
  const damagePerTick=Math.max(0,finite(input.damagePerTick,0));
  return {type,priority:definition.priority,remainingMs:durationMs,durationMs,intensity,tickMs,tickRemainingMs:tickMs,damagePerTick,source:input.source||"",...definition};
}
/**
 * Data-only status effect controller. It never mutates HP or renders particles;
 * consumers receive deterministic damage/effect events and decide how to apply them.
 */
export function createCharacterStatusEffects(options={}) {
  const active=new Map();
  const onEvent=typeof options.onEvent==="function"?options.onEvent:null;
  const emit=(event)=>{onEvent?.(Object.freeze(event));};
  function snapshot() {
    return [...active.values()].sort((a,b)=>b.priority-a.priority).map((item)=>Object.freeze({...item}));
  }
  return {
    apply(type,input={}) {
      const next=normalizeEffect(type,input),previous=active.get(type);
      if(previous&&next.stack==="strongest") {
        next.intensity=Math.max(previous.intensity,next.intensity);
        next.remainingMs=Math.max(previous.remainingMs,next.remainingMs);
        next.damagePerTick=Math.max(previous.damagePerTick,next.damagePerTick);
      }
      active.set(type,next);
      if(type==="burn"&&active.has("freeze")) {
        active.delete("freeze");
        emit({type:"removed",effect:"freeze",reason:"melted_by_burn"});
      }
      emit({type:"applied",effect:type,remainingMs:next.remainingMs,intensity:next.intensity});
      return snapshot();
    },
    remove(type,reason="cleansed") {
      if(!active.has(type)) return false;
      active.delete(type);emit({type:"removed",effect:type,reason});return true;
    },
    clear(reason="cleared") { for(const type of [...active.keys()]) this.remove(type,reason); },
    update(deltaMs) {
      const delta=Math.max(0,Math.min(10000,finite(deltaMs,0))),events=[];
      for(const effect of [...active.values()]) {
        const activeDelta=Math.min(delta,effect.remainingMs);
        if(effect.damagePerTick>0&&activeDelta>0) {
          effect.tickRemainingMs-=activeDelta;
          while(effect.tickRemainingMs<=0) {
            const event={type:"damage",effect:effect.type,amount:effect.damagePerTick*effect.intensity,source:effect.source};
            events.push(event);emit(event);effect.tickRemainingMs+=effect.tickMs;
          }
        }
        effect.remainingMs=Math.max(0,effect.remainingMs-delta);
        if(effect.remainingMs<=0) this.remove(effect.type,"expired");
      }
      return Object.freeze({events:Object.freeze(events),effects:snapshot(),movementMultiplier:this.getMovementMultiplier(),isMovementBlocked:this.isMovementBlocked(),isAttackBlocked:this.isAttackBlocked()});
    },
    getMovementMultiplier() {
      if(this.isMovementBlocked()) return 0;
      return [...active.values()].filter((item)=>item.type==="slow").reduce((value,item)=>value*Math.max(0.1,1-0.15*item.intensity),1);
    },
    isMovementBlocked() { return [...active.values()].some((item)=>item.blocksMovement); },
    isAttackBlocked() { return [...active.values()].some((item)=>item.blocksAttack); },
    getVisualState() { return snapshot().map(({type,intensity,remainingMs,priority})=>({type,intensity,remainingMs,priority})); },
    has(type) { return active.has(type); },
    get effects() { return snapshot(); }
  };
}
export const CHARACTER_STATUS_EFFECT_TYPES=Object.freeze(Object.keys(DEFINITIONS));

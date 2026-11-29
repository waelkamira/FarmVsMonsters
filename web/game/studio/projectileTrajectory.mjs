export function normalizeProjectilePathPoints(points) {
  if (!Array.isArray(points) || points.length < 2 || points.length > 18) {
    throw new RangeError("Projectile path must contain between 2 and 18 control points.");
  }
  const normalized = points.map((point, index) => {
    const progress = Number(point?.progress ?? point?.t);
    const x = Number(point?.x);
    const y = Number(point?.y);
    if (![progress, x, y].every(Number.isFinite) || progress < 0 || progress > 1 || Math.abs(x) > 1000 || Math.abs(y) > 1000) {
      throw new RangeError("Invalid projectile path control point.");
    }
    return { progress, x, y, id: String(point.id || "point-" + index) };
  }).sort((a, b) => a.progress - b.progress);
  if (normalized[0].progress !== 0 || normalized[normalized.length - 1].progress !== 1) {
    throw new RangeError("Projectile path must start at 0 and end at 1.");
  }
  for (let index = 1; index < normalized.length; index += 1) {
    if (normalized[index].progress - normalized[index - 1].progress < 0.001) {
      throw new RangeError("Projectile path points must have distinct progress positions.");
    }
  }
  return normalized.map(({progress, x, y}) => ({progress, x, y}));
}

function sampleControlPoints(points, progress) {
  const t = Math.min(1, Math.max(0, Number(progress) || 0));
  let right = points.findIndex(point => point.progress >= t);
  if (right <= 0) return { x: points[0].x, y: points[0].y };
  if (right < 0) return { x: points[points.length - 1].x, y: points[points.length - 1].y };
  const p0 = points[Math.max(0, right - 2)];
  const p1 = points[right - 1];
  const p2 = points[right];
  const p3 = points[Math.min(points.length - 1, right + 1)];
  const span = Math.max(0.000001, p2.progress - p1.progress);
  const u = Math.min(1, Math.max(0, (t - p1.progress) / span));
  const interpolate = key => {
    const m1 = ((p2[key] - p0[key]) / Math.max(0.000001, p2.progress - p0.progress)) * span;
    const m2 = ((p3[key] - p1[key]) / Math.max(0.000001, p3.progress - p1.progress)) * span;
    const u2 = u * u, u3 = u2 * u;
    return (2*u3-3*u2+1)*p1[key] + (u3-2*u2+u)*m1 + (-2*u3+3*u2)*p2[key] + (u3-u2)*m2;
  };
  return { x: interpolate("x"), y: interpolate("y") };
}

export function getProjectileHeadCorrection({progress=0,targetX=0,targetY=0,trajectoryEndX=0,trajectoryEndY=0}={}) {
  const t = Math.min(1, Math.max(0, Number(progress) || 0));
  const x = (Number(targetX) - Number(trajectoryEndX)) * t;
  const y = (Number(targetY) - Number(trajectoryEndY)) * t;
  return { x: Object.is(x, -0) ? 0 : x, y: Object.is(y, -0) ? 0 : y };
}

export function getProjectileTrajectoryOffset({type="arc",progress=0,height=0,curveX=0,curveY=110,targetX=0,targetY=0,points=null}={}) {
  const t=Math.min(1,Math.max(0,Number(progress)||0));
  const targetOffset={x:(Number(targetX)||0)*t,y:(Number(targetY)||0)*t};
  if (Array.isArray(points) && points.length >= 2) {
    const offset = sampleControlPoints(points, t);
    // Control-point coordinates are relative to the muzzle, so the first
    // authored point defines zero offset and can never move the launch origin.
    const origin = points[0] || { x: 0, y: 0 };
    return { x: targetOffset.x + offset.x - Number(origin.x || 0), y: targetOffset.y + offset.y - Number(origin.y || 0) + Math.sin(Math.PI*t)*(Number(height)||0) };
  }
  const bend=2*t*(1-t);
  if(type==="straight")return targetOffset;
  if(type==="sine")return {x:targetOffset.x,y:targetOffset.y+Math.sin(Math.PI*2*t)*(Number(height)||0)};
  if(type==="bezier")return {x:targetOffset.x+bend*(Number(curveX)||0),y:targetOffset.y+bend*(Number(curveY)||0)};
  return {x:targetOffset.x,y:targetOffset.y+Math.sin(Math.PI*t)*(Number(height)||0)};
}


/**
 * Resolve a projectile point in world coordinates. Studio preview and Phaser
 * runtime must use this same interpolation so authored offsets, target
 * correction, and the visible rotation all describe one path.
 */
export function getProjectileTrajectoryPoint({
  progress = 0,
  startX = 0,
  startY = 0,
  endX = 100,
  endY = 0,
  trajectory = {},
  correctionX = 0,
  correctionY = 0
} = {}) {
  const t = Math.min(1, Math.max(0, Number(progress) || 0));
  const offset = getProjectileTrajectoryOffset({ ...trajectory, progress: t });
  return {
    x: Number(startX) + (Number(endX) - Number(startX)) * t + offset.x + (Number(correctionX) || 0) * t,
    y: Number(startY) + (Number(endY) - Number(startY)) * t - offset.y + (Number(correctionY) || 0) * t
  };
}

/**
 * Resolve the projectile's world-space muzzle point from the same lane anchor
 * and pixel offsets in both Studio and the Phaser battle runtime.
 */
export function getProjectileLaunchPoint({ laneX = 0, laneY = 0, offsetX = 0, offsetY = 0 } = {}) {
  return {
    x: Number(laneX || 0) + Number(offsetX || 0),
    y: Number(laneY || 0) + Number(offsetY || 0)
  };
}


/**
 * Resolve the visual angle of a projectile from its actual trajectory tangent.
 * Angles are degrees; Phaser rotation is applied by the caller.
 */
export function getProjectileTrajectoryAngle({
  mode = "auto",
  progress = 0,
  fixedAngle = 0,
  directionOffset = 0,
  keyframes = [],
  trajectory = {},
  startX = 0,
  startY = 0,
  endX = 100,
  endY = 0,
  correctionX = 0,
  correctionY = 0
} = {}) {
  const t = Math.min(1, Math.max(0, Number(progress) || 0));
  const fixed = Number(fixedAngle) || 0;
  if (mode === "fixed") return fixed;
  if (mode === "keyframed") {
    const frames = Array.isArray(keyframes) && keyframes.length
      ? [...keyframes].filter(frame => Number.isFinite(Number(frame.progress)) && Number.isFinite(Number(frame.angle)))
          .sort((a, b) => a.progress - b.progress)
      : [];
    if (!frames.length) return fixed;
    if (t <= frames[0].progress) return Number(frames[0].angle) + (Number(directionOffset) || 0);
    if (t >= frames[frames.length - 1].progress) return Number(frames[frames.length - 1].angle) + (Number(directionOffset) || 0);
    const right = frames.findIndex(frame => frame.progress >= t);
    const a = frames[right - 1], b = frames[right];
    const span = Math.max(0.000001, Number(b.progress) - Number(a.progress));
    let delta = ((Number(b.angle) - Number(a.angle) + 540) % 360) - 180;
    return Number(a.angle) + delta * ((t - Number(a.progress)) / span) + (Number(directionOffset) || 0);
  }
  const sample = Math.min(1, Math.max(0.0001, t));
  const before = Math.max(0, sample - 0.001);
  const after = Math.min(1, sample + 0.001);
  const pointAt = p => getProjectileTrajectoryPoint({
    progress: p, startX, startY, endX, endY, trajectory, correctionX, correctionY
  });
  const a = pointAt(before), b = pointAt(after);
  const radians = Math.atan2(b.y - a.y, b.x - a.x);
  return radians * 180 / Math.PI + (Number(directionOffset) || 0);
}

/**
 * Decide whether Phaser should start a character state animation.
 * A completed non-looping clip stays on its current (final) frame until the
 * requested state changes or an explicit gameplay event restarts that clip.
 */
export function shouldPlayCharacterAnimation({
  currentState = "",
  resolvedState = "",
  currentAnimationKey = "",
  animationKey = "",
  currentPlaying = false,
  currentLoop = false,
  forceRestart = false
} = {}) {
  if (!animationKey || currentAnimationKey !== animationKey || currentState !== resolvedState) return true;
  if (forceRestart) return true;
  if (!currentPlaying && !currentLoop) return false;
  return !currentPlaying;
}

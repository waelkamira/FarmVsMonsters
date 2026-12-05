import { createCutoutRigDefinition } from "./cutoutPackageImporter.mjs";

export function approveCutoutAnimationProfile(profile, animationId, {
  reviewedAt,
  reviewerSessionId,
  auditId
} = {}) {
  if (!profile || typeof profile !== "object" || Array.isArray(profile)) {
    throw new TypeError("Cutout animation profile is required.");
  }
  if (typeof animationId !== "string" || !/^[a-z][a-z0-9-]{0,31}$/.test(animationId)) {
    throw new TypeError("Cutout animation ID is invalid.");
  }

  const available = Array.isArray(profile.availableAnimations) ? profile.availableAnimations : [];
  const reviewed = Array.isArray(profile.reviewedAnimations) ? profile.reviewedAnimations : [];
  const pending = Array.isArray(profile.needsReview) ? profile.needsReview : [];
  if (reviewed.includes(animationId) && !pending.includes(animationId)) {
    return { profile, alreadyReviewed: true, auditEntry: null };
  }
  if (!available.includes(animationId)) {
    const error = new RangeError("Cutout animation is not available in this rig.");
    error.code = "CUTOUT_ANIMATION_NOT_AVAILABLE";
    throw error;
  }
  if (!pending.includes(animationId)) {
    const error = new RangeError("Cutout animation is not pending review.");
    error.code = "CUTOUT_ANIMATION_NOT_PENDING";
    throw error;
  }
  if (!profile.rig?.animations?.[animationId]) {
    const error = new RangeError("Cutout animation has no rig definition.");
    error.code = "CUTOUT_ANIMATION_DEFINITION_MISSING";
    throw error;
  }
  if (typeof reviewedAt !== "string" || !Number.isFinite(Date.parse(reviewedAt))) {
    throw new TypeError("A valid animation review timestamp is required.");
  }
  if (typeof reviewerSessionId !== "string" || !/^[a-f0-9]{16}$/.test(reviewerSessionId)) {
    throw new TypeError("An authenticated Studio reviewer session fingerprint is required.");
  }
  if (typeof auditId !== "string" || auditId.length < 8 || auditId.length > 128) {
    throw new TypeError("An animation review audit ID is required.");
  }

  createCutoutRigDefinition(profile.rig, animationId, { locomotion: profile.locomotion || {} });

  const auditEntry = {
    id: auditId,
    animationId,
    action: "approved",
    reviewedAt: new Date(reviewedAt).toISOString(),
    reviewer: {
      type: "authenticated-studio-session",
      sessionId: reviewerSessionId
    },
    previewConfirmed: true,
    source: "studio-cutout-review-preview"
  };
  const reviewedSet = new Set([...reviewed, animationId]);
  const reviewedAnimations = available.filter((id) => reviewedSet.has(id));
  for (const id of reviewedSet) if (!reviewedAnimations.includes(id)) reviewedAnimations.push(id);

  return {
    alreadyReviewed: false,
    auditEntry,
    profile: {
      ...profile,
      reviewedAnimations,
      needsReview: pending.filter((id) => id !== animationId),
      animationReviewAudit: [
        ...(Array.isArray(profile.animationReviewAudit) ? profile.animationReviewAudit : []),
        auditEntry
      ]
    }
  };
}

import { createHash, randomUUID } from "node:crypto";
import { createCutoutRigDefinition } from "./cutoutPackageImporter.mjs";

export function getCutoutAnimationFingerprint(profile, animationId) {
  const definition = createCutoutRigDefinition(profile?.rig, animationId, { locomotion: profile?.locomotion || {} });
  return createHash("sha256").update(JSON.stringify({ sourceAnimation: profile?.rig?.animations?.[animationId] || null, definition, sourceImage: profile?.sourceImage || null })).digest("hex");
}

export function mergeCutoutAnimationReviewState(previousProfile, incomingProfile, {
  reviewedAt = new Date().toISOString(),
  packageVersion = ""
} = {}) {
  const incoming = incomingProfile && typeof incomingProfile === "object" ? incomingProfile : {};
  const available = Array.isArray(incoming.availableAnimations) ? incoming.availableAnimations : [];
  const incomingReviewed = Array.isArray(incoming.reviewedAnimations) ? incoming.reviewedAnimations : [];

  if (!previousProfile || typeof previousProfile !== "object") {
    const fingerprints = {};
    for (const id of incomingReviewed) {
      if (available.includes(id)) fingerprints[id] = getCutoutAnimationFingerprint(incoming, id);
    }
    return { ...incoming, animationReviewAudit: [], animationReviewFingerprints: fingerprints };
  }

  const previousReviewed = Array.isArray(previousProfile.reviewedAnimations) ? previousProfile.reviewedAnimations : [];
  const availableSet = new Set(available);
  const reviewedSet = new Set();
  const fingerprints = {};
  const invalidated = [];

  for (const id of previousReviewed) {
    if (!availableSet.has(id)) {
      invalidated.push({ animationId: id, reason: "animation-removed" });
      continue;
    }
    try {
      const previousFingerprint = previousProfile.animationReviewFingerprints?.[id] || getCutoutAnimationFingerprint(previousProfile, id);
      const nextFingerprint = getCutoutAnimationFingerprint(incoming, id);
      if (previousFingerprint === nextFingerprint) {
        reviewedSet.add(id);
        fingerprints[id] = nextFingerprint;
      } else if (id === "walk" && incomingReviewed.includes("walk")) {
        reviewedSet.add(id);
        fingerprints[id] = nextFingerprint;
      } else {
        invalidated.push({ animationId: id, reason: "animation-definition-changed" });
      }
    } catch {
      if (id === "walk" && incomingReviewed.includes("walk")) {
        reviewedSet.add(id);
        fingerprints[id] = getCutoutAnimationFingerprint(incoming, id);
      } else {
        invalidated.push({ animationId: id, reason: "animation-definition-unavailable" });
      }
    }
  }

  // Walk is the mandatory package baseline. The package validator requires it to be rig-backed.
  if (incomingReviewed.includes("walk") && availableSet.has("walk")) {
    reviewedSet.add("walk");
    fingerprints.walk = getCutoutAnimationFingerprint(incoming, "walk");
  }

  const reviewedAnimations = available.filter((id) => reviewedSet.has(id));
  const needsReviewSet = new Set(Array.isArray(incoming.needsReview) ? incoming.needsReview : []);
  for (const id of available) if (!reviewedSet.has(id)) needsReviewSet.add(id);
  for (const id of reviewedAnimations) needsReviewSet.delete(id);

  const animationReviewAudit = Array.isArray(previousProfile.animationReviewAudit) ? [...previousProfile.animationReviewAudit] : [];
  for (const item of invalidated) {
    animationReviewAudit.push({
      id: randomUUID(),
      animationId: item.animationId,
      action: "invalidated",
      reason: item.reason,
      reviewedAt: new Date(reviewedAt).toISOString(),
      reviewer: { type: "package-import", packageVersion },
      source: "cutout-package-reimport"
    });
  }

  return {
    ...incoming,
    reviewedAnimations,
    needsReview: [...needsReviewSet],
    animationReviewAudit,
    animationReviewFingerprints: fingerprints
  };
}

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

  const animationReviewFingerprints = {
    ...(profile.animationReviewFingerprints && typeof profile.animationReviewFingerprints === "object" ? profile.animationReviewFingerprints : {}),
    [animationId]: getCutoutAnimationFingerprint(profile, animationId)
  };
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
      animationReviewFingerprints,
      animationReviewAudit: [
        ...(Array.isArray(profile.animationReviewAudit) ? profile.animationReviewAudit : []),
        auditEntry
      ]
    }
  };
}

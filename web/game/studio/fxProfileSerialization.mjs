/**
 * Keep every authored FX setting in gameplay catalog responses.
 * Only the linked projectile path needs catalog-specific URL serialization.
 */
export function serializeFxProfileForCatalog(fxProfile, serializedProjectileAttachment = null) {
  if (!fxProfile || typeof fxProfile !== "object") return undefined;
  const profile = fxProfile.profile;
  if (!profile || typeof profile !== "object" || !profile.projectileAttachment) return fxProfile;
  return {
    ...fxProfile,
    profile: {
      ...profile,
      projectileAttachment: serializedProjectileAttachment
    }
  };
}

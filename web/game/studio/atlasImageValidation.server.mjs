function atlasImageError(code, message, details = {}) {
  const error = new TypeError(message);
  error.name = "AtlasImportError";
  error.code = code;
  Object.assign(error, details);
  return error;
}

export async function validateAtlasImageBytes(type, bytes) {
  if (!["image/png", "image/webp"].includes(type)) {
    throw atlasImageError("INVALID_IMAGE_DATA", "Atlas images must be PNG or WebP.");
  }
  const data = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes || []);
  try {
    const { default: sharp } = await import("sharp");
    const options = { failOn: "error", limitInputPixels: 64_000_000 };
    const metadata = await sharp(data, options).metadata();
    const expectedFormat = type === "image/png" ? "png" : "webp";
    if (metadata.format !== expectedFormat || !Number.isInteger(metadata.width) ||
        !Number.isInteger(metadata.height) || metadata.width < 1 || metadata.height < 1) {
      throw new Error("Image format or dimensions do not match the uploaded file.");
    }
    const pages = Math.max(1, Number(metadata.pages) || 1);
    if (pages !== 1) throw new Error("Atlas images must be static; animation belongs in Atlas frame metadata.");
    if (metadata.width * metadata.height > 64_000_000) {
      throw new Error("Decoded Atlas image exceeds the 64-megapixel safety limit.");
    }
    const { data: decoded, info } = await sharp(data, options)
      .raw()
      .toBuffer({ resolveWithObject: true });
    if (!decoded.length || !Number.isInteger(info.width) || !Number.isInteger(info.height) ||
        info.width !== metadata.width || info.height !== metadata.height) {
      throw new Error("Image pixel data could not be decoded completely.");
    }
    return { width: metadata.width, height: metadata.height, pages };
  } catch (error) {
    throw atlasImageError("INVALID_IMAGE_DATA",
      "Atlas image is damaged or cannot be fully decoded. Re-export the PNG or WebP image and try again.",
      { cause: error?.message || String(error) });
  }
}

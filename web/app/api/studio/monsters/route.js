import { POST as saveStudioAsset } from "../assets/route.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Parse multipart data exactly once in the shared audited save handler.
// The expected type is enforced there after the single formData() read.
export async function POST(request) {
  return saveStudioAsset(request, { expectedType: "monster" });
}

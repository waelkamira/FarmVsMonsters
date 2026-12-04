import { readFile } from "node:fs/promises";
import path from "node:path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const source = await readFile(path.join(process.cwd(), "public", "fx-kit", "fx_studio.html"), "utf8");
    const match = source.match(/const SAMPLE_ATLAS_SRC = "data:image\/webp;base64,([^"]+)";/);
    if (!match) return new Response("Sample atlas is unavailable.", { status: 404 });
    const image = Buffer.from(match[1], "base64");
    return new Response(image, {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff"
      }
    });
  } catch {
    return new Response("Sample atlas is unavailable.", { status: 503 });
  }
}

import { NextResponse } from "next/server";
import { POST as saveStudioAsset } from "../assets/route.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Keep a dedicated monster-save endpoint while reusing the shared, audited
// asset lifecycle and registry transaction implementation.
export async function POST(request) {
  let form;
  try {
    form = await request.clone().formData();
  } catch {
    return NextResponse.json({ error: "Invalid multipart upload." }, { status: 400 });
  }
  if (String(form.get("type") || "") !== "monster") {
    return NextResponse.json({ error: "هذا المسار مخصص لحفظ أصول الوحوش فقط." }, { status: 400 });
  }
  return saveStudioAsset(request);
}

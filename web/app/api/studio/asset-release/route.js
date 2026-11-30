import { NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { verifyStudioSession } from "../../../../game/studio/signedSession.mjs";
import { canWriteStudioStorage } from "../../../../game/studio/storageDriver.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const COOKIE = "fvm_studio_session";
const REPOSITORY = process.env.STUDIO_GITHUB_REPOSITORY || "waelkamira/FarmVsMonsters";
const SOURCE_BRANCH = process.env.STUDIO_GITHUB_BRANCH || "studio/assets";
const execFileAsync = promisify(execFile);

function authorized(req) {
  return verifyStudioSession(process.env.STUDIO_SESSION_SECRET || "", req.cookies.get(COOKIE)?.value || "");
}

const githubHeaders = (token) => ({
  Authorization: "Bearer " + token,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28"
});

async function github(token, endpoint, options = {}) {
  const response = await fetch("https://api.github.com/repos/" + REPOSITORY + endpoint, {
    ...options,
    headers: { ...githubHeaders(token), ...(options.headers || {}) },
    cache: "no-store"
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || "GitHub release request failed (" + response.status + ").");
  }
  return data;
}

export async function POST(req) {
  if (!authorized(req)) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  if (!canWriteStudioStorage()) {
    return NextResponse.json({ error: "طلب نشر الشخصيات متاح من بيئة التطوير المحلية فقط." }, { status: 403 });
  }

  let body;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "بيانات طلب النشر غير صالحة." }, { status: 400 }); }

  const id = String(body.id || "").trim();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || id.length > 64) {
    return NextResponse.json({ error: "معرّف الشخصية غير صالح." }, { status: 400 });
  }

  try {
    const registryPath = path.join(process.cwd(), "game/data/studioAssetRegistry.json");
    const registry = JSON.parse(await readFile(registryPath, "utf8"));
    const asset = (registry.assets || []).find((item) => item.id === id);
    if (!asset) return NextResponse.json({ error: "لم يتم العثور على الشخصية في مكتبة FX Studio." }, { status: 404 });
    if (!["plant", "monster"].includes(asset.type)) {
      return NextResponse.json({ error: "بوابة نشر الشخصيات تقبل النباتات والوحوش فقط." }, { status: 400 });
    }
    if (asset.status !== "testing") {
      return NextResponse.json({ error: "يجب تجهيز الشخصية للاختبار ومراجعتها داخل اللعبة قبل طلب النشر." }, { status: 409 });
    }

    const token = process.env.STUDIO_GITHUB_TOKEN;
    if (!token) throw new Error("STUDIO_GITHUB_TOKEN غير مضبوط على الخادم.");
    const script = path.join(process.cwd(), "scripts", "sync-studio-source-assets.mjs");
    const sync = await execFileAsync(process.execPath, [script], {
      cwd: process.cwd(),
      encoding: "utf8",
      timeout: 120000,
      maxBuffer: 10 * 1024 * 1024,
      windowsHide: true
    });

    const source = await github(token, "/commits/" + encodeURIComponent(SOURCE_BRANCH));
    if (!/^[0-9a-f]{40}$/i.test(source.sha || "")) {
      throw new Error("لم يُرجع GitHub إصداراً صالحاً من فرع Studio بعد المزامنة.");
    }

    await github(token, "/actions/workflows/studio-release.yml/dispatches", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ref: "main",
        inputs: { operation: "publish", source_sha: source.sha, target_sha: "" }
      })
    });

    return NextResponse.json({
      success: true,
      operation: "publish-requested",
      assetId: id,
      sourceSha: source.sha,
      sourceBranch: SOURCE_BRANCH,
      targetBranch: "main",
      message: "تمت مزامنة الشخصية وبدء بوابة النشر الآلي. ستصل إلى نسخة اللاعبين بعد نجاح الاختبارات والبناء."
    }, { status: 202, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({
      error: error.message || "تعذر إرسال الشخصية إلى بوابة النشر.",
      stage: "sync-or-dispatch"
    }, { status: 502 });
  }
}

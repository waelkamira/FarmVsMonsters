import { NextResponse } from "next/server";
import path from "node:path";
import { readLocalJsonSnapshot, writeLocalJsonAtomically } from "../../../../game/studio/localJsonStore.mjs";
import { getStudioStorageDriver } from "../../../../game/studio/storageDriver.mjs";
import { verifyStudioSession } from "../../../../game/studio/signedSession.mjs";
import { validateGridNodes } from "../../../../game/studio/battleGridMesh.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const COOKIE = "fvm_studio_session";
const FILE = "web/game/data/battleGridLayouts.json";
const DEFAULT = { version: 1, stages: {} };
const localPath = () => path.join(process.cwd(), "game/data/battleGridLayouts.json");
const branch = () => process.env.STUDIO_GITHUB_BRANCH || "studio/assets";
const repo = () => process.env.STUDIO_GITHUB_REPOSITORY || "waelkamira/FarmVsMonsters";
const token = () => process.env.STUDIO_GITHUB_TOKEN || "";
const authorized = (req) => verifyStudioSession(process.env.STUDIO_SESSION_SECRET || "", req.cookies.get(COOKIE)?.value || "");
const stageOf = (value) => Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= 100 ? Number(value) : 0;
const headers = () => ({ Authorization: "Bearer " + token(), Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json" });

async function github(url, options = {}, allow404 = false) {
  const response = await fetch("https://api.github.com/repos/" + repo() + url, {
    ...options, headers: headers(), cache: "no-store", signal: AbortSignal.timeout(12000)
  });
  const raw = await response.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch {}
  if (response.status === 404 && allow404) return null;
  if (!response.ok) throw new Error(data?.message || "GitHub request failed (" + response.status + ").");
  return data;
}

async function readState() {
  if (getStudioStorageDriver() === "local") {
    const snapshot = await readLocalJsonSnapshot(localPath(), DEFAULT);
    return { value: snapshot.value, sha: snapshot.sha, headSha: null, driver: "local" };
  }
  if (!token()) throw new Error("STUDIO_GITHUB_TOKEN is required to load saved battle grid geometry.");
  const ref = await github("/git/ref/heads/" + encodeURIComponent(branch()));
  const headSha = ref?.object?.sha;
  if (!headSha) throw new Error("Studio branch was not found.");
  const meta = await github("/contents/" + FILE + "?ref=" + encodeURIComponent(headSha), {}, true);
  const value = meta ? JSON.parse(Buffer.from(meta.content || "", "base64").toString("utf8")) : DEFAULT;
  return { value, sha: meta?.sha || null, headSha, driver: "github" };
}

export async function GET(req) {
  const stage = stageOf(new URL(req.url).searchParams.get("stage") || 1);
  if (!stage) return NextResponse.json({ error: "رقم المرحلة غير صالح." }, { status: 400 });
  try {
    const state = await readState();
    const entry = state.value?.stages?.[String(stage)] || null;
    return NextResponse.json({
      stage, controlPoints: entry?.controlPoints || null, sha: state.sha,
      headSha: state.headSha || null, storage: state.driver
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error.message || "تعذر تحميل هندسة الشبكة." }, { status: 503 });
  }
}

export async function PUT(req) {
  if (!authorized(req)) return NextResponse.json({ error: "يلزم تسجيل الدخول إلى Studio." }, { status: 401 });
  try {
    const body = await req.json();
    const stage = stageOf(body.stage);
    const validation = validateGridNodes(body.controlPoints, 8, 5);
    if (!stage || !validation.valid) return NextResponse.json({ error: validation.reason || "رقم المرحلة غير صالح." }, { status: 400 });

    if (getStudioStorageDriver() === "local") {
      const current = await readLocalJsonSnapshot(localPath(), DEFAULT);
      if ((body.sha || null) !== current.sha) return NextResponse.json({ error: "تغيرت هندسة الشبكة منذ تحميلها. أعد تحميلها قبل الحفظ." }, { status: 409 });
      const value = { ...current.value, version: 1, stages: {
        ...(current.value?.stages || {}),
        [String(stage)]: { columns: 8, rows: 5, controlPoints: body.controlPoints }
      } };
      const sha = await writeLocalJsonAtomically(localPath(), value, current.sha, { conflictMessage: "تغيرت هندسة الشبكة أثناء الحفظ." });
      return NextResponse.json({ ok: true, stage, sha, storage: "local" });
    }

    if (!token()) return NextResponse.json({ error: "STUDIO_GITHUB_TOKEN is required." }, { status: 503 });
    const current = await github("/contents/" + FILE + "?ref=" + encodeURIComponent(branch()), {}, true);
    if ((body.sha || null) !== (current?.sha || null)) return NextResponse.json({ error: "تغيرت هندسة الشبكة على فرع Studio. أعد تحميلها قبل الحفظ." }, { status: 409 });
    const previous = current ? JSON.parse(Buffer.from(current.content || "", "base64").toString("utf8")) : DEFAULT;
    const value = { ...previous, version: 1, stages: {
      ...(previous.stages || {}),
      [String(stage)]: { columns: 8, rows: 5, controlPoints: body.controlPoints }
    } };
    const saved = await github("/contents/" + FILE, {
      method: "PUT",
      body: JSON.stringify({
        message: "studio: save stage " + stage + " freeform battle grid",
        content: Buffer.from(JSON.stringify(value, null, 2) + "\\n").toString("base64"),
        ...(current?.sha ? { sha: current.sha } : {}),
        branch: branch()
      })
    });
    return NextResponse.json({ ok: true, stage, sha: saved.content.sha, commitSha: saved.commit.sha, storage: "github" });
  } catch (error) {
    return NextResponse.json({ error: error.message || "تعذر حفظ هندسة الشبكة." }, { status: 503 });
  }
}

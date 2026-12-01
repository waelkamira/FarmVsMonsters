// One-time patch for web/app/api/studio/assets/route.js (84 KB, too large to ship as a full replacement).
// It lets the upload route accept Sprite Sheets whose LAST row is partly empty (e.g. 7 frames in a 2×4 grid).
// Usage (from the web/ folder):  node scripts/apply-fx-studio-server-patch.mjs
// Safe: every replacement must match EXACTLY ONCE, otherwise nothing is written.
import fs from "node:fs";
import path from "node:path";

const target = path.resolve(process.argv[2] || "app/api/studio/assets/route.js");
let source = fs.readFileSync(target, "utf8");

const patches = [
  {
    name: "grid validation (allow empty cells in the last row)",
    from: "rows*columns!==frameCount))return NextResponse.json({error:\"عدد الإطارات يجب أن يكون من 1 إلى 24، ويجب أن يطابق حاصل ضرب الصفوف والأعمدة.\"}",
    to: "rows*columns<frameCount||(rows-1)*columns>=frameCount))return NextResponse.json({error:\"عدد الإطارات يجب أن يكون من 1 إلى 24، ويجب أن تتسع له الشبكة (الصفوف × الأعمدة) دون صف فارغ بالكامل.\"}"
  },
  {
    name: "animation profile frame limit (use the real frame count, not rows × columns)",
    from: "createStudioAnimationProfile(submittedProfile,rows*columns)",
    to: "createStudioAnimationProfile(submittedProfile,(Number.isInteger(frameCount)&&frameCount>=1?frameCount:rows*columns))"
  }
];

for (const patch of patches) {
  if (source.includes(patch.to)) { console.log("already applied: " + patch.name); continue; }
  const count = source.split(patch.from).length - 1;
  if (count !== 1) {
    console.error("STOP: \"" + patch.name + "\" matched " + count + " times (expected 1). The route changed; nothing was written.");
    process.exit(1);
  }
  source = source.replace(patch.from, () => patch.to);
  console.log("patched: " + patch.name);
}
fs.writeFileSync(target, source, "utf8");
console.log("Done: " + target);

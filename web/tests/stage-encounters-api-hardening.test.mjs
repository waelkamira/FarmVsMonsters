import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {dirname,resolve} from "node:path";

const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const route=readFileSync(resolve(root,"app/api/studio/stage-encounters/route.js"),"utf8");

test("stage encounter PATCH rejects missing, non-object, and malformed config payloads",()=>{
  assert.match(route,/!body\.config\|\|typeof body\.config!=="object"\|\|Array\.isArray\(body\.config\)/);
  assert.match(route,/!body\.config\.stages\|\|typeof body\.config\.stages!=="object"\|\|Array\.isArray\(body\.config\.stages\)/);
});

test("stage encounter API never returns raw internal exception messages",()=>{
  assert.doesNotMatch(route,/error:error\.message/);
  assert.match(route,/console\.error\("\[stage-encounters\] Failed to save stage settings\."/);
  assert.match(route,/Could not save stage settings\./);
});

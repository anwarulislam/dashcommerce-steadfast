import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { guide } from "../src/guide.js";
const meta = JSON.parse(readFileSync("emdash-plugin.jsonc"));
const pkg = JSON.parse(readFileSync("../package.json"));
test("sandbox is a setup page without privileges", () => {
  for (const key of ["capabilities", "allowedHosts"])
    assert.deepEqual(meta[key], []);
  assert.deepEqual(meta.storage, {});
  assert.equal(meta.admin.pages[0].path, "/setup");
});
test("guide uses the native package and valid destinations", () => {
  const { blocks } = guide();
  assert.ok(
    blocks.some(
      (b) => b.code === "npm install " + pkg.name + "@" + pkg.version,
    ),
  );
  assert.ok(blocks.some((b) => b.title === "Setup guide only"));
  for (const l of blocks.flatMap((b) => b.elements ?? []))
    assert.ok(
      ["github.com", "www.npmjs.com"].includes(new URL(l.target.url).hostname),
    );
});

import {validateBlockResponse} from '@emdash-cms/blocks/server'
test('EmDash 1.8 accepts every setup block',()=>{
 const result=validateBlockResponse(guide())
 assert.ok(result.valid,JSON.stringify(result.errors))
})

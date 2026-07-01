const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("show-recent-tabs avoids Safari-rejected suggested shortcuts", () => {
  const manifestPath = path.join(__dirname, "..", "Extension", "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const command = manifest.commands["show-recent-tabs"];

  assert.equal(command.suggested_key, undefined);
});

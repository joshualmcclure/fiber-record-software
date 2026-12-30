import assert from "node:assert/strict";
import {
  attachmentProblem,
  canInlineAttachment,
  circuitAttachmentKey,
  safeDownloadName,
} from "../src/lib/circuitAttachments.ts";

assert.equal(circuitAttachmentKey("ETC TEST 1"), "ETC TEST 1");
assert.equal(circuitAttachmentKey("", 19), "id:19");
assert.equal(attachmentProblem("trace.sor", 1200), null);
assert.equal(attachmentProblem("report.pdf", 1200), null);
assert.match(attachmentProblem("trace.exe", 1200) ?? "", /not an allowed/);
assert.match(attachmentProblem("trace.sor", 21 * 1024 * 1024) ?? "", /20 MB/);
assert.equal(canInlineAttachment("application/pdf", "report.pdf"), true);
assert.equal(canInlineAttachment("application/octet-stream", "trace.sor"), false);
assert.equal(safeDownloadName("folder/trace\".sor"), "trace_.sor");

console.log("circuit attachment helper tests passed");

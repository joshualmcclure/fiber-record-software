import assert from "node:assert/strict";
import {
  attachmentProblem,
  canInlineAttachment,
  circuitAttachmentKey,
  safeDownloadName,
} from "../src/lib/circuitAttachments.ts";
import { formatServices, normalizeServices } from "../src/lib/types.ts";

assert.equal(circuitAttachmentKey("ETC TEST 1"), "ETC TEST 1");
assert.equal(circuitAttachmentKey("", 19), "id:19");
assert.equal(attachmentProblem("trace.sor", 1200), null);
assert.equal(attachmentProblem("report.pdf", 1200), null);
assert.match(attachmentProblem("trace.exe", 1200) ?? "", /not an allowed/);
assert.match(attachmentProblem("trace.sor", 21 * 1024 * 1024) ?? "", /20 MB/);
assert.equal(canInlineAttachment("application/pdf", "report.pdf"), true);
assert.equal(canInlineAttachment("application/octet-stream", "trace.sor"), false);
assert.equal(safeDownloadName("folder/trace\".sor"), "trace_.sor");

assert.deepEqual(normalizeServices("Internet, Phone; IP TV"), ["Internet", "Phone", "IP TV"]);
assert.deepEqual(normalizeServices(["Phone", "phone", ""]), ["Phone"]);
assert.equal(formatServices(["Internet", "Cable TV"]), "Internet, Cable TV");

console.log("circuit attachment helper tests passed");

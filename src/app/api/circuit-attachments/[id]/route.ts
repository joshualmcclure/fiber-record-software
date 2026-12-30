import { asInt, badRequest, guard, json, notFound } from "@/lib/guard";
import { canInlineAttachment, safeDownloadName } from "@/lib/circuitAttachments";
import { deleteCircuitAttachment, getCircuitAttachment } from "@/lib/circuitAttachmentStore";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Ctx) {
  const denied = await guard(request);
  if (denied) return denied;
  const id = asInt((await context.params).id);
  if (id == null) return badRequest("Invalid attachment id");
  const file = await getCircuitAttachment(id);
  if (!file) return notFound("Attachment not found");
  const download = new URL(request.url).searchParams.get("download") === "1";
  const inline = !download && canInlineAttachment(file.mime_type, file.file_name);
  const name = safeDownloadName(file.file_name);
  return new Response(new Uint8Array(file.data), {
    headers: {
      "content-type": file.mime_type || "application/octet-stream",
      "content-disposition": `${inline ? "inline" : "attachment"}; filename="${name}"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

export async function DELETE(request: Request, context: Ctx) {
  const denied = await guard(request);
  if (denied) return denied;
  const id = asInt((await context.params).id);
  if (id == null) return badRequest("Invalid attachment id");
  const deleted = await deleteCircuitAttachment(id);
  if (!deleted) return notFound("Attachment not found");
  return json({ ok: true });
}

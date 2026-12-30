import { badRequest, guard, json } from "@/lib/guard";
import {
  attachmentProblem,
  circuitAttachmentKey,
  mimeForAttachment,
  type AttachmentCategory,
} from "@/lib/circuitAttachments";
import { createCircuitAttachment, listCircuitAttachments } from "@/lib/circuitAttachmentStore";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  const url = new URL(request.url);
  const key = circuitAttachmentKey(url.searchParams.get("label") ?? "", Number(url.searchParams.get("fiber")) || null);
  if (!key) return badRequest("Circuit label is required");
  return json(await listCircuitAttachments(key));
}

export async function POST(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Upload the files as multipart form data");
  const key = circuitAttachmentKey(String(form.get("label") ?? ""), Number(form.get("fiber")) || null);
  if (!key) return badRequest("Circuit label is required");
  const category = String(form.get("category") ?? "");
  if (category !== "otdr" && category !== "paperwork") return badRequest("Choose OTDR or Paperwork");
  const notes = String(form.get("notes") ?? "").trim().slice(0, 500);
  const files = form.getAll("files").filter((item): item is File => item instanceof File);
  if (files.length === 0) return badRequest("Choose at least one file");
  const saved = [];
  for (const file of files) {
    const problem = attachmentProblem(file.name, file.size);
    if (problem) return badRequest(problem);
    const data = Buffer.from(await file.arrayBuffer());
    saved.push(await createCircuitAttachment({
      circuit_key: key,
      category: category as AttachmentCategory,
      file_name: file.name.split(/[/\\]/).pop() || file.name,
      mime_type: mimeForAttachment(file.name, file.type),
      file_size: data.length,
      notes,
      data,
    }));
  }
  return json(saved, 201);
}

export const ATTACHMENT_MAX_BYTES = 20 * 1024 * 1024;

export const ATTACHMENT_EXTENSIONS = [
  ".sor",
  ".trc",
  ".otdr",
  ".pdf",
  ".csv",
  ".xlsx",
  ".xls",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".doc",
  ".docx",
  ".txt",
  ".zip",
] as const;

export type AttachmentCategory = "otdr" | "paperwork";

export type CircuitAttachment = {
  id: number;
  circuit_key: string;
  category: AttachmentCategory;
  file_name: string;
  mime_type: string;
  file_size: number;
  notes: string;
  created_at: string;
};

export function circuitAttachmentKey(label: string, fiberId?: number | null): string {
  const trimmed = label.trim();
  if (trimmed && trimmed.toLowerCase() !== "untitled") return trimmed;
  if (fiberId) return `id:${fiberId}`;
  return "";
}

export function attachmentExtension(fileName: string): string {
  const base = fileName.split(/[/\\]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  return dot >= 0 ? base.slice(dot).toLowerCase() : "";
}

export function attachmentProblem(fileName: string, size: number): string | null {
  if (!fileName.trim()) return "Each file needs a name";
  if (size <= 0) return `${fileName} is empty`;
  if (size > ATTACHMENT_MAX_BYTES) return `${fileName} is larger than 20 MB`;
  const extension = attachmentExtension(fileName);
  if (!ATTACHMENT_EXTENSIONS.includes(extension as (typeof ATTACHMENT_EXTENSIONS)[number])) {
    return `${fileName} is not an allowed OTDR or paperwork file`;
  }
  return null;
}

export function safeDownloadName(fileName: string): string {
  const base = (fileName.split(/[/\\]/).pop() ?? "attachment").replace(/[\r\n"]/g, "_").trim();
  return base || "attachment";
}

export function canInlineAttachment(mimeType: string, fileName: string): boolean {
  const mime = mimeType.toLowerCase();
  if (mime === "application/pdf" || mime.startsWith("image/")) return true;
  const extension = attachmentExtension(fileName);
  return extension === ".pdf" || extension === ".png" || extension === ".jpg" || extension === ".jpeg" || extension === ".webp";
}

export function mimeForAttachment(fileName: string, reported: string): string {
  const trimmed = reported.trim();
  if (trimmed && trimmed !== "application/octet-stream") return trimmed.slice(0, 120);
  const extension = attachmentExtension(fileName);
  if (extension === ".pdf") return "application/pdf";
  if (extension === ".png") return "image/png";
  if (extension === ".jpg" || extension === ".jpeg") return "image/jpeg";
  if (extension === ".webp") return "image/webp";
  if (extension === ".csv" || extension === ".txt") return "text/plain";
  if (extension === ".zip") return "application/zip";
  return "application/octet-stream";
}

import { requireIdentity } from "../../cursor/identity";

export async function guard(request: Request): Promise<Response | null> {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;

  if (request.method !== "GET" && request.method !== "HEAD") {
    const site = request.headers.get("sec-fetch-site");
    if (site && site !== "same-origin" && site !== "none") {
      return Response.json({ error: "Forbidden" }, { status: 403 });
    }
    if (!site) {
      const origin = request.headers.get("origin");
      if (!origin || origin === "null") {
        return Response.json({ error: "Forbidden" }, { status: 403 });
      }
    }
  }

  return null;
}

export function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}

export function badRequest(message: string): Response {
  return json({ error: message }, 400);
}

export function notFound(message = "Not found"): Response {
  return json({ error: message }, 404);
}

export function asInt(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) return Number(value.trim());
  return null;
}

export function asText(value: unknown, max = 500): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max);
}

export function asOptionalText(value: unknown, max = 500): string | null {
  const text = asText(value, max);
  return text === "" ? null : text;
}

export function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return null;
}

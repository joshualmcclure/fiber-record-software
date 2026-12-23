export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has("content-type") && !(init.body instanceof FormData) && typeof init.body === "string" && init.body.trim().startsWith("{")) {
    headers.set("content-type", "application/json");
  }
  const response = await fetch(path, { ...init, headers });
  const contentType = response.headers.get("content-type") ?? "";
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    if (contentType.includes("application/json")) {
      const body = (await response.json()) as { error?: string };
      if (body.error) message = body.error;
    }
    throw new Error(message);
  }
  if (contentType.includes("application/json")) return (await response.json()) as T;
  return (await response.text()) as T;
}

export function downloadUrl(path: string) {
  const link = document.createElement("a");
  link.href = path;
  link.download = "";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

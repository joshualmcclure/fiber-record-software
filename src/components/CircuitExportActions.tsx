"use client";

import { downloadUrl } from "@/lib/client";

export function CircuitExportActions({
  fiberId,
  label,
  panelId,
  port,
}: {
  fiberId?: number | null;
  label?: string;
  panelId?: number | null;
  port?: string;
}) {
  const params = new URLSearchParams();
  if (fiberId) params.set("fiber", String(fiberId));
  if (label) params.set("label", label);
  if (panelId) params.set("panel", String(panelId));
  if (port) params.set("port", port);
  const query = params.toString();
  if (!query) return null;
  return (
    <div className="row-actions">
      <button className="btn" type="button" onClick={() => downloadUrl(`/api/export/circuit?format=csv&${query}`)}>
        Export circuit CSV
      </button>
      <button className="btn" type="button" onClick={() => downloadUrl(`/api/export/circuit?format=xlsx&${query}`)}>
        Export circuit Excel
      </button>
      <a className="btn" href={`/circuit-export?${query}`} target="_blank" rel="noreferrer">
        Print circuit
      </a>
    </div>
  );
}

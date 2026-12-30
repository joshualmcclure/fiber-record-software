"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { circuitAttachmentKey, type CircuitAttachment } from "@/lib/circuitAttachments";

export function CircuitAttachments({
  label,
  fiberId,
  onChanged,
  onDelete,
}: {
  label: string;
  fiberId?: number | null;
  onChanged?: () => void;
  onDelete: (attachment: CircuitAttachment) => void;
}) {
  const key = circuitAttachmentKey(label, fiberId);
  const [items, setItems] = useState<CircuitAttachment[]>([]);
  const [category, setCategory] = useState<"otdr" | "paperwork">("otdr");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function reload() {
    if (!key) return;
    const next = await api<CircuitAttachment[]>(`/api/circuit-attachments?label=${encodeURIComponent(label)}&fiber=${fiberId ?? ""}`);
    setItems(next);
  }

  useEffect(() => {
    reload().catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load attachments"));
  }, [key, label, fiberId]);

  if (!key) {
    return <p className="muted">Save the circuit with a path label before attaching OTDR files or paperwork.</p>;
  }

  return (
    <section className="circuit-attachments">
      <h3>OTDR & Paperwork</h3>
      <div className="form-grid">
        <label className="field">File type
          <select value={category} onChange={(event) => setCategory(event.target.value === "paperwork" ? "paperwork" : "otdr")}>
            <option value="otdr">OTDR</option>
            <option value="paperwork">Paperwork</option>
          </select>
        </label>
        <label className="field">Note
          <input value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Wavelength, direction, or description" />
        </label>
        <label className="field">Files
          <input
            type="file"
            multiple
            accept=".sor,.trc,.otdr,.pdf,.csv,.xlsx,.xls,.png,.jpg,.jpeg,.webp,.doc,.docx,.txt,.zip"
            disabled={busy}
            onChange={async (event) => {
              const files = event.target.files;
              if (!files?.length) return;
              setBusy(true);
              setError("");
              try {
                const body = new FormData();
                body.set("label", label);
                if (fiberId) body.set("fiber", String(fiberId));
                body.set("category", category);
                body.set("notes", notes);
                for (const file of files) body.append("files", file);
                await api("/api/circuit-attachments", { method: "POST", body });
                setNotes("");
                await reload();
                onChanged?.();
              } catch (err) {
                setError(err instanceof Error ? err.message : "Could not upload those files");
              } finally {
                setBusy(false);
                event.target.value = "";
              }
            }}
          />
        </label>
      </div>
      {error && <p className="error">{error}</p>}
      {items.length === 0 ? <p className="muted">No OTDR files or paperwork on this circuit yet.</p> : (
        <ul className="attachment-list">
          {items.map((item) => (
            <li key={item.id}>
              <div>
                <span className="attachment-badge">{item.category === "otdr" ? "OTDR" : "Paperwork"}</span>
                <strong>{item.file_name}</strong>
              </div>
              {item.notes && <div className="muted">{item.notes}</div>}
              <div className="muted">{new Date(item.created_at).toLocaleString("en-US", { timeZone: "America/New_York" })} ET</div>
              <div className="row-actions">
                <a className="btn" href={`/api/circuit-attachments/${item.id}`} target="_blank" rel="noreferrer">View</a>
                <a className="btn" href={`/api/circuit-attachments/${item.id}?download=1`}>Download</a>
                <button className="btn danger" type="button" onClick={() => onDelete(item)}>Delete</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

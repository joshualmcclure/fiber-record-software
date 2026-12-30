"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { buildCircuitExport, type CircuitExport } from "@/lib/circuitExport";
import type { CircuitAttachment } from "@/lib/circuitAttachments";
import type { Bootstrap } from "@/lib/types";

export default function CircuitExportPage() {
  const [report, setReport] = useState<CircuitExport | null>(null);
  const [attachments, setAttachments] = useState<CircuitAttachment[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    api<Bootstrap>("/api/bootstrap")
      .then((data) => {
        const next = buildCircuitExport(
          {
            locations: data.locations,
            panels: data.panels,
            fibers: data.fibers,
            ties: data.panelTies,
            jumpers: data.portJumpers ?? [],
            sheaths: data.sheaths,
            maps: data.panelPortFibers ?? [],
          },
          {
            fiberId: Number(params.get("fiber")) || null,
            panelId: Number(params.get("panel")) || null,
            port: params.get("port") ?? "",
            label: params.get("label") ?? "",
          },
        );
        if (!next) setError("No circuit matched that path label or fiber record.");
        else {
          setReport(next);
          const label = next.label || params.get("label") || "";
          const fiber = params.get("fiber") || "";
          api<CircuitAttachment[]>(`/api/circuit-attachments?label=${encodeURIComponent(label)}&fiber=${fiber}`)
            .then(setAttachments)
            .catch(() => setAttachments([]));
        }
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load the circuit"));
  }, []);

  if (error) return <main className="circuit-print"><p>{error}</p></main>;
  if (!report) return <main className="circuit-print"><p>Loading circuit…</p></main>;

  return (
    <main className="circuit-print">
      <div className="circuit-print-actions">
        <button className="btn" type="button" onClick={() => { window.location.href = "/circuits"; }}>Back to records</button>
        <button className="btn primary" type="button" onClick={() => window.print()}>Print / save PDF</button>
      </div>
      <p className="circuit-print-brand">
        <img src="/strandtrace-mark.svg" alt="" />
        <span className="strandtrace-wordmark">
          <span className="strand">STRAND</span>
          <span className="trace">TRACE</span>
        </span>
        <span>circuit report</span>
      </p>
      <h1>{report.label || "Circuit"}</h1>
      <p>A end: {report.a_location || "—"}</p>
      <p>Z end: {report.z_location || "—"}</p>
      {report.circuit_type && <p>Circuit type: {report.circuit_type}</p>}
      {report.circuit_speed && <p>Speed: {report.circuit_speed}</p>}
      {report.services?.length > 0 && <p>Services: {report.services.join(", ")}</p>}
      <p>Total length: {report.total_feet ? `${report.total_feet} ft` : "—"}</p>
      <p>Exported: {report.exported_at}</p>
      <h2>OTDR & Paperwork</h2>
      {attachments.length === 0 ? <p>No OTDR files or paperwork on file.</p> : (
        <ul>
          {attachments.map((item) => (
            <li key={item.id}>
              {item.category === "otdr" ? "OTDR" : "Paperwork"} · {item.file_name}
              {item.notes ? ` · ${item.notes}` : ""}
              {" · "}
              {new Date(item.created_at).toLocaleString("en-US", { timeZone: "America/New_York" })} ET
            </li>
          ))}
        </ul>
      )}
      <div className="circuit-print-cards">
        {report.rows.map((row) => (
          <article key={`card-${row.hop}`} className="circuit-print-card">
            <strong>{row.location}</strong>
            <div>{row.panel_name || row.panel}</div>
            <div>Patch {row.hop} · Rack {row.rack} · Panel {row.panel.includes(" · ") ? row.panel.split(" · ").pop() : row.panel} · Port {row.port}</div>
            <div>Connector {row.connector || "—"}</div>
            <div>{row.cable_id || "No sheath"}{row.fiber_number ? ` · F#${row.fiber_number}` : ""}{row.color_words ? ` · ${row.color_words}` : ""}</div>
            {row.splice && <div>Splice {row.splice}</div>}
            {row.jumper && <div>{row.jumper}</div>}
          </article>
        ))}
      </div>
      <table>
        <thead>
          <tr>
            <th>Hop</th>
            <th>Location</th>
            <th>Rack</th>
            <th>Panel</th>
            <th>Port</th>
            <th>Connector</th>
            <th>Splice</th>
            <th>Tray / position</th>
            <th>Cable</th>
            <th>Fiber</th>
            <th>Colors</th>
            <th>Jumper</th>
            <th>Segment ft</th>
            <th>Total ft</th>
          </tr>
        </thead>
        <tbody>
          {report.rows.map((row) => (
            <tr key={row.hop}>
              <td>{row.hop}</td>
              <td>{row.location}</td>
              <td>{row.rack}</td>
              <td>
                <div>{row.panel_name || row.panel}</div>
                {row.panel_name && row.panel_name !== (row.panel.includes(" · ") ? row.panel.split(" · ").pop() : row.panel) ? (
                  <div>{row.panel.includes(" · ") ? row.panel.split(" · ").pop() : row.panel}</div>
                ) : null}
              </td>
              <td>{row.port}</td>
              <td>{row.connector}</td>
              <td>{row.splice}</td>
              <td>{row.splice_position}</td>
              <td>{row.cable_id}</td>
              <td>{row.fiber_number}</td>
              <td>
                {row.color_words ? (
                  <span className="circuit-colors">
                    <span className="circuit-swatch" style={{ background: row.fiber_hex }} />
                    <span className="circuit-swatch" style={{ background: row.tube_hex }} />
                    {row.color_words}
                  </span>
                ) : ""}
              </td>
              <td>{row.jumper}</td>
              <td>{row.segment_feet}</td>
              <td>{row.total_feet}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}

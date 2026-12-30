"use client";

import { CircuitExportActions } from "@/components/CircuitExportActions";
import { FiberColor } from "@/components/FiberColor";
import { buildCircuitExport } from "@/lib/circuitExport";
import type { FiberRecordGroup } from "@/lib/fiberGroups";
import { locationLabel } from "@/lib/fiberGroups";
import type { FiberView, Location, PanelPortFiber, PanelTie, PatchPanel, PortJumper, Sheath } from "@/lib/types";

export function CircuitRecordDetail({
  group,
  locations,
  panels,
  fibers,
  ties,
  jumpers,
  sheaths,
  maps,
  onEdit,
  onDelete,
  onMap,
}: {
  group: FiberRecordGroup;
  locations: Location[];
  panels: PatchPanel[];
  fibers: FiberView[];
  ties: PanelTie[];
  jumpers: PortJumper[];
  sheaths: Sheath[];
  maps: PanelPortFiber[];
  onEdit: () => void;
  onDelete: () => void;
  onMap: () => void;
}) {
  const report = buildCircuitExport(
    { locations, panels, fibers, ties, jumpers, sheaths, maps },
    { fiberId: group.aFiber.id, label: group.label === "Untitled" ? "" : group.label },
  );
  const rows = report?.rows ?? [];

  return (
    <div className="card circuit-detail">
      <h3>{group.label}</h3>
      <div className="muted">
        A end {group.aLocation} → Z end {group.zLocation}
        {" · "}
        {group.patchCount} {group.patchCount === 1 ? "patch" : "patches"}
      </div>
      <div className="row-actions circuit-detail-actions">
        <a className="btn primary" href={`/circuit-export?fiber=${group.aFiber.id}${group.label !== "Untitled" ? `&label=${encodeURIComponent(group.label)}` : ""}`}>
          Print
        </a>
        <button className="btn" type="button" onClick={onEdit}>Edit</button>
        <button className="btn" type="button" onClick={onMap}>Map</button>
        <button className="btn danger" type="button" onClick={onDelete}>Delete</button>
      </div>
      <CircuitExportActions fiberId={group.aFiber.id} label={group.label === "Untitled" ? group.aFiber.circuit_id : group.label} />
      <ol className="circuit-hops">
        {rows.length === 0 && group.fibers.map((fiber) => (
          <li key={fiber.id} className="circuit-hop">
            <strong>{fiber.origin_location_name}</strong>
            <div>Rack {fiber.origin_rack} · Panel {fiber.origin_panel} · Port {fiber.origin_patch}</div>
            <div className="muted">{fiber.term_location_name || "Dark / open"}</div>
          </li>
        ))}
        {rows.map((row, index) => {
          const panelNumber = row.panel.includes(" · ") ? row.panel.split(" · ").pop() ?? row.panel : row.panel;
          const hopPanel = panels.find((panel) =>
            panel.rack === row.rack && panel.panel === panelNumber && panel.location_name === row.location,
          ) ?? panels.find((panel) => panel.location_name === row.location && panel.rack === row.rack && panel.panel === panelNumber);
          const z = hopPanel
            ? locationLabel(panels, { locationId: hopPanel.location_id, rack: hopPanel.rack, panel: hopPanel.panel, patch: row.port }, row.location)
            : row.location;
          const previous = rows[index - 1];
          const crossedSite = Boolean(previous && previous.location !== row.location);
          const hopName = index === 0 ? "A end" : index === rows.length - 1 ? "Z end" : `Patch ${row.hop}`;
          return (
            <li key={row.hop} className="circuit-hop">
              <div className="circuit-hop-kicker">{hopName}</div>
              <strong>{z}</strong>
              {z !== row.location && <div className="muted">{row.location}</div>}
              <div>Rack {row.rack} · Panel {panelNumber} · Port {row.port}</div>
              <div>Connector {row.connector || "—"}</div>
              <div className="circuit-hop-fiber">
                {row.cable_id || (row.fiber_number ? "" : "No sheath")}
                {row.fiber_number ? <>{row.cable_id ? " · " : ""}F#{row.fiber_number} <FiberColor fiberNumber={Number(row.fiber_number)} /></> : <span className="muted"> · Sheath fiber not assigned</span>}
              </div>
              {crossedSite && (
                <div className="muted">
                  Tie from {previous.location}
                  {row.cable_id ? ` · ${row.cable_id}` : ""}
                  {row.splice ? ` · Splice ${row.splice}` : ""}
                </div>
              )}
              {!crossedSite && row.splice && <div className="muted">Splice {row.splice}</div>}
              {row.jumper && <div className="muted">{row.jumper}</div>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

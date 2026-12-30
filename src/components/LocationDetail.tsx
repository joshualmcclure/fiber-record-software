"use client";

import { mappedPortCount, sheathFiberForPort } from "@/lib/panelPortFibers";
import { splitterFeederLabel } from "@/lib/splitterPorts";
import { panelTieLabel, panelTieRouteLabel, tiesAtLocation, tiesForPanel } from "@/lib/panelTies";
import type { FiberView, Location, PanelPortFiber, PanelTie, PatchPanel, PortJumper, Splitter } from "@/lib/types";

function padPort(value: string): string {
  return /^\d+$/.test(value) ? value.padStart(2, "0") : value;
}

export function panelsAtLocation(panels: PatchPanel[], locationId: number): PatchPanel[] {
  return panels
    .filter((panel) => panel.location_id === locationId)
    .sort((a, b) => a.rack.localeCompare(b.rack) || a.panel.localeCompare(b.panel));
}

export function splittersAtLocation(splitters: Splitter[], locationId: number): Splitter[] {
  return splitters
    .filter((splitter) => splitter.host_location_id === locationId)
    .sort((a, b) => a.splitter_id.localeCompare(b.splitter_id));
}

function fiberPositionsOnPanel(fiber: FiberView, panel: PatchPanel): string[] {
  const positions: string[] = [];
  if (
    fiber.origin_location_id === panel.location_id &&
    fiber.origin_rack === panel.rack &&
    fiber.origin_panel === panel.panel
  ) {
    positions.push(padPort(fiber.origin_patch));
  }
  if (
    fiber.term_location_id === panel.location_id &&
    fiber.term_rack === panel.rack &&
    fiber.term_panel === panel.panel &&
    fiber.term_patch
  ) {
    positions.push(padPort(fiber.term_patch));
  }
  for (const hop of fiber.path_hops ?? []) {
    if (hop.location_id === panel.location_id && hop.rack === panel.rack && hop.panel === panel.panel) {
      positions.push(padPort(hop.patch));
    }
  }
  return positions;
}

export function panelPorts(panel: PatchPanel, fibers: FiberView[]): { pos: string; occupied: boolean; fiber: FiberView | null }[] {
  const occupied = new Map<string, FiberView>();
  for (const fiber of fibers) {
    for (const pos of fiberPositionsOnPanel(fiber, panel)) occupied.set(pos, fiber);
  }
  return Array.from({ length: panel.port_count }, (_, index) => {
    const pos = String(index + 1).padStart(2, "0");
    const fiber = occupied.get(pos) ?? occupied.get(String(index + 1)) ?? null;
    return { pos, occupied: Boolean(fiber), fiber };
  });
}

export function panelOccupancy(panel: PatchPanel, fibers: FiberView[]): number {
  return panelPorts(panel, fibers).filter((port) => port.occupied).length;
}

export function panelsByRack(panels: PatchPanel[], locationId: number): { rack: string; panels: PatchPanel[] }[] {
  const groups = new Map<string, PatchPanel[]>();
  for (const panel of panelsAtLocation(panels, locationId)) {
    const list = groups.get(panel.rack) ?? [];
    list.push(panel);
    groups.set(panel.rack, list);
  }
  return [...groups.entries()].map(([rack, rackPanels]) => ({ rack, panels: rackPanels }));
}

export function locationInventoryLabel(panelCount: number, splitterCount: number): string {
  const panels = `${panelCount} panel${panelCount === 1 ? "" : "s"}`;
  const splitters = `${splitterCount} PON splitter${splitterCount === 1 ? "" : "s"}`;
  return `${panels} · ${splitters}`;
}

export function LocationDetail({
  location,
  panels,
  splitters,
  fibers,
  panelTies,
  panelPortFibers,
  portJumpers,
  onAddJumper,
  onOpenPanel,
  onAddPanel,
  onAddSplitter,
  onEditSplitter,
  onAddTie,
  onEditTie,
  onAssignTie,
  onDeleteTie,
}: {
  location: Location;
  panels: PatchPanel[];
  splitters: Splitter[];
  fibers: FiberView[];
  panelTies: PanelTie[];
  panelPortFibers: PanelPortFiber[];
  portJumpers: PortJumper[];
  onAddJumper: (panel: PatchPanel) => void;
  onOpenPanel: (panel: PatchPanel) => void;
  onAddPanel: () => void;
  onAddSplitter: () => void;
  onEditSplitter: (splitter: Splitter) => void;
  onAddTie: () => void;
  onEditTie: (tie: PanelTie) => void;
  onAssignTie: (tie: PanelTie) => void;
  onDeleteTie: (tie: PanelTie) => void;
}) {
  const racks = panelsByRack(panels, location.id);
  const siteSplitters = splittersAtLocation(splitters, location.id);
  const siteTies = tiesAtLocation(panelTies, location.id);

  return (
    <div className="location-detail">
      <section className="inventory-section">
        <div className="inventory-head">
          <h4>Patch panels</h4>
          <button className="btn primary" type="button" onClick={onAddPanel}>+ Add Panel</button>
        </div>
        {racks.length === 0 ? (
          <p className="muted">No panels yet</p>
        ) : (
          <div className="rack-layout">
            {racks.map((group) => (
              <section key={group.rack} className="rack-block">
                <h5>Rack {group.rack}</h5>
                <div className="panel-face-grid">
                  {group.panels.map((panel) => {
                    const ports = panelPorts(panel, fibers);
                    const occupied = ports.filter((port) => port.occupied).length;
                    return (
                      <div key={panel.id} className="panel-face-wrap">
                      <button
                        type="button"
                        className="panel-face"
                        onClick={() => onOpenPanel(panel)}
                      >
                        <strong>{panel.fiber_destination || `Panel ${panel.panel}`}</strong>
                        <span>Rack {panel.rack} · Panel {panel.panel}</span>
                        <span>{occupied}/{panel.port_count} ports occupied</span>
                        <span>{panel.connector_type || "LC/UPC"}</span>
                        {panel.notes && <span>{panel.notes}</span>}
                        <span>
                          {mappedPortCount(panelPortFibers, panel.id)} ports mapped to sheath fibers
                        </span>
                        <span className="panel-fiber-preview">
                          {ports.slice(0, 8).map((port) => {
                            const mapped = sheathFiberForPort({
                              panel,
                              port: port.pos,
                              fiber: port.fiber,
                              maps: panelPortFibers,
                              ties: panelTies,
                              panels,
                            });
                            return (
                              <span key={port.pos}>
                                Pos {port.pos} · {mapped.fiberNumber != null ? `F#${mapped.fiberNumber}` : "F# —"}
                              </span>
                            );
                          })}
                          {ports.length > 8 && <span>Open panel for every position</span>}
                        </span>
                        {portJumpers.filter((jumper) => jumper.a_panel_id === panel.id || jumper.b_panel_id === panel.id).map((jumper) => (
                          <span key={jumper.id}>
                            Jumper {jumper.a_rack}/{jumper.a_panel} Port {String(jumper.a_port).padStart(2, "0")} ↔ {jumper.b_rack}/{jumper.b_panel} Port {String(jumper.b_port).padStart(2, "0")}
                            {jumper.path_label ? ` · ${jumper.path_label}` : ""}
                          </span>
                        ))}
                        {tiesForPanel(panelTies, panel.id).map((tie) => (
                          <span key={tie.id}>
                            Tied to {tie.a_panel_id === panel.id ? `${tie.b_location_name} ${tie.b_rack}/${tie.b_panel}` : `${tie.a_location_name} ${tie.a_rack}/${tie.a_panel}`}
                            {" · "}{panelTieRouteLabel(tie)}
                          </span>
                        ))}
                        <span className="mini-ports" aria-hidden="true">
                          {ports.map((port) => (
                            <span key={port.pos} className={`mini-port ${port.occupied ? "occupied" : ""}`} />
                          ))}
                        </span>
                      </button>
                      <button className="btn" type="button" onClick={() => onAddJumper(panel)}>Tie to another port here</button>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </section>

      <section className="inventory-section">
        <div className="inventory-head">
          <h4>Tied panels</h4>
          <button className="btn primary" type="button" onClick={onAddTie}>+ Tie Panels</button>
        </div>
        {siteTies.length === 0 ? (
          <p className="muted">No panels tied to another location yet</p>
        ) : (
          <div className="inventory-list">
            {siteTies.map((tie) => (
              <div key={tie.id} className="inventory-row static">
                <strong>{panelTieLabel(tie)}</strong>
                <span>{panelTieRouteLabel(tie)} · {tie.port_count} ports tied</span>
                <span>
                  Ports {tie.a_start_port}–{tie.a_start_port + tie.port_count - 1}
                  {" ↔ "}
                  {tie.b_start_port}–{tie.b_start_port + tie.port_count - 1}
                  {" · fibers "}
                  {tie.sheath_start_fiber}–{tie.sheath_start_fiber + tie.port_count - 1}
                </span>
                {tie.notes && <span>{tie.notes}</span>}
                <div className="row-actions">
                  <button className="btn" type="button" onClick={() => onAssignTie(tie)}>Assign spare ports</button>
                  <button className="btn" type="button" onClick={() => onEditTie(tie)}>Edit</button>
                  <button className="btn danger" type="button" onClick={() => onDeleteTie(tie)}>Delete</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="inventory-section">
        <div className="inventory-head">
          <h4>PON splitters</h4>
          <button className="btn primary" type="button" onClick={onAddSplitter}>+ Add PON Splitter</button>
        </div>
        {siteSplitters.length === 0 ? (
          <p className="muted">No PON splitters yet</p>
        ) : (
          <div className="splitter-layout">
            {siteSplitters.map((splitter) => (
              <div key={splitter.id} className="splitter-face">
                <strong>{splitter.splitter_id}</strong>
                <span>{splitter.name || "Unnamed PON splitter"}</span>
                <span className="splitter-ratio">{splitter.size}</span>
                <span>
                  {splitter.rack || splitter.panel || splitter.slot
                    ? `Rack ${splitter.rack || "—"} · Feeder Panel number ${splitter.panel || "—"} · Patch panel position ${splitter.slot || "—"}`
                    : "No rack / feeder panel number / patch panel position"}
                </span>
                <span>
                  {splitter.feeder_cable_id
                    ? `Feeder ${splitter.feeder_cable_id} fiber ${splitter.feeder_fiber_number ?? "—"}`
                    : "No feeder sheath"}
                </span>
                {splitterFeederLabel(splitter) && <span>{splitterFeederLabel(splitter)}</span>}
                <div className="splitter-port-list compact">
                  {(splitter.port_labels?.length ? splitter.port_labels : []).map((label, index) => (
                    <div key={index} className="splitter-port-view">
                      <span>Port {index + 1}</span>
                      <span>{label || "Unlabeled"}</span>
                    </div>
                  ))}
                </div>
                <button className="btn" type="button" onClick={() => onEditSplitter(splitter)}>Edit</button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

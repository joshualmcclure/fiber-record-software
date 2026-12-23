"use client";

import type { FiberView, Location, PatchPanel, Splitter } from "@/lib/types";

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

export function panelOccupancy(panel: PatchPanel, fibers: FiberView[]): number {
  const occupied = new Set<string>();
  for (const fiber of fibers) {
    if (
      fiber.origin_location_id === panel.location_id &&
      fiber.origin_rack === panel.rack &&
      fiber.origin_panel === panel.panel
    ) {
      occupied.add(padPort(fiber.origin_patch));
    }
    if (
      fiber.term_location_id === panel.location_id &&
      fiber.term_rack === panel.rack &&
      fiber.term_panel === panel.panel &&
      fiber.term_patch
    ) {
      occupied.add(padPort(fiber.term_patch));
    }
  }
  return occupied.size;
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
  onOpenPanel,
  onAddPanel,
  onAddSplitter,
  onEditSplitter,
}: {
  location: Location;
  panels: PatchPanel[];
  splitters: Splitter[];
  fibers: FiberView[];
  onOpenPanel: (panel: PatchPanel) => void;
  onAddPanel: () => void;
  onAddSplitter: () => void;
  onEditSplitter: (splitter: Splitter) => void;
}) {
  const sitePanels = panelsAtLocation(panels, location.id);
  const siteSplitters = splittersAtLocation(splitters, location.id);

  return (
    <div className="location-detail">
      <section className="inventory-section">
        <div className="inventory-head">
          <h4>Patch panels</h4>
          <button className="btn primary" type="button" onClick={onAddPanel}>+ Add Panel</button>
        </div>
        {sitePanels.length === 0 ? (
          <p className="muted">No panels yet</p>
        ) : (
          <div className="inventory-list">
            {sitePanels.map((panel) => {
              const occupied = panelOccupancy(panel, fibers);
              return (
                <button
                  key={panel.id}
                  type="button"
                  className="inventory-row"
                  onClick={() => onOpenPanel(panel)}
                >
                  <strong>Rack {panel.rack} · Panel {panel.panel}</strong>
                  <span>{occupied}/{panel.port_count} ports occupied</span>
                  <span>{panel.connector_type || "LC/UPC"}</span>
                </button>
              );
            })}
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
          <div className="inventory-list">
            {siteSplitters.map((splitter) => (
              <div key={splitter.id} className="inventory-row static">
                <strong>{splitter.splitter_id}{splitter.name ? ` · ${splitter.name}` : ""}</strong>
                <span>{splitter.size}</span>
                <span>
                  {splitter.rack || splitter.panel || splitter.slot
                    ? `Rack ${splitter.rack || "—"} · Panel ${splitter.panel || "—"} · Slot ${splitter.slot || "—"}`
                    : "No rack / panel / slot"}
                </span>
                <span>
                  {splitter.feeder_cable_id
                    ? `Feeder ${splitter.feeder_cable_id} fiber ${splitter.feeder_fiber_number ?? "—"}`
                    : "No feeder sheath"}
                </span>
                <button className="btn" type="button" onClick={() => onEditSplitter(splitter)}>Edit</button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

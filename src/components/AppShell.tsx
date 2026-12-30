"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FiberColor } from "@/components/FiberColor";
import { StrandTraceMark, StrandTraceWordmark } from "@/components/StrandTraceMark";
import { FiberForm, LocationForm, PanelFiberBatchForm, PanelForm, PanelTieForm, PoleForm, SheathForm, SplitterForm } from "@/components/Forms";
import { sheathFiberForPort } from "@/lib/panelPortFibers";
import { splitterFeederLabel } from "@/lib/splitterPorts";
import { LocationDetail, locationInventoryLabel, panelsAtLocation, splittersAtLocation } from "@/components/LocationDetail";
import { fiberForTiedPort, panelTieLabel, panelTieRouteLabel, tieForFiber, tiesForPanel } from "@/lib/panelTies";
import { panelChoiceLabel, panelPrimaryLabel, panelSecondaryLabel } from "@/lib/panelLabel";
import { jumperForPort } from "@/lib/pathTrace";
import { PortPathCard } from "@/components/PortPathCard";
import { CircuitExportActions } from "@/components/CircuitExportActions";
import { CircuitBuilder } from "@/components/CircuitBuilder";
import { PatchPicker } from "@/components/PatchPicker";
import { findPanel } from "@/lib/portOccupancy";
import { formatFiberCounts } from "@/lib/fiberCounts";
import { PathDistanceReadout } from "@/components/PathDistance";
import type { MapLayer, MapMode } from "@/components/MapCanvas";
import { api, downloadUrl } from "@/lib/client";
import { nearestPole } from "@/lib/geo";
import type {
  Bootstrap,
  FiberFilters,
  FiberView,
  LatLng,
  Location,
  PanelTie,
  PatchPanel,
  PlantLayer,
  Pole,
  Sheath,
  Splitter,
} from "@/lib/types";

const MapCanvas = dynamic(() => import("@/components/MapCanvas").then((mod) => mod.MapCanvas), {
  ssr: false,
  loading: () => <div className="muted" style={{ padding: 24 }}>Loading map…</div>,
});

type Page = "overview" | "map" | "records" | "panels" | "locations" | "routes" | "splitters" | "poles";

const NAV_PAGES: { href: string; page: Page; label: string }[] = [
  { href: "/", page: "overview", label: "Overview" },
  { href: "/map", page: "map", label: "Map" },
  { href: "/records", page: "records", label: "Fiber Records" },
  { href: "/panels", page: "panels", label: "Patch Panels" },
  { href: "/locations", page: "locations", label: "Locations" },
  { href: "/routes", page: "routes", label: "Routes" },
  { href: "/splitters", page: "splitters", label: "PON Splitters" },
  { href: "/poles", page: "poles", label: "Poles" },
];

function pageFromPath(pathname: string): Page {
  const section = pathname.replace(/\/+$/, "").split("/").filter(Boolean)[0] ?? "";
  const match = NAV_PAGES.find((item) => item.href === (section ? `/${section}` : "/"));
  return match?.page ?? "overview";
}

const emptyFilters: FiberFilters = {
  q: "",
  locationId: "",
  rack: "",
  panel: "",
  patch: "",
  sheathId: "",
  fiberNumber: "",
  status: "",
  circuit: "",
};

const defaultPlantLayers: Record<PlantLayer, boolean> = {
  poles: true,
  splices: true,
  cabinets: true,
  hubs: true,
  buildings: true,
};

function fiberPathLabel(fiber: FiberView, locations: Location[]): string {
  const hops = (fiber.path_hops ?? []).map((hop) => {
    const name = locations.find((location) => location.id === hop.location_id)?.name ?? "Location";
    return `${name} · Rack ${hop.rack} · Panel ${hop.panel} · Pos ${hop.patch}`;
  });
  const start = `${fiber.origin_location_name} · Rack ${fiber.origin_rack} · Panel ${fiber.origin_panel} · Pos ${fiber.origin_patch}`;
  const end = fiber.term_location_name
    ? `${fiber.term_location_name} · Rack ${fiber.term_rack || "—"} · Panel ${fiber.term_panel || "—"} · Pos ${fiber.term_patch || "—"}`
    : "Dark / open";
  return [start, ...hops, end].join(" → ");
}

function matchesFilters(
  fiber: FiberView,
  filters: FiberFilters,
  locations: Location[],
  splitters: Splitter[],
): boolean {
  const q = filters.q.trim().toLowerCase();
  if (q) {
    const origin = locations.find((location) => location.id === fiber.origin_location_id);
    const term = locations.find((location) => location.id === fiber.term_location_id);
    const hosted = splitters.filter(
      (splitter) =>
        splitter.host_location_id === fiber.origin_location_id ||
        splitter.host_location_id === fiber.term_location_id,
    );
    const hay = [
      fiber.circuit_id,
      fiber.path_label,
      fiber.customer_id,
      fiber.origin_location_name,
      fiber.term_location_name,
      fiber.cable_id,
      fiber.origin_rack,
      fiber.origin_panel,
      fiber.origin_patch,
      fiber.term_rack,
      fiber.term_panel,
      fiber.term_patch,
      fiber.status,
      fiber.notes,
      fiber.sheath_fiber_number,
      origin?.asset_id,
      origin?.pole_number,
      term?.asset_id,
      term?.pole_number,
      ...hosted.flatMap((splitter) => [splitter.splitter_id, splitter.name, splitter.size]),
    ]
      .join(" ")
      .toLowerCase();
    if (!hay.includes(q)) return false;
  }
  if (filters.locationId) {
    const id = Number(filters.locationId);
    if (fiber.origin_location_id !== id && fiber.term_location_id !== id) return false;
  }
  if (filters.rack) {
    const rack = filters.rack.toLowerCase();
    if (fiber.origin_rack.toLowerCase() !== rack && (fiber.term_rack ?? "").toLowerCase() !== rack) return false;
  }
  if (filters.panel) {
    const panel = filters.panel.toLowerCase();
    if (fiber.origin_panel.toLowerCase() !== panel && (fiber.term_panel ?? "").toLowerCase() !== panel) return false;
  }
  if (filters.patch) {
    const patch = filters.patch.toLowerCase();
    if (
      fiber.origin_patch.toLowerCase() !== patch &&
      (fiber.term_patch ?? "").toLowerCase() !== patch &&
      !(fiber.path_hops ?? []).some((hop) => hop.patch.toLowerCase() === patch)
    ) return false;
  }
  if (filters.sheathId && String(fiber.sheath_id ?? "") !== filters.sheathId) return false;
  if (filters.fiberNumber && String(fiber.sheath_fiber_number ?? "") !== filters.fiberNumber) return false;
  if (filters.status && fiber.status !== filters.status) return false;
  if (filters.circuit && !`${fiber.circuit_id} ${fiber.path_label}`.toLowerCase().includes(filters.circuit.toLowerCase())) return false;
  return true;
}

function originFiberDisplay(
  fiber: FiberView,
  panels: PatchPanel[],
  maps: Bootstrap["panelPortFibers"],
  ties: PanelTie[],
) {
  const panel = panels.find((item) =>
    item.location_id === fiber.origin_location_id && item.rack === fiber.origin_rack && item.panel === fiber.origin_panel,
  ) ?? null;
  return sheathFiberForPort({
    panel,
    port: fiber.origin_patch,
    fiber,
    maps,
    ties,
    panels,
  });
}

function padPort(value: string): string {
  return /^\d+$/.test(value) ? value.padStart(2, "0") : value;
}

function poleIdsForRoute(route: LatLng[], poles: Pole[]): number[] {
  const ids: number[] = [];
  for (const point of route) {
    const pole = nearestPole(point, poles, 8);
    if (pole && !ids.includes(pole.id)) ids.push(pole.id);
  }
  return ids;
}

export function AppShell() {
  const [data, setData] = useState<Bootstrap | null>(null);
  const [error, setError] = useState("");
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const page = pageFromPath(pathname);
  const [menuOpen, setMenuOpen] = useState(false);
  const [filters, setFilters] = useState<FiberFilters>(emptyFilters);
  const [plantQuery, setPlantQuery] = useState("");
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [layer, setLayer] = useState<MapLayer>("dark");
  const [plantLayers, setPlantLayers] = useState(defaultPlantLayers);
  const [mode, setMode] = useState<MapMode>("select");
  const [selectedFiberId, setSelectedFiberId] = useState<number | null>(null);
  const [selectedLocationId, setSelectedLocationId] = useState<number | null>(null);
  const [selectedPoleId, setSelectedPoleId] = useState<number | null>(null);
  const [selectedSheathId, setSelectedSheathId] = useState<number | null>(null);
  const [draftRoute, setDraftRoute] = useState<LatLng[]>([]);
  const [draftPoleIds, setDraftPoleIds] = useState<number[]>([]);
  const [editRoute, setEditRoute] = useState<LatLng[]>([]);
  const [locationForm, setLocationForm] = useState<Partial<Location> | null>(null);
  const [poleForm, setPoleForm] = useState<Partial<Pole> | null>(null);
  const [locationFormDraft, setLocationFormDraft] = useState<Partial<Location> | null>(null);
  const [poleFormDraft, setPoleFormDraft] = useState<Partial<Pole> | null>(null);
  const [sheathForm, setSheathForm] = useState<Partial<Sheath> | null>(null);
  const [fiberForm, setFiberForm] = useState<FiberView | Partial<FiberView> | null>(null);
  const [circuitBuilder, setCircuitBuilder] = useState<{ label?: string } | null>(null);
  const [panelForm, setPanelForm] = useState<Partial<PatchPanel> | null>(null);
  const [panelTieForm, setPanelTieForm] = useState<PanelTie | Partial<PanelTie> | null>(null);
  const [panelFiberBatch, setPanelFiberBatch] = useState<PatchPanel | null>(null);
  const [splitterForm, setSplitterForm] = useState<Partial<Splitter> | null>(null);
  const [panelLocationId, setPanelLocationId] = useState("");
  const [panelRack, setPanelRack] = useState("");
  const [panelPanel, setPanelPanel] = useState("");
  const [selectedPort, setSelectedPort] = useState<string | null>(null);
  const [importMessage, setImportMessage] = useState("");
  const [locationScreenOpen, setLocationScreenOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeKind, setNoticeKind] = useState<"ok" | "error">("ok");
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    run: () => Promise<void>;
    destructive: boolean;
  } | null>(null);
  const [confirmStep, setConfirmStep] = useState<1 | 2>(1);
  const [deleteCode, setDeleteCode] = useState("");
  const [confirmError, setConfirmError] = useState("");
  const [confirmBusy, setConfirmBusy] = useState(false);

  const reload = useCallback(async () => {
    const next = await api<Bootstrap>("/api/bootstrap");
    setData(next);
    setError("");
  }, []);

  useEffect(() => {
    reload().catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load plant data"));
  }, [reload]);

  useEffect(() => {
    if (page !== "panels") return;
    const location = searchParams.get("location");
    const rack = searchParams.get("rack");
    const panel = searchParams.get("panel");
    if (location) setPanelLocationId(location);
    if (rack) setPanelRack(rack);
    if (panel) setPanelPanel(panel);
  }, [page, searchParams]);

  useEffect(() => {
    if (page !== "map" || !data) return;
    const fiberId = Number(searchParams.get("fiber"));
    const sheathId = Number(searchParams.get("sheath"));
    const locationId = Number(searchParams.get("location"));
    const poleId = Number(searchParams.get("pole"));
    const modeParam = searchParams.get("mode");
    if (fiberId) {
      const fiber = data.fibers.find((item) => item.id === fiberId);
      if (fiber) {
        setSelectedFiberId(fiber.id);
        setSelectedSheathId(fiber.sheath_id);
        setSelectedLocationId(fiber.origin_location_id);
        setSelectedPoleId(null);
        setDrawerOpen(true);
        const sheath = data.sheaths.find((item) => item.id === fiber.sheath_id);
        if (sheath) setEditRoute(sheath.route);
      }
    } else if (sheathId) {
      const sheath = data.sheaths.find((item) => item.id === sheathId);
      if (sheath) {
        setSelectedSheathId(sheath.id);
        setSelectedFiberId(null);
        setSelectedPoleId(null);
        setFilters((current) => ({ ...current, sheathId: String(sheath.id) }));
        setEditRoute(sheath.route);
        setDrawerOpen(true);
      }
    } else if (locationId) {
      setSelectedLocationId(locationId);
      setSelectedPoleId(null);
      setDrawerOpen(true);
    } else if (poleId) {
      setSelectedPoleId(poleId);
      setSelectedLocationId(null);
      setDrawerOpen(true);
    }
    if (modeParam === "draw" || modeParam === "edit" || modeParam === "pole" || modeParam === "place" || modeParam === "splice" || modeParam === "cabinet") {
      setMode(modeParam);
    }
  }, [page, searchParams, data]);

  const fibers = useMemo(() => data?.fibers ?? [], [data]);
  const locations = useMemo(() => data?.locations ?? [], [data]);
  const poles = useMemo(() => data?.poles ?? [], [data]);
  const sheaths = useMemo(() => data?.sheaths ?? [], [data]);
  const patchPanels = useMemo(() => data?.panels ?? [], [data]);
  const panelTies = useMemo(() => data?.panelTies ?? [], [data]);
  const panelPortFibers = useMemo(() => data?.panelPortFibers ?? [], [data]);
  const portJumpers = useMemo(() => data?.portJumpers ?? [], [data]);
  const [jumperForm, setJumperForm] = useState<{
    a_panel_id: number;
    a_port: number;
    a_rack?: string;
    a_panel?: string;
    b_panel_id: string;
    b_rack?: string;
    b_panel?: string;
    b_port: string;
    connector_type: string;
    length_feet: string;
    notes: string;
    id?: number;
    replace?: boolean;
  } | null>(null);
  const [labelChoice, setLabelChoice] = useState<{ labels: string[]; save: (label: string) => Promise<void> } | null>(null);
  const [highlightSheathIds, setHighlightSheathIds] = useState<number[]>([]);
  const splitters = useMemo(() => data?.splitters ?? [], [data]);
  const filtered = useMemo(
    () => fibers.filter((fiber) => matchesFilters(fiber, filters, locations, splitters)),
    [fibers, filters, locations, splitters],
  );
  const selectedFiber = fibers.find((fiber) => fiber.id === selectedFiberId) ?? null;
  const selectedLocation = locations.find((location) => location.id === selectedLocationId) ?? null;
  const selectedPole = poles.find((pole) => pole.id === selectedPoleId) ?? null;
  const selectedSheath = sheaths.find((sheath) => sheath.id === selectedSheathId) ?? null;

  const plantNeedle = plantQuery.trim().toLowerCase();
  const visiblePoles = poles.filter((pole) =>
    !plantNeedle ||
    [pole.pole_number, pole.owner, pole.pole_class, pole.address, pole.notes].join(" ").toLowerCase().includes(plantNeedle),
  );
  const visibleLocations = locations.filter((location) =>
    !plantNeedle ||
    [location.name, location.site_type, location.asset_id, location.mount_type, location.pole_number, location.capacity, location.splitter_slots, location.address, location.notes]
      .join(" ")
      .toLowerCase()
      .includes(plantNeedle),
  );
  const visibleSplitters = splitters.filter((splitter) =>
    !plantNeedle ||
    [splitter.splitter_id, splitter.name, splitter.size, splitter.host_location_name, splitter.host_site_type, splitter.rack, splitter.panel, splitter.slot, splitter.feeder_cable_id, splitter.feeder_fiber_number, splitter.feed_from_location_name, splitter.feed_from_custom, splitter.calix_shelf, splitter.calix_card, splitter.calix_port, splitter.notes]
      .join(" ")
      .toLowerCase()
      .includes(plantNeedle),
  );
  const visibleSheaths = sheaths.filter((sheath) =>
    !plantNeedle ||
    [sheath.cable_id, sheath.name, sheath.fiber_count, sheath.fiber_counts?.join(" "), sheath.cable_type, sheath.status, sheath.notes]
      .join(" ")
      .toLowerCase()
      .includes(plantNeedle),
  );
  const visiblePanels = patchPanels.filter((panel) =>
    !plantNeedle ||
    [panel.location_name, panel.rack, panel.panel, panel.port_count, panel.connector_type, panel.notes, panel.fiber_destination]
      .join(" ")
      .toLowerCase()
      .includes(plantNeedle),
  );

  const racks = useMemo(() => {
    const id = Number(panelLocationId);
    const values = new Set<string>();
    for (const fiber of fibers) {
      if (fiber.origin_location_id === id) values.add(fiber.origin_rack);
      if (fiber.term_location_id === id && fiber.term_rack) values.add(fiber.term_rack);
    }
    for (const panel of patchPanels) {
      if (panel.location_id === id) values.add(panel.rack);
    }
    return [...values].sort();
  }, [fibers, panelLocationId, patchPanels]);

  const panels = useMemo(() => {
    const id = Number(panelLocationId);
    const values = new Set<string>();
    for (const fiber of fibers) {
      if (fiber.origin_location_id === id && (!panelRack || fiber.origin_rack === panelRack)) values.add(fiber.origin_panel);
      if (fiber.term_location_id === id && fiber.term_rack === panelRack && fiber.term_panel) values.add(fiber.term_panel);
      for (const hop of fiber.path_hops ?? []) {
        if (hop.location_id === id && (!panelRack || hop.rack === panelRack)) values.add(hop.panel);
      }
    }
    for (const panel of patchPanels) {
      if (panel.location_id === id && panel.rack === panelRack) values.add(panel.panel);
    }
    return [...values].sort();
  }, [fibers, panelLocationId, panelRack, patchPanels]);

  const ports = useMemo(() => {
    const id = Number(panelLocationId);
    const occupied = new Map<string, FiberView>();
    const claim = (patch: string, fiber: FiberView) => {
      const key = padPort(patch);
      const current = occupied.get(key);
      if (!current || current.status === "Spare" || fiber.status !== "Spare") occupied.set(key, fiber);
    };
    for (const fiber of fibers) {
      if (fiber.origin_location_id === id && fiber.origin_rack === panelRack && fiber.origin_panel === panelPanel) {
        claim(fiber.origin_patch, fiber);
      }
      if (
        fiber.term_location_id === id &&
        fiber.term_rack === panelRack &&
        fiber.term_panel === panelPanel &&
        fiber.term_patch
      ) {
        claim(fiber.term_patch, fiber);
      }
      for (const hop of fiber.path_hops ?? []) {
        if (hop.location_id === id && hop.rack === panelRack && hop.panel === panelPanel) {
          claim(hop.patch, fiber);
        }
      }
    }
    const panelForPorts = patchPanels.find(
      (panel) => panel.location_id === id && panel.rack === panelRack && panel.panel === panelPanel,
    );
    if (panelForPorts) {
      for (let port = 1; port <= panelForPorts.port_count; port += 1) {
        const shown = fiberForTiedPort(fibers, panelTies, patchPanels, id, panelRack, panelPanel, String(port));
        if (shown) claim(String(port), shown);
      }
    }
    const configured = patchPanels.find(
      (panel) => panel.location_id === id && panel.rack === panelRack && panel.panel === panelPanel,
    );
    const maxNumeric = Math.max(
      configured?.port_count ?? 24,
      ...[...occupied.keys()].map((key) => (/^\d+$/.test(key) ? Number(key) : 0)),
    );
    return Array.from({ length: maxNumeric }, (_, index) => {
      const pos = String(index + 1).padStart(2, "0");
      return { pos, fiber: occupied.get(pos) ?? occupied.get(String(index + 1)) ?? null };
    });
  }, [fibers, panelLocationId, panelPanel, panelRack, panelTies, patchPanels]);

  const selectedPanel = patchPanels.find(
    (panel) =>
      panel.location_id === Number(panelLocationId) && panel.rack === panelRack && panel.panel === panelPanel,
  ) ?? null;

  async function saveLocation(value: Record<string, unknown>) {
    const saved = locationForm?.id
      ? await api<Location>(`/api/locations/${locationForm.id}`, { method: "PATCH", body: JSON.stringify(value) })
      : await api<Location>("/api/locations", { method: "POST", body: JSON.stringify(value) });
    setLocationForm(null);
    setLocationFormDraft(null);
    setMode("select");
    setSelectedLocationId(saved.id);
    setSelectedPoleId(null);
    setSelectedSheathId(null);
    setSelectedFiberId(null);
    setDrawerOpen(true);
    router.push(`/map?location=${saved.id}`);
    await reload();
  }

  async function savePole(value: Record<string, unknown>) {
    const saved = poleForm?.id
      ? await api<Pole>(`/api/poles/${poleForm.id}`, { method: "PATCH", body: JSON.stringify(value) })
      : await api<Pole>("/api/poles", { method: "POST", body: JSON.stringify(value) });
    setPoleForm(null);
    setPoleFormDraft(null);
    setMode("select");
    setSelectedPoleId(saved.id);
    setSelectedLocationId(null);
    setSelectedSheathId(null);
    setSelectedFiberId(null);
    setDrawerOpen(true);
    router.push(`/map?pole=${saved.id}`);
    await reload();
  }

  async function saveSheath(value: Record<string, unknown>) {
    if (sheathForm?.id) {
      await api(`/api/sheaths/${sheathForm.id}`, { method: "PATCH", body: JSON.stringify(value) });
    } else {
      await api("/api/sheaths", { method: "POST", body: JSON.stringify(value) });
    }
    setSheathForm(null);
    setDraftRoute([]);
    setDraftPoleIds([]);
    setMode("select");
    await reload();
  }

  async function savePanel(value: Record<string, unknown>) {
    if (panelForm?.id) {
      await api(`/api/panels/${panelForm.id}`, { method: "PATCH", body: JSON.stringify(value) });
    } else {
      await api("/api/panels", { method: "POST", body: JSON.stringify(value) });
    }
    setPanelForm(null);
    await reload();
  }

  async function saveSplitter(value: Record<string, unknown>) {
    if (splitterForm?.id) {
      await api(`/api/splitters/${splitterForm.id}`, { method: "PATCH", body: JSON.stringify(value) });
    } else {
      await api("/api/splitters", { method: "POST", body: JSON.stringify(value) });
    }
    setSplitterForm(null);
    await reload();
  }

  async function savePanelTie(value: Record<string, unknown>, keepLabel?: string) {
    const editing = panelTieForm && "id" in panelTieForm && panelTieForm.id;
    const result = await api<{ conflict?: boolean; labels?: string[] }>(
      editing ? `/api/panel-ties/${editing}` : "/api/panel-ties",
      { method: editing ? "PATCH" : "POST", body: JSON.stringify({ ...value, keep_label: keepLabel }) },
    );
    if (result.conflict && result.labels) {
      setLabelChoice({
        labels: result.labels,
        save: async (label) => { await savePanelTie(value, label); },
      });
      return;
    }
    setPanelTieForm(null);
    setLabelChoice(null);
    await reload();
  }

  async function assignPanelTie(tie: PanelTie) {
    const result = await api<{ created: number; skipped: number }>(`/api/panel-ties/${tie.id}/assign`, { method: "POST" });
    await reload();
    setNoticeKind("ok");
    setNotice(
      result.created
        ? `Assigned ${result.created} tied port${result.created === 1 ? "" : "s"} on ${panelTieRouteLabel(tie)}.`
        : `No spare tied ports were available on ${panelTieRouteLabel(tie)}.`,
    );
  }

  async function saveFiber(value: Record<string, unknown>) {
    const editing = fiberForm && "id" in fiberForm && fiberForm.id;
    if (Array.isArray(value.stops)) {
      await api("/api/circuits", {
        method: "POST",
        body: JSON.stringify({
          label: value.circuit_id,
          stops: value.stops,
          create_missing_ties: true,
          replace_label: value.replace_label,
          customer_id: value.customer_id,
          fiber_type: value.fiber_type,
          connector_type: value.connector_type,
          status: value.status,
          notes: value.notes,
          sheath_id: value.sheath_id,
          sheath_fiber_number: value.sheath_fiber_number,
        }),
      });
    } else if (editing) {
      await api(`/api/fibers/${editing}`, { method: "PATCH", body: JSON.stringify(value) });
    } else {
      await api("/api/fibers", { method: "POST", body: JSON.stringify(value) });
    }
    setFiberForm(null);
    await reload();
  }

  function sheathForFiber(fiber: FiberView | null): Sheath | null {
    if (!fiber?.sheath_id) return null;
    return sheaths.find((sheath) => sheath.id === fiber.sheath_id) ?? null;
  }

  function routeForSheath(sheath: Sheath | null): LatLng[] {
    if (!sheath) return [];
    if (mode === "edit" && sheath.id === selectedSheathId) return editRoute;
    return sheath.route;
  }

  function selectFiber(fiber: FiberView) {
    setSelectedFiberId(fiber.id);
    setSelectedSheathId(fiber.sheath_id);
    setSelectedLocationId(fiber.origin_location_id);
    setSelectedPoleId(null);
    router.push(`/map?fiber=${fiber.id}`);
    setDrawerOpen(true);
    const sheath = sheaths.find((item) => item.id === fiber.sheath_id);
    if (sheath) setEditRoute(sheath.route);
  }

  function viewPathOnMap(fiber: FiberView | null, sheath?: Sheath | null) {
    const routeSheath = sheath ?? sheathForFiber(fiber);
    if (fiber) {
      setSelectedFiberId(fiber.id);
      setSelectedLocationId(fiber.origin_location_id);
    }
    setSelectedSheathId(routeSheath?.id ?? fiber?.sheath_id ?? null);
    setSelectedPoleId(null);
    setDrawerOpen(true);
    const params = new URLSearchParams();
    if (fiber) params.set("fiber", String(fiber.id));
    if (routeSheath) params.set("sheath", String(routeSheath.id));
    const query = params.toString();
    router.push(query ? `/map?${query}` : "/map");
    setMode("select");
    if (routeSheath) setEditRoute(routeSheath.route);
  }

  function drawPathOnMap(sheath: Sheath | null) {
    setDrawerOpen(true);
    setSelectedPoleId(null);
    if (!sheath) {
      setMode("draw");
      setDraftRoute([]);
      setDraftPoleIds([]);
      router.push("/map?mode=draw");
      return;
    }
    setSelectedSheathId(sheath.id);
    setEditRoute(sheath.route);
    setMode("edit");
    router.push(`/map?sheath=${sheath.id}&mode=edit`);
  }

  function selectLocation(id: number) {
    setSelectedLocationId(id);
    setSelectedPoleId(null);
    setFilters((current) => ({ ...current, locationId: String(id) }));
    setDrawerOpen(true);
  }

  function openLocationScreen(id: number) {
    selectLocation(id);
    setLocationScreenOpen(true);
  }

  function openPanelMatrix(panel: PatchPanel) {
    setPanelLocationId(String(panel.location_id));
    setPanelRack(panel.rack);
    setPanelPanel(panel.panel);
    setSelectedPort(null);
    setSelectedFiberId(null);
    setLocationScreenOpen(false);
    const params = new URLSearchParams({
      location: String(panel.location_id),
      rack: panel.rack,
      panel: panel.panel,
    });
    router.push(`/panels?${params.toString()}`);
  }

  function selectPole(id: number) {
    setSelectedPoleId(id);
    setSelectedLocationId(null);
    setDrawerOpen(true);
  }

  function selectSheath(id: number) {
    setSelectedSheathId(id);
    setFilters((current) => ({ ...current, sheathId: String(id) }));
    setDrawerOpen(true);
    const sheath = sheaths.find((item) => item.id === id);
    if (sheath) setEditRoute(sheath.route);
  }

  function askDelete(title: string, message: string, confirmLabel: string, run: () => Promise<void>) {
    askConfirm(title, message, confirmLabel, run, true);
  }

  function askConfirm(title: string, message: string, confirmLabel: string, run: () => Promise<void>, destructive = false) {
    setConfirmStep(1);
    setDeleteCode("");
    setConfirmError("");
    setConfirmAction({ title, message, confirmLabel, run, destructive });
  }

  async function runConfirm() {
    if (!confirmAction) return;
    if (confirmAction.destructive && confirmStep === 1) {
      setConfirmStep(2);
      setConfirmError("");
      return;
    }
    if (confirmAction.destructive && deleteCode.trim() !== "3827") {
      setConfirmError("Enter code 3827 to delete.");
      return;
    }
    setConfirmBusy(true);
    try {
      await confirmAction.run();
      setConfirmAction(null);
      setConfirmStep(1);
      setDeleteCode("");
      setConfirmError("");
    } catch (err) {
      setNoticeKind("error");
      setNotice(err instanceof Error ? err.message : "The action failed");
      setConfirmAction(null);
    } finally {
      setConfirmBusy(false);
    }
  }

  if (!data && !error) {
    return <div className="panel-page">Loading fiber plant…</div>;
  }

  const stats = {
    locations: locations.length,
    poles: poles.length,
    sheaths: sheaths.length,
    fibers: fibers.length,
    splitters: splitters.length,
    active: fibers.filter((fiber) => fiber.status === "Active").length,
    spare: fibers.filter((fiber) => fiber.status === "Spare").length,
    fault: fibers.filter((fiber) => fiber.status === "Fault").length,
  };

  const linkedAtPole = selectedPole
    ? locations.filter((location) => location.pole_id === selectedPole.id)
    : [];
  const routesAtPole = selectedPole
    ? sheaths.filter((sheath) => sheath.pole_ids.includes(selectedPole.id))
    : [];

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <img className="brand-mark" src="/etc-logo.png" alt="ETC" />
          <StrandTraceMark />
          <div>
            <h1><StrandTraceWordmark /></h1>
            <p>Terminations, poles, splice cases, cabinets, PON splitters, and route overlays</p>
          </div>
        </div>
        <button className="btn menu-toggle" type="button" onClick={() => setMenuOpen((open) => !open)}>
          {menuOpen ? "Close menu" : "Menu"}
        </button>
        <nav className={`tabs ${menuOpen ? "open" : ""}`}>
          {NAV_PAGES.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`tab ${page === item.page ? "active" : ""}`}
              onClick={() => setMenuOpen(false)}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </header>

      <div className="stats">
        <span className="stat"><strong>{stats.locations}</strong>locations</span>
        <span className="stat"><strong>{stats.poles}</strong>poles</span>
        <span className="stat"><strong>{stats.sheaths}</strong>sheaths</span>
        <span className="stat"><strong>{stats.fibers}</strong>fiber records</span>
        <span className="stat"><strong>{stats.splitters}</strong>PON splitters</span>
        <span className="stat"><strong>{stats.active}</strong>active</span>
        <span className="stat"><strong>{stats.spare}</strong>spare</span>
        <span className="stat"><strong>{stats.fault}</strong>fault</span>
        {data?.samplePresent && <span className="muted">Sample Harborview plant loaded</span>}
        {notice && <span className={noticeKind === "error" ? "error" : "ok"}>{notice}</span>}
      </div>

      {error && <div className="panel-page error">{error}</div>}

      {page === "overview" && (
        <div className="panel-page">
          <h2>Plant overview</h2>
          <p className="muted">Open a category page to work with that part of the plant.</p>
          <div className="cards overview-cards">
            {NAV_PAGES.filter((item) => item.page !== "overview").map((item) => {
              const count =
                item.page === "map" ? stats.locations
                : item.page === "records" ? stats.fibers
                : item.page === "panels" ? patchPanels.length
                : item.page === "locations" ? stats.locations
                : item.page === "routes" ? stats.sheaths
                : item.page === "splitters" ? stats.splitters
                : stats.poles;
              return (
                <Link key={item.href} href={item.href} className="card clickable overview-card">
                  <h3>{item.label}</h3>
                  <p>{count} {item.page === "map" ? "sites on the map" : "records"}</p>
                </Link>
              );
            })}
          </div>
          <div className="row-actions">
            <button className="btn primary" onClick={() => setFiberForm({})}>New circuit</button>
            <button className="btn" onClick={() => downloadUrl("/api/export/excel-template")}>Download Excel template</button>
            <label className="btn primary">
              Import Excel
              <input
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.csv,text/csv"
                hidden
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  try {
                    const body = new FormData();
                    body.append("file", file);
                    const result = await api<{ created: number; updated: number; unchanged: number; errors: string[] }>("/api/import/excel", {
                      method: "POST",
                      body,
                    });
                    setNoticeKind(result.errors.length ? "error" : "ok");
                    setNotice(`Imported ${result.created} new, ${result.updated} updated, and ${result.unchanged} unchanged records${result.errors.length ? `. ${result.errors.slice(0, 4).join(" ")}` : ""}`);
                    await reload();
                  } catch (err) {
                    setNoticeKind("error");
                    setNotice(err instanceof Error ? err.message : "Could not import that spreadsheet");
                  }
                  event.target.value = "";
                }}
              />
            </label>
            {data?.samplePresent ? (
              <button
                className="btn danger"
                onClick={() =>
                  askDelete(
                    "Clear sample data?",
                    "This deletes the sample Harborview locations, poles, sheaths, panels, PON splitters, and fiber records. Records you added yourself stay in place.",
                    "Clear sample data",
                    async () => {
                      await api("/api/sample", { method: "POST", body: JSON.stringify({ action: "clear" }) });
                      setSelectedLocationId(null);
                      setSelectedPoleId(null);
                      setSelectedSheathId(null);
                      setSelectedFiberId(null);
                      await reload();
                      setNoticeKind("ok");
                      setNotice("Sample Harborview plant cleared.");
                    },
                  )
                }
              >
                Clear sample data
              </button>
            ) : (
              <button
                className="btn"
                onClick={async () => {
                  await api("/api/sample", { method: "POST", body: JSON.stringify({ action: "reseed" }) });
                  await reload();
                  setNoticeKind("ok");
                  setNotice("Sample Harborview plant reloaded.");
                }}
              >
                Reload sample data
              </button>
            )}
          </div>
        </div>
      )}

      {page === "map" && (
        <div className={`map-layout ${drawerOpen ? "" : "collapsed"}`}>
          <div className="map-pane">
            <MapCanvas
              locations={locations}
              poles={poles}
              sheaths={sheaths}
              fibers={fibers}
              splitters={splitters}
              layer={layer}
              plantLayers={plantLayers}
              mode={mode}
              selectedLocationId={selectedLocationId}
              selectedLocation={selectedLocation}
              selectedPoleId={selectedPoleId}
              selectedSheathId={selectedSheathId}
              highlightSheathIds={highlightSheathIds}
              selectedFiber={selectedFiber}
              draftRoute={draftRoute}
              editRoute={editRoute}
              onSelectLocation={openLocationScreen}
              onSelectPole={selectPole}
              onSelectSheath={selectSheath}
              onPlace={(lat, lng) => {
                if (mode === "pole") {
                  setPoleForm({ ...(poleFormDraft ?? {}), latitude: lat, longitude: lng });
                  setPoleFormDraft(null);
                } else if (mode === "splice") {
                  setLocationForm({
                    site_type: "Splice Case",
                    mount_type: "Aerial/Pole",
                    ...(locationFormDraft ?? {}),
                    latitude: lat,
                    longitude: lng,
                  });
                  setLocationFormDraft(null);
                } else if (mode === "cabinet") {
                  setLocationForm({
                    site_type: "Fiber Cabinet",
                    mount_type: "Pad",
                    ...(locationFormDraft ?? {}),
                    latitude: lat,
                    longitude: lng,
                  });
                  setLocationFormDraft(null);
                } else {
                  setLocationForm({
                    site_type: "Building",
                    ...(locationFormDraft ?? {}),
                    latitude: lat,
                    longitude: lng,
                  });
                  setLocationFormDraft(null);
                }
                setMode("select");
              }}
              onDrawPoint={(lat, lng, poleId) => {
                if (mode === "edit") {
                  setEditRoute((current) => [...current, [lat, lng]]);
                  return;
                }
                setDraftRoute((current) => [...current, [lat, lng]]);
                if (poleId != null) setDraftPoleIds((current) => (current.includes(poleId) ? current : [...current, poleId]));
              }}
              onMoveVertex={(index, lat, lng) =>
                setEditRoute((current) => current.map((point, i) => (i === index ? [lat, lng] : point)))
              }
            />
            <div className="map-controls">
              <div className="map-toolbar">
                <button className={`btn ${mode === "select" ? "primary" : ""}`} onClick={() => setMode("select")}>Select</button>
                <button className="btn" onClick={() => { setMode("select"); setPoleForm({}); }}>Add Pole</button>
                <button className="btn" onClick={() => { setMode("select"); setLocationForm({ site_type: "Splice Case", mount_type: "Aerial/Pole" }); }}>Add Splice Case</button>
                <button className="btn" onClick={() => { setMode("select"); setLocationForm({ site_type: "Fiber Cabinet", mount_type: "Pad", capacity: 144, splitter_slots: 4 }); }}>Add Fiber Cabinet</button>
                <button className="btn" onClick={() => { setMode("select"); setLocationForm({ site_type: "Building" }); }}>Add location</button>
                <button className={`btn ${mode === "draw" ? "primary" : ""}`} onClick={() => { setMode("draw"); setDraftRoute([]); setDraftPoleIds([]); }}>Draw route</button>
                {mode === "draw" && (
                  <>
                    <button className="btn gold" disabled={draftRoute.length < 2} onClick={() => setSheathForm({ route: draftRoute, pole_ids: draftPoleIds })}>Finish route</button>
                    <button className="btn" onClick={() => setDraftRoute((current) => current.slice(0, -1))}>Undo point</button>
                  </>
                )}
                {selectedSheath && mode !== "edit" && (
                  <button className="btn" onClick={() => { setMode("edit"); setEditRoute(selectedSheath.route); }}>Edit route</button>
                )}
                {mode === "edit" && selectedSheath && (
                  <button
                    className="btn gold"
                    onClick={async () => {
                      await api(`/api/sheaths/${selectedSheath.id}`, {
                        method: "PATCH",
                        body: JSON.stringify({
                          ...selectedSheath,
                          route: editRoute,
                          pole_ids: poleIdsForRoute(editRoute, poles),
                        }),
                      });
                      setMode("select");
                      await reload();
                    }}
                  >
                    Save route edits
                  </button>
                )}
                <button className="btn" onClick={() => setDrawerOpen((open) => !open)}>{drawerOpen ? "Hide records" : "Show records"}</button>
              </div>
              <div className="layer-bar">
                {(["street", "satellite", "hybrid", "dark"] as const).map((item) => (
                  <button key={item} className={`btn ${layer === item ? "primary" : ""}`} onClick={() => setLayer(item)}>
                    {item}
                  </button>
                ))}
              </div>
              <div className="plant-bar">
                {([
                  ["poles", "Poles"],
                  ["splices", "Splice Cases"],
                  ["cabinets", "Fiber Cabinets"],
                  ["hubs", "CO / POP"],
                  ["buildings", "Buildings"],
                ] as const).map(([id, label]) => (
                  <button
                    key={id}
                    className={`btn ${plantLayers[id] ? "primary" : ""}`}
                    onClick={() => setPlantLayers((current) => ({ ...current, [id]: !current[id] }))}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="map-hint">
              {mode === "pole" && "Tap the map to set the pole coordinates, then finish the form."}
              {mode === "splice" && "Tap the map to set the splice case coordinates, then finish the form."}
              {mode === "cabinet" && "Tap the map to set the fiber cabinet coordinates, then finish the form."}
              {mode === "place" && "Tap the map to set the location coordinates, then finish the form."}
              {mode === "draw" && "Click the map or a pole to add route vertices. Nearby poles snap into the route."}
              {mode === "edit" && "Drag vertices or click a pole to snap the route, then save."}
              {mode === "select" && "Add a pole or location from the form with coordinates or an address. You can also tap a marker to inspect it."}
            </div>
          </div>
          {drawerOpen && (
            <aside className="drawer panel-page">
              <div className="row-actions" style={{ marginTop: 0 }}>
                <button className="btn primary" onClick={() => setFiberForm({})}>Add fiber</button>
                <button className="btn" onClick={() => setFilters(emptyFilters)}>Clear filters</button>
              </div>
              <label className="field" style={{ margin: "10px 0" }}>
                Search
                <input value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} placeholder="Circuit, pole, case, cabinet, PON splitter, cable…" />
              </label>
              {selectedFiber && (
                <div className="card" style={{ marginBottom: 12 }}>
                  <h3>{selectedFiber.path_label || selectedFiber.circuit_id || "Selected fiber"}</h3>
                  <div className="muted">
                    {selectedFiber.origin_location_name} {selectedFiber.origin_rack}/{selectedFiber.origin_panel}/{selectedFiber.origin_patch}
                    {" → "}
                    {selectedFiber.term_location_name || "Dark / open"}
                  </div>
                  {tieForFiber(panelTies, patchPanels, selectedFiber) && (
                    <div className="muted">Route {panelTieRouteLabel(tieForFiber(panelTies, patchPanels, selectedFiber)!)}</div>
                  )}
                  <PathDistanceReadout
                    route={routeForSheath(sheathForFiber(selectedFiber))}
                    cableId={selectedFiber.cable_id}
                    missingLabel={
                      selectedFiber.sheath_id
                        ? "This port's sheath has no mapped route yet. Draw the path on the map to calculate distance."
                        : "This fiber has no sheath assigned, so there is no mapped path to measure."
                    }
                    onViewPath={() => viewPathOnMap(selectedFiber)}
                    onDrawPath={() => drawPathOnMap(sheathForFiber(selectedFiber))}
                  />
                  <CircuitExportActions fiberId={selectedFiber.id} label={selectedFiber.path_label || selectedFiber.circuit_id} />
                </div>
              )}
              {selectedSheath && (
                <div className="card" style={{ marginBottom: 12 }}>
                  <h3>{selectedSheath.cable_id}</h3>
                  <div className="muted">{selectedSheath.name}</div>
                  <p>{formatFiberCounts(selectedSheath.fiber_counts?.length ? selectedSheath.fiber_counts : [selectedSheath.fiber_count])} · {selectedSheath.cable_type} · {selectedSheath.status}</p>
                  <div className="muted">
                    Utilization: {fibers.filter((fiber) => fiber.sheath_id === selectedSheath.id).length} / {selectedSheath.fiber_count} fibers assigned
                    {" · "}
                    {fibers.filter((fiber) => fiber.sheath_id === selectedSheath.id && fiber.status === "Active").length} active
                  </div>
                  <PathDistanceReadout
                    route={routeForSheath(selectedSheath)}
                    cableId={selectedSheath.cable_id}
                    missingLabel="This route has no mapped path yet. Draw the waypoints on the map to calculate distance."
                    onDrawPath={() => drawPathOnMap(selectedSheath)}
                  />
                  <div className="row-actions">
                    <button className="btn" onClick={() => { setSheathForm(selectedSheath); setEditRoute(selectedSheath.route); }}>Edit cable size</button>
                    <button className="btn" onClick={() => { setMode("edit"); setEditRoute(selectedSheath.route); }}>Edit route</button>
                  </div>
                  {selectedSheath.pole_ids.length > 0 && (
                    <div className="muted">
                      Poles: {selectedSheath.pole_ids.map((id) => poles.find((pole) => pole.id === id)?.pole_number).filter(Boolean).join(", ")}
                    </div>
                  )}
                </div>
              )}
              {selectedPole && (
                <div className="card" style={{ marginBottom: 12 }}>
                  <h3>Pole {selectedPole.pole_number}</h3>
                  <div className="muted">{selectedPole.owner || "Owner not set"} · {selectedPole.pole_class || "Class not set"}</div>
                  <p>{selectedPole.address}</p>
                  <p>{selectedPole.notes}</p>
                  <div className="muted">{selectedPole.latitude.toFixed(5)}, {selectedPole.longitude.toFixed(5)}</div>
                  <div className="muted">
                    {linkedAtPole.length} linked splice cases / cabinets · {routesAtPole.length} routes
                  </div>
                  {linkedAtPole.map((location) => (
                    <div key={location.id} className="muted">{location.asset_id || location.name} · {location.site_type}</div>
                  ))}
                  {routesAtPole.map((sheath) => (
                    <div key={sheath.id} className="muted">{sheath.cable_id} · {sheath.name}</div>
                  ))}
                  <div className="row-actions">
                    <button className="btn" onClick={() => setPoleForm(selectedPole)}>Edit</button>
                    <button
                      className="btn danger"
                      onClick={async () => {
                        askDelete(
                          `Delete pole ${selectedPole.pole_number}?`,
                          "This removes the pole from the plant map.",
                          "Delete pole",
                          async () => {
                            await api(`/api/poles/${selectedPole.id}`, { method: "DELETE" });
                            setSelectedPoleId(null);
                            await reload();
                            setNoticeKind("ok");
                            setNotice(`Deleted pole ${selectedPole.pole_number}.`);
                          },
                        );
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              )}
              {selectedLocation && (
                <div className="card" style={{ marginBottom: 12 }}>
                  <h3>{selectedLocation.asset_id || selectedLocation.name}</h3>
                  <div className="muted">{selectedLocation.site_type} · {selectedLocation.name}</div>
                  {selectedLocation.mount_type && <div className="muted">Mount: {selectedLocation.mount_type}</div>}
                  {selectedLocation.pole_number && <div className="muted">Pole {selectedLocation.pole_number}</div>}
                  {selectedLocation.capacity != null && <div className="muted">Capacity: {selectedLocation.capacity} ports / fibers</div>}
                  {selectedLocation.splitter_slots != null && <div className="muted">PON splitter slots: {selectedLocation.splitter_slots}</div>}
                  <p>{selectedLocation.address}</p>
                  <p>{selectedLocation.notes}</p>
                  <div className="muted">
                    {fibers.filter((fiber) => fiber.origin_location_id === selectedLocation.id || fiber.term_location_id === selectedLocation.id).length} fibers leave from or terminate here
                  </div>
                  <div className="muted">
                    {sheaths.filter((sheath) => sheath.from_location_id === selectedLocation.id || sheath.to_location_id === selectedLocation.id).length} routes start or end here
                  </div>
                  <div className="muted">
                    {locationInventoryLabel(
                      panelsAtLocation(patchPanels, selectedLocation.id).length,
                      splittersAtLocation(splitters, selectedLocation.id).length,
                    )}
                  </div>
                  <LocationDetail
                    location={selectedLocation}
                    panels={patchPanels}
                    splitters={splitters}
                    fibers={fibers}
                    panelTies={panelTies}
                    panelPortFibers={panelPortFibers}
                    portJumpers={portJumpers}
                    onAddJumper={(panel) => setJumperForm({
                      a_panel_id: panel.id,
                      a_port: 1,
                      b_panel_id: "",
                      b_port: "",
                      connector_type: panel.connector_type || "LC/UPC",
                      length_feet: "",
                      notes: "",
                    })}
                    onOpenPanel={openPanelMatrix}
                    onAddPanel={() => setPanelForm({
                      location_id: selectedLocation.id,
                      port_count: 24,
                      connector_type: "LC/UPC",
                    })}
                    onAddSplitter={() => setSplitterForm({
                      host_location_id: selectedLocation.id,
                      size: selectedLocation.site_type === "Fiber Cabinet" ? "1x32" : "1x8",
                    })}
                    onEditSplitter={(splitter) => setSplitterForm(splitter)}
                    onAddTie={() => setPanelTieForm({})}
                    onEditTie={(tie) => setPanelTieForm(tie)}
                    onAssignTie={(tie) => {
                      askConfirm(
                        "Assign spare tied ports?",
                        `This creates spare fiber records for unused ports on ${panelTieLabel(tie)}. Ports or sheath fibers that are already assigned stay unchanged.`,
                        "Assign spare ports",
                        async () => { await assignPanelTie(tie); },
                      );
                    }}
                    onDeleteTie={(tie) => {
                      askDelete(
                        "Delete this panel tie?",
                        "Fiber records already assigned to those ports stay in place.",
                        "Delete panel tie",
                        async () => {
                          await api(`/api/panel-ties/${tie.id}`, { method: "DELETE" });
                          await reload();
                          setNoticeKind("ok");
                          setNotice("Deleted the panel tie.");
                        },
                      );
                    }}
                  />
                  <div className="row-actions">
                    <button className="btn" onClick={() => setLocationForm(selectedLocation)}>Edit</button>
                    <button className="btn" onClick={() => setSplitterForm({ host_location_id: selectedLocation.id, size: "1x8" })}>Add PON splitter</button>
                    <button
                      className="btn danger"
                      onClick={async () => {
                        askDelete(
                          "Delete this location?",
                          selectedLocation.is_sample
                            ? "Sample fiber records, panels, and PON splitters at this site will also be removed. Records you added yourself stay in place."
                            : "Fiber records at this site must be reassigned or deleted first.",
                          "Delete location",
                          async () => {
                            await api(`/api/locations/${selectedLocation.id}`, { method: "DELETE" });
                            setSelectedLocationId(null);
                            await reload();
                            setNoticeKind("ok");
                            setNotice(`Deleted ${selectedLocation.name}.`);
                          },
                        );
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              )}
              {filters.q.trim() && splitters.filter((splitter) =>
                [splitter.splitter_id, splitter.name, splitter.size, splitter.host_location_name]
                  .join(" ")
                  .toLowerCase()
                  .includes(filters.q.trim().toLowerCase()),
              ).map((splitter) => (
                <div key={`search-splitter-${splitter.id}`} className="card" style={{ marginBottom: 12 }}>
                  <h3>{splitter.splitter_id}</h3>
                  <div className="muted">{splitter.size} · {splitter.host_location_name}</div>
                  {splitterFeederLabel(splitter) && <div className="muted">{splitterFeederLabel(splitter)}</div>}
                  <div className="row-actions">
                    <button className="btn" onClick={() => openLocationScreen(splitter.host_location_id)}>Open host</button>
                    <button className="btn" onClick={() => setSplitterForm(splitter)}>Edit</button>
                  </div>
                </div>
              ))}
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>Circuit</th><th>Origin</th><th>Fiber</th></tr>
                  </thead>
                  <tbody>
                    {filtered.map((fiber) => (
                      <tr key={fiber.id} className={fiber.id === selectedFiberId ? "selected" : ""} onClick={() => selectFiber(fiber)}>
                        <td>
                          <div>{fiber.path_label || fiber.circuit_id || "Untitled"}</div>
                          <span className={`status ${fiber.status}`}>{fiber.status}</span>
                        </td>
                        <td>
                          <div>{fiber.origin_location_name}</div>
                          <div className="muted">{fiber.origin_rack}/{fiber.origin_panel}/{fiber.origin_patch}</div>
                        </td>
                        <td><FiberColor fiberNumber={originFiberDisplay(fiber, patchPanels, panelPortFibers, panelTies).fiberNumber} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </aside>
          )}
        </div>
      )}

      {page === "records" && (
        <div className="panel-page">
          <div className="row-actions" style={{ marginTop: 0, marginBottom: 12 }}>
            <button className="btn primary" onClick={() => setFiberForm({})}>New circuit</button>
            <button className="btn" onClick={() => setFiberForm({})}>Add record</button>
            <button className="btn" onClick={() => setFilters(emptyFilters)}>Clear filters</button>
            <button className="btn" onClick={() => downloadUrl("/api/export/csv")}>Export CSV</button>
            <button className="btn" onClick={() => downloadUrl("/api/export/excel-template")}>Excel template</button>
            <label className="btn">
              Import Excel
              <input
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.csv,text/csv"
                hidden
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  try {
                    const body = new FormData();
                    body.append("file", file);
                    const result = await api<{ created: number; updated: number; unchanged: number; errors: string[] }>("/api/import/excel", {
                      method: "POST",
                      body,
                    });
                    setImportMessage(`Imported ${result.created} new, ${result.updated} updated, and ${result.unchanged} unchanged records${result.errors.length ? `. ${result.errors.join(" ")}` : ""}`);
                    await reload();
                  } catch (err) {
                    setImportMessage(err instanceof Error ? err.message : "Could not import that spreadsheet");
                  }
                  event.target.value = "";
                }}
              />
            </label>
            <label className="btn">
              Import CSV
              <input
                type="file"
                accept=".csv,text/csv"
                hidden
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  try {
                    const body = new FormData();
                    body.append("file", file);
                    const result = await api<{ created: number; updated: number; unchanged: number; errors: string[] }>("/api/import/excel", {
                      method: "POST",
                      body,
                    });
                    setImportMessage(`Imported ${result.created} new, ${result.updated} updated, and ${result.unchanged} unchanged records${result.errors.length ? `. ${result.errors.join(" ")}` : ""}`);
                    await reload();
                  } catch (err) {
                    setImportMessage(err instanceof Error ? err.message : "Could not import that CSV");
                  }
                  event.target.value = "";
                }}
              />
            </label>
            <button className="btn" onClick={() => downloadUrl("/api/export/plant-csv")}>Export plant CSV</button>
            <button className="btn" onClick={() => downloadUrl("/api/export/geojson")}>Export GeoJSON</button>
            <button className="btn" onClick={() => downloadUrl("/api/export/kml")}>Export KML</button>
          </div>
          {importMessage && <p className="ok">{importMessage}</p>}
          {selectedFiber && (
            <div className="card" style={{ marginBottom: 12 }}>
              <h3>{selectedFiber.path_label || selectedFiber.circuit_id || "Selected fiber"}</h3>
              <div className="muted">{fiberPathLabel(selectedFiber, locations)}</div>
              {tieForFiber(panelTies, patchPanels, selectedFiber) && (
                <div className="muted">Route {panelTieRouteLabel(tieForFiber(panelTies, patchPanels, selectedFiber)!)}</div>
              )}
              <PathDistanceReadout
                route={sheathForFiber(selectedFiber)?.route}
                cableId={selectedFiber.cable_id}
                missingLabel={
                  selectedFiber.sheath_id
                    ? "This fiber's sheath has no mapped route yet. Draw the path on the map to calculate distance."
                    : "This fiber has no sheath assigned, so there is no mapped path to measure."
                }
                onViewPath={() => viewPathOnMap(selectedFiber)}
                onDrawPath={() => drawPathOnMap(sheathForFiber(selectedFiber))}
              />
              <div className="row-actions">
                <button className="btn" onClick={() => setFiberForm(selectedFiber)}>Edit record</button>
              </div>
              <CircuitExportActions fiberId={selectedFiber.id} label={selectedFiber.path_label || selectedFiber.circuit_id} />
              <div className="row-actions">
                <button className="btn" type="button" onClick={() => setFiberForm(selectedFiber)}>Edit circuit</button>
              </div>
            </div>
          )}
          <div className="filter-grid">
            <label className="field">Search<input value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} placeholder="Path label, circuit, pole, PON splitter, cable…" /></label>
            {(() => {
              const label = filters.q.trim().toLowerCase();
              const match = label
                ? fibers.find((fiber) => (fiber.path_label || fiber.circuit_id).toLowerCase() === label)
                : null;
              return match ? <CircuitExportActions fiberId={match.id} label={match.path_label || match.circuit_id} /> : null;
            })()}
            <label className="field">Location
              <select value={filters.locationId} onChange={(e) => setFilters({ ...filters, locationId: e.target.value })}>
                <option value="">All locations</option>
                {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
              </select>
            </label>
            <label className="field">Rack<input value={filters.rack} onChange={(e) => setFilters({ ...filters, rack: e.target.value })} /></label>
            <label className="field">Panel<input value={filters.panel} onChange={(e) => setFilters({ ...filters, panel: e.target.value })} /></label>
            <label className="field">Patch position<input value={filters.patch} onChange={(e) => setFilters({ ...filters, patch: e.target.value })} /></label>
            <label className="field">Sheath
              <select value={filters.sheathId} onChange={(e) => setFilters({ ...filters, sheathId: e.target.value })}>
                <option value="">All sheaths</option>
                {sheaths.map((sheath) => <option key={sheath.id} value={sheath.id}>{sheath.cable_id}</option>)}
              </select>
            </label>
            <label className="field">Fiber number<input value={filters.fiberNumber} onChange={(e) => setFilters({ ...filters, fiberNumber: e.target.value })} /></label>
            <label className="field">Status
              <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
                <option value="">All statuses</option>
                <option>Active</option><option>Spare</option><option>Reserved</option><option>Fault</option>
              </select>
            </label>
            <label className="field">Circuit<input value={filters.circuit} onChange={(e) => setFilters({ ...filters, circuit: e.target.value })} /></label>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Circuit</th><th>Status</th><th>Leaves from</th><th>Sheath / fiber</th><th>Terminates at</th><th></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((fiber) => (
                  <tr key={fiber.id} className={fiber.id === selectedFiberId ? "selected" : ""} onClick={() => setSelectedFiberId(fiber.id)}>
                    <td>
                      <div>{fiber.path_label || fiber.circuit_id || "—"}</div>
                      <div className="muted">{fiber.customer_id || "No customer"} · {fiber.fiber_type} · {patchPanels.find((panel) => panel.location_id === fiber.origin_location_id && panel.rack === fiber.origin_rack && panel.panel === fiber.origin_panel)?.connector_type || fiber.connector_type}</div>
                    </td>
                    <td><span className={`status ${fiber.status}`}>{fiber.status}</span></td>
                    <td>
                      <div>{fiber.origin_location_name}</div>
                      <div className="muted">Rack {fiber.origin_rack} · Panel {fiber.origin_panel} · Pos {fiber.origin_patch}</div>
                      {(fiber.path_hops ?? []).length > 0 && (
                        <div className="muted">{fiberPathLabel(fiber, locations)}</div>
                      )}
                    </td>
                    <td>
                      <div>{originFiberDisplay(fiber, patchPanels, panelPortFibers, panelTies).cableId || fiber.cable_id || "No sheath"}</div>
                      {tieForFiber(panelTies, patchPanels, fiber) && (
                        <div className="muted">{panelTieRouteLabel(tieForFiber(panelTies, patchPanels, fiber)!)}</div>
                      )}
                      <FiberColor fiberNumber={originFiberDisplay(fiber, patchPanels, panelPortFibers, panelTies).fiberNumber} />
                    </td>
                    <td>
                      <div>{fiber.term_location_name || "Dark / open"}</div>
                      <div className="muted">
                        {fiber.term_location_name
                          ? `Rack ${fiber.term_rack || "—"} · Panel ${fiber.term_panel || "—"} · Pos ${fiber.term_patch || "—"}`
                          : "No far-end patch"}
                      </div>
                    </td>
                    <td>
                      <div className="row-actions" style={{ marginTop: 0 }}>
                        <button className="btn" onClick={() => selectFiber(fiber)}>Map</button>
                        <button className="btn" onClick={() => setFiberForm(fiber)}>Edit</button>
                        <button
                          className="btn danger"
                          onClick={async () => {
                            askDelete(
                              "Delete this fiber record?",
                              fiber.circuit_id ? `Circuit ${fiber.circuit_id} will be removed.` : "This fiber record will be removed.",
                              "Delete record",
                              async () => {
                                await api(`/api/fibers/${fiber.id}`, { method: "DELETE" });
                                await reload();
                                setNoticeKind("ok");
                                setNotice("Deleted the fiber record.");
                              },
                            );
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {page === "panels" && (
        <div className="panel-page">
          <div className="row-actions" style={{ marginTop: 0, marginBottom: 12 }}>
            <button
              className="btn primary"
              onClick={() => setPanelForm({
                location_id: panelLocationId ? Number(panelLocationId) : undefined,
                rack: panelRack,
                panel: panelPanel,
                port_count: selectedPanel?.port_count ?? 24,
                connector_type: selectedPanel?.connector_type ?? "LC/UPC",
              })}
            >
              Add patch panel
            </button>
            <button className="btn" onClick={() => setPanelTieForm(selectedPanel ? { a_panel_id: selectedPanel.id } : {})}>
              Tie panels
            </button>
            {selectedPanel && (
              <button className="btn" onClick={() => setPanelFiberBatch(selectedPanel)}>
                Batch set fibers
              </button>
            )}
            {selectedPanel && (
              <>
                <button className="btn" onClick={() => setPanelForm(selectedPanel)}>Edit panel</button>
                <button
                  className="btn danger"
                  onClick={() =>
                    askDelete(
                      `Delete panel ${selectedPanel.rack}/${selectedPanel.panel}?`,
                      "This removes the patch panel record. Fiber assignments on those ports stay in place.",
                      "Delete panel",
                      async () => {
                        await api(`/api/panels/${selectedPanel.id}`, { method: "DELETE" });
                        setPanelPanel("");
                        await reload();
                        setNoticeKind("ok");
                        setNotice(`Deleted panel ${selectedPanel.rack}/${selectedPanel.panel}.`);
                      },
                    )
                  }
                >
                  Delete panel
                </button>
              </>
            )}
          </div>
          <div className="filter-grid">
            <label className="field">Location
              <select value={panelLocationId} onChange={(e) => { setPanelLocationId(e.target.value); setPanelRack(""); setPanelPanel(""); setSelectedPort(null); setSelectedFiberId(null); }}>
                <option value="">Select location</option>
                {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
              </select>
            </label>
            <label className="field">Rack
              <select value={panelRack} onChange={(e) => { setPanelRack(e.target.value); setPanelPanel(""); setSelectedPort(null); setSelectedFiberId(null); }}>
                <option value="">Select rack</option>
                {racks.map((rack) => <option key={rack}>{rack}</option>)}
              </select>
            </label>
            <label className="field">Panel
              <select value={panelPanel} onChange={(e) => { setPanelPanel(e.target.value); setSelectedPort(null); setSelectedFiberId(null); }}>
                <option value="">Select panel</option>
                {panels.map((panel) => {
                  const configured = patchPanels.find(
                    (item) => item.location_id === Number(panelLocationId) && item.rack === panelRack && item.panel === panel,
                  );
                  return (
                    <option key={panel} value={panel}>
                      {configured ? panelChoiceLabel(configured) : panel}
                    </option>
                  );
                })}
              </select>
            </label>
          </div>
          <div className="legend">
            <span>Click a spare port to add a fiber. Click an occupied port to show its mapped path distance.</span>
            {panelLocationId && (
              <div className="panel-place">
                <span>{locations.find((location) => String(location.id) === panelLocationId)?.name}</span>
                {selectedPanel && <span>{panelPrimaryLabel(selectedPanel)}</span>}
                {selectedPanel && <span className="muted">{panelSecondaryLabel(selectedPanel)}</span>}
              </div>
            )}
            {panelLocationId && panelRack && panelPanel && (
              <span>
                Panel size: {selectedPanel ? `${selectedPanel.port_count} ports` : "not configured, showing 24 ports"}
                {selectedPanel?.connector_type ? ` · Connector: ${selectedPanel.connector_type}` : ""}
              </span>
            )}
            {selectedPanel?.notes && <span>Panel description: {selectedPanel.notes}</span>}
            {selectedPanel && tiesForPanel(panelTies, selectedPanel.id).map((tie) => (
              <span key={tie.id}>
                Tied to {tie.a_panel_id === selectedPanel.id ? `${tie.b_location_name} ${tie.b_rack}/${tie.b_panel}` : `${tie.a_location_name} ${tie.a_rack}/${tie.a_panel}`}
                {" "}· {panelTieRouteLabel(tie)}. Assigning a port fills the matching far-end port.
              </span>
            ))}
          </div>
          {panelLocationId && panelRack && panelPanel ? (
            <>
              {selectedPort && selectedPanel && (
                <PortPathCard
                  key={`${selectedPanel.id}-${selectedPort}`}
                  panel={selectedPanel}
                  port={selectedPort}
                  fiber={selectedFiber}
                  panels={patchPanels}
                  fibers={fibers}
                  ties={panelTies}
                  jumpers={portJumpers}
                  sheaths={sheaths}
                  locations={locations}
                  maps={panelPortFibers}
                  onAssignPortFibers={(panel) => setPanelFiberBatch(panel)}
                  onEditFiber={() => selectedFiber && setFiberForm(selectedFiber)}
                  onAddJumper={() => setJumperForm({
                    a_panel_id: selectedPanel.id,
                    a_port: Number(selectedPort),
                    b_panel_id: "",
                    b_port: "",
                    connector_type: selectedPanel.connector_type || "LC/UPC",
                    length_feet: "",
                    notes: "",
                  })}
                  onEditJumper={(jumper) => setJumperForm({
                    id: jumper.id,
                    a_panel_id: jumper.a_panel_id,
                    a_port: jumper.a_port,
                    b_panel_id: String(jumper.b_panel_id),
                    b_port: String(jumper.b_port),
                    connector_type: jumper.connector_type,
                    length_feet: jumper.length_feet == null ? "" : String(jumper.length_feet),
                    notes: jumper.notes,
                  })}
                  onDeleteJumper={(jumper) => askDelete(
                    "Delete this jumper?",
                    "The two ports will no longer be tied together.",
                    "Delete jumper",
                    async () => {
                      await api(`/api/port-jumpers/${jumper.id}`, { method: "DELETE" });
                      await reload();
                      setNoticeKind("ok");
                      setNotice("Deleted the jumper.");
                    },
                  )}
                  onOpenPort={(panel, port) => {
                    openPanelMatrix(panel);
                    setSelectedPort(padPort(String(port)));
                    const fiber = fibers.find((item) =>
                      (item.origin_location_id === panel.location_id && item.origin_rack === panel.rack && item.origin_panel === panel.panel && padPort(item.origin_patch) === padPort(String(port))) ||
                      (item.term_location_id === panel.location_id && item.term_rack === panel.rack && item.term_panel === panel.panel && item.term_patch && padPort(item.term_patch) === padPort(String(port))),
                    );
                    setSelectedFiberId(fiber?.id ?? null);
                  }}
                  onSaveLabel={async (pathId, label) => {
                    await api(`/api/paths/${pathId}`, { method: "PATCH", body: JSON.stringify({ label }) });
                    await reload();
                    setNoticeKind("ok");
                    setNotice(`Path label ${label} is now the same on every port along this path.`);
                  }}
                  onViewPath={(trace) => {
                    setHighlightSheathIds(trace.sheathIds);
                    viewPathOnMap(selectedFiber, sheaths.find((sheath) => sheath.id === trace.sheathIds[0]) ?? null);
                  }}
                />
              )}
              <div className="port-grid">
                {ports.map((port) => (
                  <button
                    key={port.pos}
                    className={`port ${port.fiber ? "occupied" : ""} ${port.fiber?.status === "Fault" ? "fault" : ""} ${port.fiber?.status === "Reserved" ? "reserved" : ""} ${selectedPort === port.pos ? "selected" : ""}`}
                    onClick={() => {
                      setSelectedPort(port.pos);
                      if (port.fiber) {
                        setSelectedFiberId(port.fiber.id);
                        setSelectedSheathId(port.fiber.sheath_id);
                      } else {
                        setSelectedFiberId(null);
                        setFiberForm({
                          origin_location_id: Number(panelLocationId),
                          origin_rack: panelRack,
                          origin_panel: panelPanel,
                          origin_patch: port.pos,
                          status: "Spare",
                          connector_type: selectedPanel?.connector_type || "LC/UPC",
                        });
                      }
                    }}
                  >
                    <div className="pos">Pos {port.pos}</div>
                    {(() => {
                      const mapped = sheathFiberForPort({
                        panel: selectedPanel,
                        port: port.pos,
                        fiber: port.fiber,
                        maps: panelPortFibers,
                        ties: panelTies,
                        panels: patchPanels,
                      });
                      return mapped.fiberNumber != null ? (
                        <div className="port-fiber">
                          <FiberColor fiberNumber={mapped.fiberNumber} />
                          <span>F#{mapped.fiberNumber}</span>
                        </div>
                      ) : (
                        <div className="meta">F# —</div>
                      );
                    })()}
                    <div className="meta">{port.fiber ? `${port.fiber.path_label || port.fiber.circuit_id || "Assigned"} · ${port.fiber.status}` : "Spare"}</div>
                    {selectedPanel && jumperForPort(portJumpers, selectedPanel.id, Number(port.pos)) && (
                      <div className="meta">
                        Jumpered{jumperForPort(portJumpers, selectedPanel.id, Number(port.pos))?.path_label
                          ? ` · ${jumperForPort(portJumpers, selectedPanel.id, Number(port.pos))?.path_label}`
                          : ""}
                      </div>
                    )}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="muted">Choose a location, rack, and panel to open the port matrix.</p>
          )}
          <h2 style={{ marginTop: 24 }}>Patch panel inventory</h2>
            <>
              <div className="row-actions" style={{ marginTop: 0, marginBottom: 12 }}>
                <button className="btn primary" onClick={() => setPanelForm({ port_count: 24, connector_type: "LC/UPC" })}>
                  Add panel
                </button>
                <button className="btn" onClick={() => setPanelTieForm({})}>
                  Tie panels
                </button>
              </div>
              <label className="field" style={{ maxWidth: 420, marginBottom: 16 }}>
                Search panels
                <input value={plantQuery} onChange={(e) => setPlantQuery(e.target.value)} placeholder="Location, rack, panel, connector…" />
              </label>
              {visiblePanels.length === 0 ? (
                <p className="muted">No patch panels yet. Add a panel to set its location, rack, size, and connector type.</p>
              ) : (
                <div className="cards">
                  {visiblePanels.map((panel) => (
                    <div className="card" key={panel.id}>
                      <h3>{panel.location_name}</h3>
                      <div className="panel-destination">{panelPrimaryLabel(panel)}</div>
                      <div className="muted">{panelSecondaryLabel(panel)}</div>
                      <p>{panel.port_count} ports · {panel.connector_type || "LC/UPC"}</p>
                      {panel.notes && <div className="muted">Panel description: {panel.notes}</div>}
                      <div className="row-actions">
                        <button
                          className="btn"
                          onClick={() => {
                            setPanelLocationId(String(panel.location_id));
                            setPanelRack(panel.rack);
                            setPanelPanel(panel.panel);
                            setSelectedPort(null);
                            setSelectedFiberId(null);
                            openPanelMatrix(panel);
                          }}
                        >
                          Open ports
                        </button>
                        <button className="btn" onClick={() => setPanelForm(panel)}>Edit</button>
                        <button
                          className="btn danger"
                          onClick={() =>
                            askDelete(
                              `Delete panel ${panel.rack}/${panel.panel}?`,
                              "This removes the patch panel record. Fiber assignments on those ports stay in place.",
                              "Delete panel",
                              async () => {
                                await api(`/api/panels/${panel.id}`, { method: "DELETE" });
                                await reload();
                                setNoticeKind("ok");
                                setNotice(`Deleted panel ${panel.rack}/${panel.panel}.`);
                              },
                            )
                          }
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
        </div>
      )}

      {(page === "poles" || page === "locations" || page === "routes" || page === "splitters") && (
        <div className="panel-page">
          <>
          <div className="row-actions" style={{ marginTop: 0, marginBottom: 12 }}>
            {page === "poles" && <button className="btn primary" onClick={() => setPoleForm({})}>Add Pole</button>}
            {page === "locations" && (
              <>
                <button className="btn primary" onClick={() => setLocationForm({ site_type: "Splice Case", mount_type: "Aerial/Pole" })}>Add Splice Case</button>
                <button className="btn primary" onClick={() => setLocationForm({ site_type: "Fiber Cabinet", mount_type: "Pad", capacity: 144, splitter_slots: 4 })}>Add Fiber Cabinet</button>
                <button className="btn" onClick={() => setLocationForm({ site_type: "Building" })}>Add location</button>
              </>
            )}
            {page === "splitters" && <button className="btn primary" onClick={() => setSplitterForm({ size: "1x32" })}>Add PON Splitter</button>}
            {page === "routes" && <button className="btn" onClick={() => drawPathOnMap(null)}>Draw sheath on map</button>}
            <button className="btn" onClick={() => downloadUrl("/api/export/plant-csv")}>Export plant CSV</button>
            <button className="btn" onClick={() => downloadUrl("/api/export/geojson")}>Export GeoJSON</button>
            <button className="btn" onClick={() => downloadUrl("/api/export/kml")}>Export KML</button>
          </div>
          <label className="field" style={{ maxWidth: 420, marginBottom: 16 }}>
            Search
            <input value={plantQuery} onChange={(e) => setPlantQuery(e.target.value)} placeholder="Search this page…" />
          </label>
          {page === "poles" && (
          <>
          <h2>Poles</h2>
          <div className="cards">
            {visiblePoles.map((pole) => (
              <div className="card" key={pole.id}>
                <h3>Pole {pole.pole_number}</h3>
                <div className="muted">{pole.owner || "Owner not set"} · {pole.pole_class || "Class not set"}</div>
                <p>{pole.address}</p>
                <div className="muted">{pole.latitude.toFixed(5)}, {pole.longitude.toFixed(5)}</div>
                <div className="row-actions">
                  <button className="btn" onClick={() => { selectPole(pole.id); router.push(`/map?pole=${pole.id}`); }}>Map</button>
                  <button className="btn" onClick={() => setPoleForm(pole)}>Edit</button>
                  <button
                    className="btn danger"
                    onClick={async () => {
                      askDelete(
                        `Delete pole ${pole.pole_number}?`,
                        "This removes the pole from the plant map.",
                        "Delete pole",
                        async () => {
                          await api(`/api/poles/${pole.id}`, { method: "DELETE" });
                          await reload();
                          setNoticeKind("ok");
                          setNotice(`Deleted pole ${pole.pole_number}.`);
                        },
                      );
                    }}
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
          </>
          )}
          {page === "locations" && (
          <>
          <h2>Splice cases, cabinets, and sites</h2>
          <div className="cards">
            {visibleLocations.map((location) => (
              <div
                className={`card clickable ${selectedLocationId === location.id ? "selected" : ""}`}
                id={`location-card-${location.id}`}
                key={location.id}
                onClick={() => openLocationScreen(location.id)}
              >
                <h3>{location.asset_id || location.name}</h3>
                <div className="muted">{location.site_type} · {location.name}</div>
                {location.mount_type && <div className="muted">Mount: {location.mount_type}</div>}
                {location.pole_number && <div className="muted">Pole {location.pole_number}</div>}
                {location.capacity != null && <div className="muted">Capacity: {location.capacity} ports / fibers</div>}
                {location.splitter_slots != null && <div className="muted">PON splitter slots: {location.splitter_slots}</div>}
                <div className="inventory-badge">
                  {locationInventoryLabel(
                    panelsAtLocation(patchPanels, location.id).length,
                    splittersAtLocation(splitters, location.id).length,
                  )}
                </div>
                <p>{location.address}</p>
                <div className="muted">{location.latitude.toFixed(5)}, {location.longitude.toFixed(5)}</div>
                <div className="row-actions" onClick={(event) => event.stopPropagation()}>
                  <button className="btn" onClick={() => { selectLocation(location.id); router.push(`/map?location=${location.id}`); }}>Map</button>
                  <button className="btn" onClick={() => setLocationForm(location)}>Edit</button>
                  <button className="btn" onClick={() => setSplitterForm({ host_location_id: location.id, size: location.site_type === "Fiber Cabinet" ? "1x32" : "1x8" })}>Add PON splitter</button>
                  <button
                    className="btn danger"
                    onClick={async () => {
                      askDelete(
                        "Delete this location?",
                        location.is_sample
                          ? "This deletes the sample location and its related sample records."
                          : "Fiber records at this site must be reassigned or deleted first.",
                        "Delete location",
                        async () => {
                          await api(`/api/locations/${location.id}`, { method: "DELETE" });
                          await reload();
                          setNoticeKind("ok");
                          setNotice(`Deleted ${location.name}.`);
                        },
                      );
                    }}
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
          </>
          )}
          {page === "splitters" && (
          <>
          <h2>PON Splitters</h2>
          <div className="cards">
            {visibleSplitters.map((splitter) => (
              <div className="card" key={splitter.id}>
                <h3>{splitter.splitter_id}</h3>
                <div className="muted">{splitter.name || "Unnamed PON splitter"} · {splitter.size}</div>
                <p>{splitter.host_site_type} · {splitter.host_location_name}</p>
                <div className="muted">
                  Rack {splitter.rack || "—"} · Feeder Panel number {splitter.panel || "—"} · Patch panel position {splitter.slot || "—"}
                </div>
                {splitter.feeder_cable_id && (
                  <div className="muted">Feeder {splitter.feeder_cable_id} fiber {splitter.feeder_fiber_number ?? "—"}</div>
                )}
                {splitterFeederLabel(splitter) && (
                  <div className="muted">{splitterFeederLabel(splitter)}</div>
                )}
                <div className="splitter-port-list compact">
                  {(splitter.port_labels ?? []).map((label, index) => (
                    <div key={index} className="splitter-port-view">
                      <span>Port {index + 1}</span>
                      <span>{label || "Unlabeled"}</span>
                    </div>
                  ))}
                </div>
                <div className="row-actions">
                  <button className="btn" onClick={() => { selectLocation(splitter.host_location_id); router.push(`/map?location=${splitter.host_location_id}`); }}>Map</button>
                  <button className="btn" onClick={() => setSplitterForm(splitter)}>Edit</button>
                  <button
                    className="btn danger"
                    onClick={() =>
                      askDelete(
                        `Delete ${splitter.splitter_id}?`,
                        "This removes the PON splitter record.",
                        "Delete PON splitter",
                        async () => {
                          await api(`/api/splitters/${splitter.id}`, { method: "DELETE" });
                          await reload();
                          setNoticeKind("ok");
                          setNotice(`Deleted ${splitter.splitter_id}.`);
                        },
                      )
                    }
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
          </>
          )}
          {page === "routes" && (
          <>
          <h2>Cable sheaths and routes</h2>
          <div className="cards">
            {visibleSheaths.map((sheath) => (
              <div className="card" key={sheath.id}>
                <h3>{sheath.cable_id}</h3>
                <div className="muted">{sheath.name}</div>
                <p>{formatFiberCounts(sheath.fiber_counts?.length ? sheath.fiber_counts : [sheath.fiber_count])} · {sheath.cable_type} · {sheath.status}</p>
                <div className="muted">
                  Utilization: {fibers.filter((fiber) => fiber.sheath_id === sheath.id).length} / {sheath.fiber_count} assigned
                </div>
                <PathDistanceReadout
                  route={sheath.route}
                  cableId={sheath.cable_id}
                  missingLabel="This sheath has no mapped route yet."
                  onViewPath={() => { selectSheath(sheath.id); router.push(`/map?sheath=${sheath.id}`); }}
                  onDrawPath={() => drawPathOnMap(sheath)}
                />
                <div className="muted">{sheath.route.length} route points</div>
                {sheath.pole_ids.length > 0 && (
                  <div className="muted">
                    Poles: {sheath.pole_ids.map((id) => poles.find((pole) => pole.id === id)?.pole_number).filter(Boolean).join(", ")}
                  </div>
                )}
                <div className="row-actions">
                  <button className="btn" onClick={() => { selectSheath(sheath.id); router.push(`/map?sheath=${sheath.id}`); }}>Map</button>
                  <button className="btn" onClick={() => { setSheathForm(sheath); setEditRoute(sheath.route); }}>Edit</button>
                  <button
                    className="btn danger"
                    onClick={async () => {
                      askDelete(
                        "Delete this sheath?",
                        "Fiber records keep their other details.",
                        "Delete sheath",
                        async () => {
                          await api(`/api/sheaths/${sheath.id}`, { method: "DELETE" });
                          await reload();
                          setNoticeKind("ok");
                          setNotice(`Deleted sheath ${sheath.cable_id}.`);
                        },
                      );
                    }}
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
          </>
          )}
          </>
        </div>
      )}

      {poleForm && (
        <PoleForm
          initial={poleForm}
          onCancel={() => setPoleForm(null)}
          onSave={savePole}
          onDelete={() => {
            const pole = poleForm;
            if (!pole.id) return;
            setPoleForm(null);
            askDelete(
              `Delete pole ${pole.pole_number}?`,
              "This removes the pole from the plant map.",
              "Delete pole",
              async () => {
                await api(`/api/poles/${pole.id}`, { method: "DELETE" });
                await reload();
                setNoticeKind("ok");
                setNotice(`Deleted pole ${pole.pole_number}.`);
              },
            );
          }}
          onPlaceOnMap={(draft) => {
            setPoleForm(null);
            setPoleFormDraft(draft);
            router.push("/map?mode=pole");
            setMode("pole");
          }}
        />
      )}
      {locationForm && (
        <LocationForm
          initial={locationForm}
          poles={poles}
          onCancel={() => setLocationForm(null)}
          onSave={saveLocation}
          onDelete={() => {
            const location = locationForm;
            if (!location.id) return;
            setLocationForm(null);
            askDelete(
              "Delete this location?",
              location.is_sample
                ? "This deletes the sample location and its related sample records."
                : "Fiber records at this site must be reassigned or deleted first.",
              "Delete location",
              async () => {
                await api(`/api/locations/${location.id}`, { method: "DELETE" });
                await reload();
                setNoticeKind("ok");
                setNotice(`Deleted ${location.name}.`);
              },
            );
          }}
          onPlaceOnMap={(draft) => {
            setLocationForm(null);
            setLocationFormDraft(draft);
            const placeMode = draft.site_type === "Splice Case" ? "splice" : draft.site_type === "Fiber Cabinet" ? "cabinet" : "place";
            router.push(`/map?mode=${placeMode}`);
            setMode(placeMode);
          }}
        />
      )}
      {sheathForm && (
        <SheathForm
          initial={sheathForm}
          locations={locations}
          route={sheathForm.id ? editRoute : draftRoute}
          poleIds={sheathForm.id ? (sheathForm.pole_ids ?? poleIdsForRoute(editRoute, poles)) : draftPoleIds}
          poles={poles}
          onCancel={() => setSheathForm(null)}
          onSave={saveSheath}
          onDelete={() => {
            const sheath = sheathForm;
            if (!sheath.id) return;
            setSheathForm(null);
            askDelete(
              "Delete this sheath?",
              "Fiber records keep their other details.",
              "Delete sheath",
              async () => {
                await api(`/api/sheaths/${sheath.id}`, { method: "DELETE" });
                await reload();
                setNoticeKind("ok");
                setNotice(`Deleted sheath ${sheath.cable_id}.`);
              },
            );
          }}
        />
      )}
      {panelForm && (
        <PanelForm
          initial={panelForm}
          locations={locations}
          onCancel={() => setPanelForm(null)}
          onSave={savePanel}
          onDelete={() => {
            const panel = panelForm;
            if (!panel.id) return;
            setPanelForm(null);
            askDelete(
              `Delete panel ${panel.rack}/${panel.panel}?`,
              "This removes the patch panel record. Fiber assignments on those ports stay in place.",
              "Delete panel",
              async () => {
                await api(`/api/panels/${panel.id}`, { method: "DELETE" });
                await reload();
                setNoticeKind("ok");
                setNotice(`Deleted panel ${panel.rack}/${panel.panel}.`);
              },
            );
          }}
        />
      )}
      {splitterForm && (
        <SplitterForm
          initial={splitterForm}
          locations={locations}
          sheaths={sheaths}
          panels={patchPanels}
          fibers={fibers}
          jumpers={portJumpers}
          onCancel={() => setSplitterForm(null)}
          onSave={saveSplitter}
          onDelete={() => {
            const splitter = splitterForm;
            if (!splitter.id) return;
            setSplitterForm(null);
            askDelete(
              `Delete ${splitter.splitter_id}?`,
              "This removes the PON splitter record.",
              "Delete PON splitter",
              async () => {
                await api(`/api/splitters/${splitter.id}`, { method: "DELETE" });
                await reload();
                setNoticeKind("ok");
                setNotice(`Deleted ${splitter.splitter_id}.`);
              },
            );
          }}
        />
      )}
      {circuitBuilder && (
        <CircuitBuilder
          locations={locations}
          panels={patchPanels}
          ties={panelTies}
          fibers={fibers}
          jumpers={portJumpers}
          sheaths={sheaths}
          initialLabel={circuitBuilder.label}
          onCancel={() => setCircuitBuilder(null)}
          onSaved={async (label) => {
            setCircuitBuilder(null);
            await reload();
            setNoticeKind("ok");
            setNotice(`Saved circuit ${label}.`);
          }}
        />
      )}
      {fiberForm && (
        <FiberForm
          initial={"id" in fiberForm && fiberForm.id ? (fiberForm as FiberView) : null}
          preset={fiberForm}
          locations={locations}
          sheaths={sheaths}
          panels={patchPanels}
          panelTies={panelTies}
          panelPortFibers={panelPortFibers}
          fibers={fibers}
          jumpers={portJumpers}
          onCancel={() => setFiberForm(null)}
          onSave={saveFiber}
          onAssignPortFibers={(panel) => setPanelFiberBatch(panel)}
          onDelete={() => {
            const fiber = fiberForm;
            if (!("id" in fiber) || !fiber.id) return;
            setFiberForm(null);
            askDelete(
              "Delete this fiber record?",
              fiber.circuit_id ? `Circuit ${fiber.circuit_id} will be removed.` : "This fiber record will be removed.",
              "Delete record",
              async () => {
                await api(`/api/fibers/${fiber.id}`, { method: "DELETE" });
                await reload();
                setNoticeKind("ok");
                setNotice("Deleted the fiber record.");
              },
            );
          }}
        />
      )}
      {panelFiberBatch && (
        <PanelFiberBatchForm
          panel={panelFiberBatch}
          sheaths={sheaths}
          maps={panelPortFibers}
          stacked={Boolean(fiberForm)}
          onCancel={() => setPanelFiberBatch(null)}
          onSave={async (value) => {
            await api(`/api/panels/${panelFiberBatch.id}/port-fibers`, { method: "PUT", body: JSON.stringify(value) });
            setPanelFiberBatch(null);
            await reload();
            setNoticeKind("ok");
            setNotice(`Saved sheath fiber numbers for ${panelFiberBatch.rack}/${panelFiberBatch.panel}.`);
          }}
        />
      )}
      {panelTieForm && (
        <PanelTieForm
          initial={"id" in panelTieForm && panelTieForm.id ? (panelTieForm as PanelTie) : null}
          preset={panelTieForm}
          locations={locations}
          panels={patchPanels}
          sheaths={sheaths}
          fibers={fibers}
          jumpers={portJumpers}
          onCancel={() => setPanelTieForm(null)}
          onSave={savePanelTie}
          onDelete={() => {
            const tie = panelTieForm;
            if (!("id" in tie) || !tie.id) return;
            setPanelTieForm(null);
            askDelete(
              "Delete this panel tie?",
              "Fiber records already assigned to those ports stay in place.",
              "Delete panel tie",
              async () => {
                await api(`/api/panel-ties/${tie.id}`, { method: "DELETE" });
                await reload();
                setNoticeKind("ok");
                setNotice("Deleted the panel tie.");
              },
            );
          }}
        />
      )}
      {locationScreenOpen && selectedLocation && (
        <div className="location-screen" role="dialog" aria-modal="true" aria-labelledby="location-screen-title">
          <div className="location-screen-bar">
            <div>
              <h2 id="location-screen-title">{selectedLocation.asset_id || selectedLocation.name}</h2>
              <p className="muted">{selectedLocation.site_type} · {selectedLocation.name}</p>
              <p className="muted">{selectedLocation.address}</p>
              <div className="inventory-badge">
                {locationInventoryLabel(
                  panelsAtLocation(patchPanels, selectedLocation.id).length,
                  splittersAtLocation(splitters, selectedLocation.id).length,
                )}
              </div>
            </div>
            <button className="btn" type="button" onClick={() => setLocationScreenOpen(false)}>Close</button>
          </div>
          <LocationDetail
            location={selectedLocation}
            panels={patchPanels}
            splitters={splitters}
            fibers={fibers}
            panelTies={panelTies}
            panelPortFibers={panelPortFibers}
            portJumpers={portJumpers}
            onAddJumper={(panel) => setJumperForm({
              a_panel_id: panel.id,
              a_port: 1,
              b_panel_id: "",
              b_port: "",
              connector_type: panel.connector_type || "LC/UPC",
              length_feet: "",
              notes: "",
            })}
            onOpenPanel={openPanelMatrix}
            onAddPanel={() => setPanelForm({
              location_id: selectedLocation.id,
              port_count: 24,
              connector_type: "LC/UPC",
            })}
            onAddSplitter={() => setSplitterForm({
              host_location_id: selectedLocation.id,
              size: selectedLocation.site_type === "Fiber Cabinet" ? "1x32" : "1x8",
            })}
            onEditSplitter={(splitter) => setSplitterForm(splitter)}
            onAddTie={() => setPanelTieForm({})}
            onEditTie={(tie) => setPanelTieForm(tie)}
            onAssignTie={(tie) => {
              askConfirm(
                "Assign spare tied ports?",
                `This creates spare fiber records for unused ports on ${panelTieLabel(tie)}. Ports or sheath fibers that are already assigned stay unchanged.`,
                "Assign spare ports",
                async () => { await assignPanelTie(tie); },
              );
            }}
            onDeleteTie={(tie) => {
              askDelete(
                "Delete this panel tie?",
                "Fiber records already assigned to those ports stay in place.",
                "Delete panel tie",
                async () => {
                  await api(`/api/panel-ties/${tie.id}`, { method: "DELETE" });
                  await reload();
                  setNoticeKind("ok");
                  setNotice("Deleted the panel tie.");
                },
              );
            }}
          />
        </div>
      )}
      {jumperForm && (
        <div className="modal-backdrop">
          <form
            className="modal"
            onSubmit={async (event) => {
              event.preventDefault();
              const payload = {
                a_panel_id: jumperForm.a_panel_id,
                a_port: jumperForm.a_port,
                b_panel_id: Number(jumperForm.b_panel_id),
                b_port: Number(jumperForm.b_port),
                connector_type: jumperForm.connector_type,
                length_feet: jumperForm.length_feet,
                notes: jumperForm.notes,
              };
              const save = async (keepLabel?: string, replace = false) => {
                const result = await api<{ conflict?: boolean; labels?: string[] }>(
                  jumperForm.id ? `/api/port-jumpers/${jumperForm.id}` : "/api/port-jumpers",
                  { method: jumperForm.id ? "PATCH" : "POST", body: JSON.stringify({ ...payload, keep_label: keepLabel, replace: replace || jumperForm.replace === true }) },
                );
                if (result.conflict && result.labels) {
                  setLabelChoice({
                    labels: result.labels,
                    save: async (label) => {
                      await save(label, replace);
                    },
                  });
                  return;
                }
                setJumperForm(null);
                setLabelChoice(null);
                await reload();
                setNoticeKind("ok");
                setNotice("Saved the jumper. The path label is the same on every port along the path.");
              };
              try {
                await save();
              } catch (err) {
                const message = err instanceof Error ? err.message : "Could not save the jumper";
                if (message.includes("already jumpered")) {
                  askConfirm(
                    "Replace the existing jumper?",
                    message,
                    "Replace jumper",
                    async () => { await save(undefined, true); },
                  );
                  return;
                }
                setNoticeKind("error");
                setNotice(message);
              }
            }}
          >
            <h2>{jumperForm.id ? "Edit jumper" : "Tie to another port here"}</h2>
            <p className="muted">Pick a second port at this same location, on this panel or another panel.</p>
            <div className="form-grid">
              {(() => {
                const near = patchPanels.find((panel) => panel.id === jumperForm.a_panel_id);
                const far = patchPanels.find((panel) => String(panel.id) === jumperForm.b_panel_id);
                const locationId = near?.location_id ?? null;
                return (
                  <>
                    <PatchPicker
                      locationId={locationId}
                      panels={patchPanels}
                      fibers={fibers}
                      jumpers={portJumpers}
                      ignoreJumperId={jumperForm.id}
                      blockWhen="jumper"
                      required
                      value={{ rack: jumperForm.a_rack ?? near?.rack ?? "", panel: jumperForm.a_panel ?? near?.panel ?? "", port: jumperForm.a_port ? String(jumperForm.a_port) : "" }}
                      onChange={(next) => {
                        const panel = locationId ? findPanel(patchPanels, locationId, next.rack, next.panel) : null;
                        setJumperForm({
                          ...jumperForm,
                          a_rack: next.rack,
                          a_panel: next.panel,
                          a_panel_id: panel?.id ?? jumperForm.a_panel_id,
                          a_port: Number(next.port) || 0,
                          replace: jumperForm.replace,
                        });
                      }}
                      rackLabel="This rack"
                      panelLabel="This panel"
                      portLabel="Port on this panel"
                    />
                    <PatchPicker
                      locationId={locationId}
                      panels={patchPanels}
                      fibers={fibers}
                      jumpers={portJumpers}
                      ignoreJumperId={jumperForm.id}
                      blockWhen="jumper"
                      required
                      value={{ rack: jumperForm.b_rack ?? far?.rack ?? "", panel: jumperForm.b_panel ?? far?.panel ?? "", port: jumperForm.b_port }}
                      onChange={(next) => {
                        const panel = locationId ? findPanel(patchPanels, locationId, next.rack, next.panel) : null;
                        const portNumber = Number(next.port);
                        const already = panel && portNumber
                          ? portJumpers.some((jumper) => jumper.id !== jumperForm.id && (
                            (jumper.a_panel_id === panel.id && jumper.a_port === portNumber) ||
                            (jumper.b_panel_id === panel.id && jumper.b_port === portNumber)
                          ))
                          : false;
                        setJumperForm({
                          ...jumperForm,
                          b_panel_id: panel ? String(panel.id) : "",
                          b_rack: next.rack,
                          b_panel: next.panel,
                          b_port: next.port,
                          replace: already || jumperForm.replace,
                        });
                      }}
                      rackLabel="Other rack"
                      panelLabel="Other panel"
                      portLabel="Other port"
                    />
                  </>
                );
              })()}
              <label className="field">Jumper type
                <input value={jumperForm.connector_type} onChange={(event) => setJumperForm({ ...jumperForm, connector_type: event.target.value })} />
              </label>
              <label className="field">Jumper length (feet)
                <input value={jumperForm.length_feet} onChange={(event) => setJumperForm({ ...jumperForm, length_feet: event.target.value })} />
              </label>
              <label className="field" style={{ gridColumn: "1 / -1" }}>Notes
                <textarea value={jumperForm.notes} onChange={(event) => setJumperForm({ ...jumperForm, notes: event.target.value })} />
              </label>
            </div>
            <div className="modal-actions">
              <button className="btn primary" type="submit">Save jumper</button>
              <button className="btn" type="button" onClick={() => setJumperForm(null)}>Cancel</button>
            </div>
          </form>
        </div>
      )}
      {labelChoice && (
        <div className="modal-backdrop">
          <div className="modal confirm-modal" role="dialog" aria-modal="true">
            <h2>Which path label should stay?</h2>
            <p>These ports already have different labels. The label you keep will be used on every port along the joined path.</p>
            <div className="modal-actions">
              {labelChoice.labels.map((label) => (
                <button key={label} className="btn primary" type="button" onClick={() => void labelChoice.save(label)}>
                  Keep {label}
                </button>
              ))}
              <button className="btn" type="button" onClick={() => setLabelChoice(null)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
      {confirmAction && (
        <div className="modal-backdrop">
          <div className="modal confirm-modal" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
            <h2 id="confirm-title">{confirmAction.destructive && confirmStep === 2 ? "Confirm delete again" : confirmAction.title}</h2>
            <p>{confirmAction.destructive && confirmStep === 2 ? "This is the second confirmation. Enter code 3827 to delete." : confirmAction.message}</p>
            {confirmAction.destructive && confirmStep === 2 && (
              <label className="field">
                Delete code
                <input
                  value={deleteCode}
                  onChange={(event) => setDeleteCode(event.target.value)}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="3827"
                />
              </label>
            )}
            {confirmError && <p className="error">{confirmError}</p>}
            <div className="modal-actions">
              <button
                className="btn danger"
                type="button"
                disabled={confirmBusy || (confirmAction.destructive && confirmStep === 2 && deleteCode.trim() !== "3827")}
                onClick={() => void runConfirm()}
              >
                {confirmBusy ? "Working…" : confirmAction.destructive && confirmStep === 1 ? "Continue" : confirmAction.confirmLabel}
              </button>
              <button className="btn" type="button" disabled={confirmBusy} onClick={() => { setConfirmAction(null); setConfirmStep(1); setDeleteCode(""); setConfirmError(""); }}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

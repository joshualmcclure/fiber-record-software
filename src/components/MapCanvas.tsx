"use client";

import { useEffect, useMemo, useRef } from "react";
import {
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  Tooltip,
  ZoomControl,
  useMap,
  useMapEvents,
} from "react-leaflet";
import L from "leaflet";
import { formatFiberCounts } from "@/lib/fiberCounts";
import { nearestPole } from "@/lib/geo";
import {
  plantLayerForSite,
  type FiberView,
  type LatLng,
  type Location,
  type PlantLayer,
  type Pole,
  type Sheath,
  type Splitter,
} from "@/lib/types";

export type MapLayer = "street" | "satellite" | "hybrid" | "dark";
export type MapMode = "select" | "place" | "pole" | "splice" | "cabinet" | "draw" | "edit";

const SITE_COLORS: Record<string, string> = {
  "Central Office": "#f0b429",
  POP: "#3dd6c6",
  Building: "#60a5fa",
};

function pinIcon(color: string, selected: boolean) {
  return L.divIcon({
    className: "",
    iconSize: [18, 18],
    iconAnchor: [9, 18],
    html: `<div class="site-pin" style="background:${color}; outline:${selected ? "3px solid #fff" : "none"}"></div>`,
  });
}

function poleIcon(poleNumber: string, selected: boolean) {
  return L.divIcon({
    className: "",
    iconSize: [54, 34],
    iconAnchor: [27, 10],
    html: `<div class="pole-marker"><div class="pole-dot ${selected ? "selected" : ""}"></div><div class="pole-label">${escapeHtml(poleNumber)}</div></div>`,
  });
}

function shapeIcon(kind: "splice" | "cabinet", selected: boolean, shiftX = 0, shiftY = 0) {
  const cls = kind === "splice" ? "splice-marker" : "cabinet-marker";
  return L.divIcon({
    className: "",
    iconSize: [16, 16],
    iconAnchor: [8 - shiftX, 8 - shiftY],
    html: `<div class="${cls} ${selected ? "selected" : ""}"></div>`,
  });
}

function markerShift(location: Location, poles: Pole[]): [number, number] {
  const pole = nearestPole([location.latitude, location.longitude], poles, 35);
  if (!pole && location.pole_id == null) return [0, 0];
  return [18, -18];
}

function vertexIcon() {
  return L.divIcon({
    className: "",
    iconSize: [12, 12],
    iconAnchor: [6, 6],
    html: `<div style="width:12px;height:12px;border-radius:50%;background:#fff;border:2px solid #071018"></div>`,
  });
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function FitPlant({ locations, poles }: { locations: Location[]; poles: Pole[] }) {
  const map = useMap();
  const fitted = useRef(false);
  useEffect(() => {
    map.invalidateSize();
    if (fitted.current) return;
    const points: LatLng[] = [
      ...locations.map((location) => [location.latitude, location.longitude] as LatLng),
      ...poles.map((pole) => [pole.latitude, pole.longitude] as LatLng),
    ];
    if (points.length === 0) {
      map.setView([47.6062, -122.3321], 13);
      return;
    }
    map.fitBounds(L.latLngBounds(points).pad(0.18));
    fitted.current = true;
  }, [locations, map, poles]);
  useEffect(() => {
    const node = map.getContainer();
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(node);
    return () => observer.disconnect();
  }, [map]);
  return null;
}

function FocusSelection({
  fiber,
  locations,
  location,
  sheath,
  pole,
}: {
  fiber: FiberView | null;
  locations: Location[];
  location: Location | null;
  sheath: Sheath | null;
  pole: Pole | null;
}) {
  const map = useMap();
  useEffect(() => {
    if (pole) {
      map.setView([pole.latitude, pole.longitude], 16);
      return;
    }
    if (sheath && sheath.route.length > 1) {
      map.fitBounds(L.latLngBounds(sheath.route).pad(0.2));
      return;
    }
    if (fiber) {
      const points: LatLng[] = [];
      const origin = locations.find((item) => item.id === fiber.origin_location_id);
      const term = locations.find((item) => item.id === fiber.term_location_id);
      if (origin) points.push([origin.latitude, origin.longitude]);
      if (term) points.push([term.latitude, term.longitude]);
      if (points.length === 1) map.setView(points[0], 15);
      if (points.length > 1) map.fitBounds(L.latLngBounds(points).pad(0.35));
      return;
    }
    if (location) map.setView([location.latitude, location.longitude], 16);
  }, [fiber, location, locations, map, pole, sheath]);
  return null;
}

function MapClicks({
  mode,
  poles,
  onPlace,
  onDrawPoint,
}: {
  mode: MapMode;
  poles: Pole[];
  onPlace: (lat: number, lng: number) => void;
  onDrawPoint: (lat: number, lng: number, poleId: number | null) => void;
}) {
  useMapEvents({
    click(event) {
      const lat = event.latlng.lat;
      const lng = event.latlng.lng;
      if (mode === "place" || mode === "pole" || mode === "splice" || mode === "cabinet") {
        onPlace(lat, lng);
      }
      if (mode === "draw" || mode === "edit") {
        const pole = nearestPole([lat, lng], poles);
        if (pole) onDrawPoint(pole.latitude, pole.longitude, pole.id);
        else onDrawPoint(lat, lng, null);
      }
    },
  });
  return null;
}

export function MapCanvas({
  locations,
  poles,
  sheaths,
  fibers,
  splitters,
  layer,
  plantLayers,
  mode,
  selectedLocationId,
  selectedLocation,
  selectedPoleId,
  selectedSheathId,
  highlightSheathIds,
  selectedFiber,
  draftRoute,
  editRoute,
  onSelectLocation,
  onSelectPole,
  onSelectSheath,
  onPlace,
  onDrawPoint,
  onMoveVertex,
}: {
  locations: Location[];
  poles: Pole[];
  sheaths: Sheath[];
  fibers: FiberView[];
  splitters: Splitter[];
  layer: MapLayer;
  plantLayers: Record<PlantLayer, boolean>;
  mode: MapMode;
  selectedLocationId: number | null;
  selectedLocation: Location | null;
  selectedPoleId: number | null;
  selectedSheathId: number | null;
  highlightSheathIds?: number[];
  selectedFiber: FiberView | null;
  draftRoute: LatLng[];
  editRoute: LatLng[];
  onSelectLocation: (id: number) => void;
  onSelectPole: (id: number) => void;
  onSelectSheath: (id: number) => void;
  onPlace: (lat: number, lng: number) => void;
  onDrawPoint: (lat: number, lng: number, poleId: number | null) => void;
  onMoveVertex: (index: number, lat: number, lng: number) => void;
}) {
  const selectedSheath = sheaths.find((sheath) => sheath.id === selectedSheathId) ?? null;
  const selectedPole = poles.find((pole) => pole.id === selectedPoleId) ?? null;
  const highlightIds = useMemo(() => {
    if (!selectedFiber) return new Set<number>();
    return new Set(
      [selectedFiber.origin_location_id, selectedFiber.term_location_id].filter((id): id is number => id != null),
    );
  }, [selectedFiber]);

  const visibleLocations = locations.filter((location) => plantLayers[plantLayerForSite(location.site_type)]);

  return (
    <MapContainer
      center={[47.6062, -122.3321]}
      zoom={13}
      style={{ height: "100%", width: "100%" }}
      scrollWheelZoom
      zoomControl={false}
      maxZoom={18}
    >
      <ZoomControl position="bottomright" />
      {layer === "street" && (
        <TileLayer attribution="&copy; OpenStreetMap" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      )}
      {(layer === "satellite" || layer === "hybrid") && (
        <TileLayer
          attribution="Tiles &copy; Esri"
          url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
        />
      )}
      {layer === "hybrid" && (
        <TileLayer
          attribution="Labels &copy; Esri"
          url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"
        />
      )}
      {layer === "dark" && (
        <>
          <TileLayer
            attribution="Tiles &copy; Esri"
            url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}"
            maxNativeZoom={16}
            maxZoom={18}
          />
          <TileLayer
            attribution="Labels &copy; Esri"
            url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}"
            maxNativeZoom={16}
            maxZoom={18}
          />
        </>
      )}
      <FitPlant locations={locations} poles={poles} />
      <FocusSelection
        fiber={selectedFiber}
        locations={locations}
        location={selectedLocation}
        sheath={selectedSheath}
        pole={selectedPole}
      />
      <MapClicks mode={mode} poles={poles} onPlace={onPlace} onDrawPoint={onDrawPoint} />

      {sheaths.map((sheath) => {
        const selected = sheath.id === selectedSheathId || sheath.id === selectedFiber?.sheath_id || (highlightSheathIds ?? []).includes(sheath.id);
        const route = mode === "edit" && sheath.id === selectedSheathId ? editRoute : sheath.route;
        if (route.length < 2) return null;
        const used = fibers.filter((fiber) => fiber.sheath_id === sheath.id).length;
        return (
          <Polyline
            key={sheath.id}
            positions={route}
            pathOptions={{
              color: sheath.overlay_color,
              weight: selected ? 7 : 4,
              opacity: selected ? 1 : 0.78,
            }}
            eventHandlers={{ click: () => onSelectSheath(sheath.id) }}
          >
            <Tooltip sticky>
              {sheath.cable_id} · {formatFiberCounts(sheath.fiber_counts?.length ? sheath.fiber_counts : [sheath.fiber_count])} · {used}/{sheath.fiber_count} assigned
            </Tooltip>
            <Popup>
              <strong>{sheath.cable_id}</strong>
              <div>{sheath.name}</div>
              <div>{formatFiberCounts(sheath.fiber_counts?.length ? sheath.fiber_counts : [sheath.fiber_count])} · {sheath.cable_type}</div>
              <div>Utilization {used} / {sheath.fiber_count}</div>
              <div>{sheath.status}</div>
              <div>{route.length} waypoints</div>
            </Popup>
          </Polyline>
        );
      })}

      {draftRoute.length > 0 && (
        <Polyline positions={draftRoute} pathOptions={{ color: "#ffffff", weight: 3, dashArray: "6 8" }} />
      )}

      {mode === "edit" &&
        editRoute.map((point, index) => (
          <Marker
            key={`vertex-${index}`}
            position={point}
            draggable
            icon={vertexIcon()}
            eventHandlers={{
              dragend: (event) => {
                const latlng = event.target.getLatLng();
                const pole = nearestPole([latlng.lat, latlng.lng], poles);
                if (pole) onMoveVertex(index, pole.latitude, pole.longitude);
                else onMoveVertex(index, latlng.lat, latlng.lng);
              },
            }}
          />
        ))}

      {plantLayers.poles &&
        poles.map((pole) => (
          <Marker
            key={`pole-${pole.id}`}
            position={[pole.latitude, pole.longitude]}
            icon={poleIcon(pole.pole_number, pole.id === selectedPoleId)}
            zIndexOffset={100}
            eventHandlers={{
              click: () => {
                if (mode === "draw" || mode === "edit") {
                  onDrawPoint(pole.latitude, pole.longitude, pole.id);
                  return;
                }
                onSelectPole(pole.id);
              },
            }}
          >
            <Tooltip direction="top" offset={[0, -8]}>
              Pole {pole.pole_number}
            </Tooltip>
            <Popup>
              <strong>Pole {pole.pole_number}</strong>
              <div>{pole.owner || "Owner not set"}</div>
              <div>{pole.pole_class || "Class not set"}</div>
              <div>{pole.address}</div>
            </Popup>
          </Marker>
        ))}

      {visibleLocations.map((location) => {
        const selected = location.id === selectedLocationId || highlightIds.has(location.id);
        const layerName = plantLayerForSite(location.site_type);
        const [shiftX, shiftY] = markerShift(location, poles);
        const icon =
          layerName === "splices"
            ? shapeIcon("splice", selected, shiftX, shiftY)
            : layerName === "cabinets"
              ? shapeIcon("cabinet", selected, shiftX, shiftY)
              : pinIcon(SITE_COLORS[location.site_type] ?? "#94a3b8", selected);
        const hosted = splitters.filter((splitter) => splitter.host_location_id === location.id);
        return (
          <Marker
            key={location.id}
            position={[location.latitude, location.longitude]}
            icon={icon}
            zIndexOffset={400}
            eventHandlers={{ click: () => onSelectLocation(location.id) }}
          >
            <Tooltip direction="top" offset={[0, -12]}>
              {location.asset_id ? `${location.asset_id} · ${location.name}` : location.name}
              {location.pole_number ? ` · Pole ${location.pole_number}` : ""}
              {location.capacity != null ? ` · ${location.capacity} cap` : ""}
            </Tooltip>
            <Popup>
              <strong>{location.asset_id || location.name}</strong>
              <div>{location.site_type} · {location.name}</div>
              {location.mount_type && <div>Mount: {location.mount_type}</div>}
              {location.pole_number && <div>Pole {location.pole_number}</div>}
              {location.capacity != null && <div>Capacity: {location.capacity}</div>}
              {location.splitter_slots != null && <div>PON splitter slots: {location.splitter_slots}</div>}
              {hosted.length > 0 && (
                <div>
                  PON splitters: {hosted.map((splitter) => `${splitter.splitter_id} ${splitter.size}`).join(", ")}
                </div>
              )}
              <div>{location.address}</div>
            </Popup>
          </Marker>
        );
      })}
    </MapContainer>
  );
}

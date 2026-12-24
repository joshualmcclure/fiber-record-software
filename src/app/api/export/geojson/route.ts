import { guard } from "@/lib/guard";
import { listLocations, listPoles, listSheaths, listSplitters } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  const [locations, poles, sheaths, splitters] = await Promise.all([
    listLocations(),
    listPoles(),
    listSheaths(),
    listSplitters(),
  ]);
  const locationById = new Map(locations.map((location) => [location.id, location]));
  const collection = {
    type: "FeatureCollection",
    features: [
      ...poles.map((pole) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [pole.longitude, pole.latitude] },
        properties: {
          kind: "pole",
          id: pole.id,
          name: pole.pole_number,
          pole_number: pole.pole_number,
          owner: pole.owner,
          pole_class: pole.pole_class,
          address: pole.address,
          notes: pole.notes,
        },
      })),
      ...locations.map((location) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [location.longitude, location.latitude] },
        properties: {
          kind:
            location.site_type === "Splice Case"
              ? "splice_case"
              : location.site_type === "Fiber Cabinet"
                ? "fiber_cabinet"
                : "location",
          id: location.id,
          name: location.asset_id || location.name,
          site_type: location.site_type,
          asset_id: location.asset_id,
          mount_type: location.mount_type,
          pole_number: location.pole_number,
          capacity: location.capacity,
          splitter_slots: location.splitter_slots,
          address: location.address,
          notes: location.notes,
        },
      })),
      ...splitters.flatMap((splitter) => {
        const host = locationById.get(splitter.host_location_id);
        if (!host) return [];
        return [{
          type: "Feature",
          geometry: { type: "Point", coordinates: [host.longitude, host.latitude] },
          properties: {
            kind: "splitter",
            id: splitter.id,
            name: splitter.splitter_id,
            splitter_id: splitter.splitter_id,
            size: splitter.size,
            host_location: splitter.host_location_name,
            rack: splitter.rack,
            panel: splitter.panel,
            slot: splitter.slot,
            feeder_cable: splitter.feeder_cable_id,
            feeder_fiber: splitter.feeder_fiber_number,
            notes: splitter.notes,
            port_labels: splitter.port_labels,
            feed_from: splitter.feed_from_location_name || splitter.feed_from_custom || "",
            calix_shelf: splitter.calix_shelf,
            calix_card: splitter.calix_card,
            calix_port: splitter.calix_port,
          },
        }];
      }),
      ...sheaths.map((sheath) => ({
        type: "Feature",
        geometry: {
          type: "LineString",
          coordinates: sheath.route.map(([lat, lng]) => [lng, lat]),
        },
        properties: {
          kind: "sheath",
          id: sheath.id,
          cable_id: sheath.cable_id,
          name: sheath.name,
          fiber_count: sheath.fiber_count,
          fiber_counts: sheath.fiber_counts,
          cable_type: sheath.cable_type,
          status: sheath.status,
          overlay_color: sheath.overlay_color,
          pole_ids: sheath.pole_ids,
          notes: sheath.notes,
        },
      })),
    ],
  };
  return new Response(JSON.stringify(collection, null, 2), {
    headers: {
      "content-type": "application/geo+json; charset=utf-8",
      "content-disposition": 'attachment; filename="fiber-plant.geojson"',
      "cache-control": "private, no-store",
    },
  });
}

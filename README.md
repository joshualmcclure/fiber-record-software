# Fiber Record

Fiber Record is a plant-records workspace for fiber optic terminations, patch panel assignments, and cable route overlays.

## What it tracks

Each fiber record stores where the fiber leaves from and where it terminates:

- Location / site, rack, panel, and patch position
- Sheath / cable ID and sheath fiber number, with the TIA-598 fiber and buffer-tube colors
- Fiber type, connector, circuit / customer ID, status, and notes

The map shows termination sites, numbered poles, splice cases, fiber cabinets, PON splitters, and multi-point fiber routes. Click a location on the map or in Locations / Sheaths to open a full-screen layout of every patch panel and PON splitter installed there. Street, satellite, hybrid, and dark layers work without a map API key. Plant layers can hide poles, splice cases, cabinets, central offices / POPs, or buildings.

Add or edit a location, splice case, fiber cabinet, or pole from the form with latitude and longitude, a pasted `lat, lng` pair, or a street address. **Look up address** resolves the address through OpenStreetMap and places the pin. Saving with only an address looks it up automatically. Tapping the map is optional.

Outside plant records include pole numbers, splice case IDs and mount types, and fiber cabinet IDs. Aerial routes can snap to poles while drawing or editing.

Cable size, patch panel port count, and fiber cabinet capacity can be set from standard presets or a custom number. Patch panels store a connector type from the standard fiber connector list, or a custom typed value. Use **Locations / Sheaths → Add Panel** to create or edit panels, including location, rack, panel number, port count, and connector type. New fiber records opened from a panel default to that panel's connector. **Tie Panels** links a panel at one location to a panel at another location through a sheath. A 144-count cable with a 144-port panel on each end maps port 1 to port 1, and assigning a fiber fills both panel ports. PON splitters can be placed in a cabinet, splice case, or site, with a selectable split ratio such as 1x32 or 1x8.

Clicking an occupied patch panel port, a fiber record, or a mapped route shows the geodesic path distance in feet, inches, meters, and miles. **View Path on Map** highlights that route and the origin and termination sites.

## Run locally

Prerequisite: **Node.js 20 or later** (includes npm).

From the project folder:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

The first start creates a local database in `.pglite/` and loads the sample Harborview metro plant. No separate database install is required. Use **Locations / Sheaths → Clear sample data** to remove the sample. A published deployment uses Postgres through `DATABASE_URL`.

## Import and export

- Fiber records: CSV export and import
- Poles, splice cases, cabinets, patch panels, PON splitters, and sites: plant CSV
- Locations, poles, PON splitters, and routes: GeoJSON and KML, for Google Earth or Google Maps. Pole placemarks use the pole number as the name.

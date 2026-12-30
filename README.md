# StrandTrace

StrandTrace is a plant-records workspace for fiber optic terminations, patch panel assignments, and cable route overlays. It is StrandTrace by ETC.

## What it tracks

A path saved from Add Record, including several patches, shows as one fiber record. Opening that record lists every patch from the A end to the Z end, with Print, Edit, and Delete for the whole circuit. Each hop still stores where the fiber leaves from and where it terminates:

- Location / site, rack, panel, and patch position
- Sheath / cable ID and sheath fiber number, with the TIA-598 fiber and buffer-tube colors. On Add Record, those values fill in from the selected port.
- Fiber type, connector, circuit / customer ID, status, and notes

Each category has its own page: Overview, Map, Fiber Records, Patch Panels, Locations, Routes, PON Splitters, and Poles. The map shows termination sites, numbered poles, splice cases, fiber cabinets, PON splitters, and multi-point fiber routes. Click a location on the map or on the Locations page to open a full-screen layout of every patch panel and PON splitter installed there. Street, satellite, hybrid, and dark layers work without a map API key. Plant layers can hide poles, splice cases, cabinets, central offices / POPs, or buildings.

Add or edit a location, splice case, fiber cabinet, or pole from the form with latitude and longitude, a pasted `lat, lng` pair, or a street address. **Look up address** resolves the address through OpenStreetMap and places the pin. Saving with only an address looks it up automatically. Tapping the map is optional.

Outside plant records include pole numbers, splice case IDs and mount types, and fiber cabinet IDs. Aerial routes can snap to poles while drawing or editing.

Cable size, patch panel port count, and fiber cabinet capacity can be set from standard presets or a custom number. A route can hold more than one fiber count, such as 48F + 144F, and the total is used for assignments. Patch panels store a connector type from the standard fiber connector list, or a custom typed value. Use **Patch Panels** to create or edit panels, including location, Z location, rack, panel number, port count, connector type, and panel description. The Z location is shown under the panel's location. When patching, choose the location, then the panel from every panel at that site, then the port. The rack comes from the chosen panel. New fiber records opened from a panel default to that panel's connector. Each patch panel port shows its position and sheath fiber number. **Batch set fibers** fills a range of positions with sequential sheath fiber numbers, and any position can be edited before saving. Later edits to those assignments show on the path builder, path card, and circuit export. **Tie Panels** links a panel at one location to a panel at another location. Record the route fiber count and direction, and attach a map route only if you want one. A 144-count route with a 144-port panel on each end maps port 1 to port 1, and assigning a fiber fills both panel ports. PON splitters can be placed in a cabinet, splice case, or site, with a selectable split ratio such as 1x32 or 1x8. Each splitter output port can have its own label, and the label list follows the selected splitter size. A PON splitter can also record the location it feeds from, the Calix shelf, card, and port, the feeder panel number, and the patch panel position.

Clicking an occupied patch panel port, a fiber record, or a mapped route shows the geodesic path distance in feet, inches, meters, and miles. **View Path on Map** highlights that route and the origin and termination sites.

## Run locally

Prerequisite: **Node.js 20 or later** (includes npm).

From the project folder:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

The first start creates a local database in `.pglite/` and loads the sample Harborview metro plant. No separate database install is required. Use **Overview → Clear sample data** to remove the sample. A published deployment uses Postgres through `DATABASE_URL`.

## Import and export

- Import uses the same columns as the exports. **Export plant CSV** and **Export CSV** can be edited and imported again with **Import Excel** or **Import CSV**.
- If an imported row matches an existing record, only the filled-in values that are different are changed. Import does not delete records that are missing from the spreadsheet.
- The Excel template uses those same export columns.
- Poles, splice cases, cabinets, patch panels, PON splitters, and sites: plant CSV
- Locations, poles, PON splitters, and routes: GeoJSON and KML, for Google Earth or Google Maps. Pole placemarks use the pole number as the name.

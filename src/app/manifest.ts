import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "StrandTrace",
    short_name: "StrandTrace",
    description: "Fiber plant records for terminations, patch panels, and cable routes.",
    start_url: "/",
    display: "standalone",
    background_color: "#060E24",
    theme_color: "#060E24",
    icons: [
      { src: "/strandtrace-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/strandtrace-icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}

import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Lightline",
    short_name: "Lightline",
    description: "Fiber plant records for terminations, patch panels, and cable routes.",
    start_url: "/",
    display: "standalone",
    background_color: "#071018",
    theme_color: "#071018",
    icons: [
      { src: "/lightline-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/lightline-icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}

import type { MetadataRoute } from "next";

/** Web App Manifest so CLOCKIT installs cleanly as an app on Android & desktop browsers. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CLOCKIT — Time & Work Tracker",
    short_name: "CLOCKIT",
    description: "Employee time & work tracker: track time, manage daily tasks, check in and submit weekly timesheets.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#13101a",
    theme_color: "#5b4682",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}

import { vitePlugin as remix } from "@remix-run/dev";
import { defineConfig } from "vite";

// Using the standard Remix Vite plugin with recommended future flags.
// The @shopify/shopify-app-remix package handles authentication and
// API access at the route level, not at the build level.
export default defineConfig({
  server: {
    port: Number(process.env.PORT || 3000),
    host: "0.0.0.0",
    allowedHosts: true,
    hmr: {
      protocol: "ws",
      host: "localhost",
    },
  },
  plugins: [
    remix({
      future: {
        v3_fetcherPersist: true,
        v3_relativeSplatPath: true,
        v3_throwAbortReason: true,
        v3_lazyRouteDiscovery: true,
        v3_singleFetch: true,
      },
    }),
  ],
});


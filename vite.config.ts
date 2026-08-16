import { defineConfig } from "vite";

export default defineConfig({
  // Page-relative base: the built site must work when served from any sub-path.
  base: "./",
  build: {
    outDir: "dist",
    // Keep produced art/audio as real files in the output rather than inlining.
    assetsInlineLimit: 0,
  },
});

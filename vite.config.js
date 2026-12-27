import { defineConfig } from "vite";
export default defineConfig({
  build: {
    chunkSizeWarningLimit: 1100,
    rolldownOptions: {
      onwarn(warn, defaultHandler) {
        if (warn.code !== "MODULE_LEVEL_DIRECTIVE") defaultHandler(warn);
      },
    },
  },
});

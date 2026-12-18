import { defineConfig } from "vite";
export default defineConfig({base:"./",build:{outDir:"docs"},esbuild:{jsx:"automatic"},oxc:{jsx:{runtime:"automatic"}}});

// Builds the ES module, the script-tag file and the type declarations into dist/.
import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { build } from "esbuild";

rmSync("dist", { recursive: true, force: true });

const shared = {
  entryPoints: ["src/index.ts"],
  bundle: true,
  sourcemap: true,
  target: "es2022",
  charset: "ascii", // L9: pages in older encodings must load the file correctly.
};

await Promise.all([
  build({ ...shared, format: "esm", outfile: "dist/wrongclick.js" }),
  build({
    ...shared,
    format: "iife",
    globalName: "Wrongclick",
    minify: true,
    outfile: "dist/wrongclick.min.js",
  }),
]);

execFileSync("node_modules/.bin/tsc", ["--emitDeclarationOnly"], { stdio: "inherit" });

// Fails when the script-tag build is larger than the limit in REQUIREMENTS.md section 9.
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const LIMIT = 20_000;
const size = gzipSync(readFileSync("dist/wrongclick.min.js")).length;

console.log(`wrongclick.min.js: ${size} of ${LIMIT} bytes gzipped`);
if (size > LIMIT) process.exit(1);

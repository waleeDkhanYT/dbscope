import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const wasmJsPath = resolve(
  process.cwd(),
  "node_modules/@next/swc-wasm-nodejs/wasm.js"
);

if (!existsSync(wasmJsPath)) {
  process.exit(0);
}

const source = readFileSync(wasmJsPath, "utf8");
const marker = "/* dbscope-color-fix */";
if (source.includes(marker)) {
  process.exit(0);
}

const target = "function codeFrameColumns(source, location, options) {";
const replacement = `function codeFrameColumns(source, location, options) {
    ${marker}
    if (options && typeof options === "object" && "color" in options) {
        const c = options.color;
        if (c === true || c === 0) options = { ...options, color: "Error" };
        else if (c === 1) options = { ...options, color: "Warning" };
        else if (c === 2) options = { ...options, color: "Info" };
        else if (c === false) { const { color: _c, ...rest } = options; options = rest; }
    }`;

if (!source.includes(target)) {
  console.warn("[patch-swc-wasm] Target signature not found, skipping.");
  process.exit(0);
}

writeFileSync(wasmJsPath, source.replace(target, replacement), "utf8");
console.log("[patch-swc-wasm] Patched @next/swc-wasm-nodejs/wasm.js");

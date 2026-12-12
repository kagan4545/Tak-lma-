// Base Yapım: base/src'den tek dosyalık docs/base.html üretir (three.js gömülü, internetsiz çalışır).
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { build } from "esbuild";

const app = dirname(dirname(fileURLToPath(import.meta.url))), root = dirname(app);
execFileSync(process.execPath, [join(app, "scripts", "gen-engine.mjs")], { stdio: "inherit" });
const res = await build({ entryPoints: [join(root, "base", "src", "main.js")], bundle: true, minify: true, format: "iife", write: false, target: "es2020", nodePaths: [join(app, "node_modules")], legalComments: "none" });
const js = res.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const page = readFileSync(join(root, "base", "src", "page.html"), "utf8");
const html = page.replace("/*SCRIPT*/", () => js);
writeFileSync(join(root, "docs", "base.html"), html);
console.log("docs/base.html hazır:", (html.length / 1024).toFixed(0) + " KB");

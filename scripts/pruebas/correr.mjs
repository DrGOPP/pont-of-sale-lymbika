/**
 * Pruebas de lógica pura del POS sin instalar nada: traduce src/**\/*.ts con el TypeScript del
 * proyecto a una carpeta temporal (resolviendo "@/") y corre `node --test` sobre *.test.mjs.
 *
 *   node scripts/pruebas/correr.mjs
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const RAIZ = path.resolve(import.meta.dirname, "../..");
const ts = createRequire(path.join(RAIZ, "package.json"))("typescript");
const SRC = path.join(RAIZ, "src");
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), "pos-pruebas-"));

function archivos(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return archivos(p);
    return e.name.endsWith(".ts") && !e.name.endsWith(".d.ts") ? [p] : [];
  });
}

for (const f of archivos(SRC)) {
  const rel = path.relative(SRC, f);
  const destino = path.join(OUT, rel.replace(/\.ts$/, ".mjs"));
  const { outputText } = ts.transpileModule(fs.readFileSync(f, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  const desde = path.dirname(destino);
  const js = outputText.replace(/(from\s+|import\()(["'])([^"']+)\2/g, (m, pre, q, spec) => {
    let abs = null;
    if (spec.startsWith("@/")) abs = path.join(OUT, spec.slice(2));
    else if (spec.startsWith(".")) abs = path.resolve(desde, spec);
    if (!abs) return m;
    const conExt = fs.existsSync(path.join(SRC, path.relative(OUT, abs)) + ".ts") ? abs + ".mjs" : path.join(abs, "index.mjs");
    let r = path.relative(desde, conExt);
    if (!r.startsWith(".")) r = "./" + r;
    return `${pre}${q}${r}${q}`;
  });
  fs.mkdirSync(desde, { recursive: true });
  fs.writeFileSync(destino, js);
}

const pruebas = fs.readdirSync(import.meta.dirname).filter((n) => n.endsWith(".test.mjs")).map((n) => path.join(import.meta.dirname, n));
const r = spawnSync(process.execPath, ["--test", ...pruebas], { stdio: "inherit", env: { ...process.env, POS_SRC: OUT } });
fs.rmSync(OUT, { recursive: true, force: true });
process.exit(r.status ?? 1);

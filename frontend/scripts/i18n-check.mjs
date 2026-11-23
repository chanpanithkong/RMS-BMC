// Lists every t("…") text in the frontend that has no Khmer entry in lib/i18n/km*.ts.
//   node scripts/i18n-check.mjs          → prints missing texts, exits 1 if any
// Run it after adding screens; new visible text must be written as t("English text").
import fs from "node:fs"
import path from "node:path"

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..")
const files = []
const walk = (d) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name.startsWith(".")) continue
    const p = path.join(d, e.name)
    if (e.isDirectory()) walk(p)
    else if (/\.(tsx?|mts)$/.test(e.name) && !p.includes(`${path.sep}i18n${path.sep}`)) files.push(p)
  }
}
for (const d of ["app", "components", "lib"]) walk(path.join(root, d))

const keys = new Set()
const rx = /\bt\(\s*("(?:[^"\\]|\\.)*"|`(?:[^`\\$]|\\.)*`)/g
for (const f of files) {
  const src = fs.readFileSync(f, "utf8")
  if (!/from "@\/lib\/i18n"/.test(src)) continue // other local helpers may also be called t()
  for (const m of src.matchAll(rx)) keys.add(m[1].startsWith("`") ? m[1].slice(1, -1) : JSON.parse(m[1]))
}

const dict = new Set()
for (const f of fs.readdirSync(path.join(root, "lib", "i18n")).filter((f) => /^km.*\.ts$/.test(f))) {
  const src = fs.readFileSync(path.join(root, "lib", "i18n", f), "utf8")
  for (const m of src.matchAll(/^\s*("(?:[^"\\]|\\.)*"|[A-Za-z][\w-]*)\s*:/gm)) dict.add(m[1].startsWith('"') ? JSON.parse(m[1]) : m[1])
}

const missing = [...keys].filter((k) => !dict.has(k)).sort()
for (const k of missing) console.log(k)
console.error(`${keys.size} texts in code, ${missing.length} without Khmer`)
process.exit(missing.length ? 1 : 0)

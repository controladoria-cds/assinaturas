// Roda stub + migrations + teste num Postgres em memoria (pglite). Uso: cd tests/sql && npm i && node rodar.mjs
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url));
const mig = join(aqui, "../../supabase/migrations");
const db = new PGlite();
const avisos = [];
const run = (sql) => db.exec(sql);
await run(readFileSync(join(aqui, "stub_supabase.sql"), "utf8"));
const arquivos = readdirSync(mig).filter((x) => x.endsWith(".sql")).sort();
for (const f of [...arquivos, ...arquivos]) await run(readFileSync(join(mig, f), "utf8")); // 2x: migrations idempotentes
try {
  await db.query("select 1"); // garante conexao viva
  await run(readFileSync(join(aqui, process.argv[2] ?? "imutabilidade.test.sql"), "utf8"));
  console.log("TESTES SQL OK");
} catch (e) {
  console.error("FALHA:", e.message);
  process.exit(1);
}

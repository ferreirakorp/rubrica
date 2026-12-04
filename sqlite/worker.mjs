// O worker da base de dados: SQLite compilado para WebAssembly, com os ficheiros no OPFS do browser
// (sistema de ficheiros privado da origem) através do VFS «opfs-sahpool", que não precisa de cabeçalhos COOP/COEP.
// Recebe { id, op, ... } e responde { id, ok, result | error }.
import sqlite3InitModule from "./sqlite3.mjs";

let db = null;
let vfs = "";

async function init() {
  const sqlite3 = await sqlite3InitModule({ print: () => {}, printErr: () => {} });
  try {
    const pool = await sqlite3.installOpfsSAHPoolVfs({ name: "rubrica-pool", initialCapacity: 6 });
    db = new pool.OpfsSAHPoolDb("/rubrica.sqlite3");
    vfs = "opfs-sahpool";
  } catch (e) {
    throw new Error("OPFS indisponível: " + (e && e.message ? e.message : e));
  }
  db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;");
  return { vfs, version: sqlite3.version.libVersion };
}

function query(sql, bind) {
  const rows = [];
  db.exec({ sql, bind: bind ?? undefined, rowMode: "object", resultRows: rows });
  return rows;
}

self.onmessage = async (e) => {
  const { id, op } = e.data;
  try {
    let result;
    if (op === "init") result = await init();
    else if (!db) throw new Error("base de dados fechada");
    else if (op === "query") result = query(e.data.sql, e.data.bind);
    else if (op === "batch") {
      db.exec("BEGIN");
      try {
        result = e.data.items.map((it) => query(it.sql, it.bind));
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    } else throw new Error("operação desconhecida: " + op);
    self.postMessage({ id, ok: true, result });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err && err.message ? err.message : err) });
  }
};

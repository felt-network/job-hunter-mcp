import sqlite3InitModule from '@sqlite.org/sqlite-wasm'

const sqlite = await sqlite3InitModule({ print: () => {}, printErr: () => {}, locateFile: f => new URL(f, import.meta.url).href })

/** The part of node:sqlite that job-hunter uses, on SQLite's own WebAssembly build. Every file is kept in memory. */
export class DatabaseSync {
  constructor() { this.db = new sqlite.oo1.DB(':memory:', 'c') }
  exec(sql) { this.db.exec(sql) }
  close() { this.db.close() }
  prepare(sql) {
    const { db } = this, st = db.prepare(sql)
    const on = (args) => { st.reset(true); if (st.parameterCount) st.bind(args.map(a => a ?? null)); return st }
    const rows = (args) => { const out = []; on(args); while (st.step()) out.push(st.get({})); st.reset(); return out }
    return {
      all: (...args) => rows(args),
      get: (...args) => { on(args); const row = st.step() ? st.get({}) : undefined; st.reset(); return row },
      run: (...args) => { on(args); while (st.step()); st.reset(); return { changes: db.changes(), lastInsertRowid: sqlite.capi.sqlite3_last_insert_rowid(db) } },
      iterate: (...args) => rows(args)[Symbol.iterator](),
    }
  }
}

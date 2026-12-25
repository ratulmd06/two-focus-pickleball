// Stands in for the `cloudflare:workers` module. The API handlers ask it for
// `env.DB` and get the small part of the D1 interface they use, backed by SQLite
// compiled to WebAssembly.
import initSqlJs, { type Database, type SqlValue } from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import createTracker from '../drizzle/0000_marvelous_wallop.sql?raw';
import createSharedTeam from '../drizzle/0001_fuzzy_brood.sql?raw';
import { people } from './people';
import { seed } from './seed';

const STORE = 'two-focus-demo-db-1';
let sql: Database;

function load(): Uint8Array | null {
  try {
    const saved = localStorage.getItem(STORE);
    return saved ? Uint8Array.from(atob(saved), (c) => c.charCodeAt(0)) : null;
  } catch {
    return null;
  }
}

function persist() {
  try {
    let text = '';
    for (const byte of sql.export()) text += String.fromCharCode(byte);
    localStorage.setItem(STORE, btoa(text));
  } catch {
    // Storage is blocked or full: the demo still works until the tab closes.
  }
}

export function reset() {
  try {
    localStorage.removeItem(STORE);
  } catch {
    // Nothing was stored.
  }
}

export async function start() {
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  const saved = load();
  sql = new SQL.Database(saved);
  if (saved) return;
  sql.exec(createTracker);
  sql.exec(createSharedTeam);
  seed(sql);
  persist();
}

class Statement {
  constructor(
    private query: string,
    private values: SqlValue[] = [],
  ) {}
  bind(...values: SqlValue[]) {
    return new Statement(this.query, values);
  }
  execute() {
    sql.run(this.query, this.values);
    return { meta: { changes: sql.getRowsModified() } };
  }
  async run() {
    const result = this.execute();
    if (result.meta.changes) persist();
    return result;
  }
  async first() {
    const statement = sql.prepare(this.query);
    try {
      statement.bind(this.values);
      return statement.step() ? statement.getAsObject() : null;
    } finally {
      statement.free();
    }
  }
}

export const env = {
  TRACKER_OWNER_EMAIL: people.sam.email,
  DB: {
    prepare: (query: string) => new Statement(query),
    // Like D1, a batch is one transaction: all of it happens or none of it.
    async batch(statements: Statement[]) {
      sql.exec('BEGIN');
      try {
        const results = statements.map((statement) => statement.execute());
        sql.exec('COMMIT');
        persist();
        return results;
      } catch (error) {
        sql.exec('ROLLBACK');
        throw error;
      }
    },
  },
};

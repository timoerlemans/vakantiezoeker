// Minimal D1 on top of node:sqlite, enough for the Worker tests.
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const plain = (row) => (row ? { ...row } : row);

class Statement {
  constructor(sqlite, sql, params = []) {
    this.sqlite = sqlite;
    this.sql = sql;
    this.params = params;
  }
  bind(...params) {
    return new Statement(this.sqlite, this.sql, params);
  }
  async first() {
    return plain(this.sqlite.prepare(this.sql).get(...this.params)) ?? null;
  }
  async all() {
    return this.execute();
  }
  async run() {
    return this.execute();
  }
  execute() {
    return { results: this.sqlite.prepare(this.sql).all(...this.params).map(plain) };
  }
}

export function createD1() {
  const sqlite = new DatabaseSync(":memory:");
  const dir = new URL("../../migrations/", import.meta.url);
  for (const file of readdirSync(dir).sort()) sqlite.exec(readFileSync(new URL(file, dir), "utf8"));
  return {
    sqlite,
    prepare: (sql) => new Statement(sqlite, sql),
    async batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const results = statements.map((statement) => statement.execute());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

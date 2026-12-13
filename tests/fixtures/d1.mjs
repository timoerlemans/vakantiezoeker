// Minimale D1 op node:sqlite, genoeg voor de Worker-tests.
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const plain = (rij) => (rij ? { ...rij } : rij);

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
    return this.uitvoeren();
  }
  async run() {
    return this.uitvoeren();
  }
  uitvoeren() {
    return { results: this.sqlite.prepare(this.sql).all(...this.params).map(plain) };
  }
}

export function maakD1() {
  const sqlite = new DatabaseSync(":memory:");
  const map = new URL("../../migrations/", import.meta.url);
  for (const bestand of readdirSync(map).sort()) sqlite.exec(readFileSync(new URL(bestand, map), "utf8"));
  return {
    sqlite,
    prepare: (sql) => new Statement(sqlite, sql),
    async batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const uit = statements.map((statement) => statement.uitvoeren());
        sqlite.exec("COMMIT");
        return uit;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

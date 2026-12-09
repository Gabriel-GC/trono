import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema/index.js';

export type Schema = typeof schema;
export type Database = PostgresJsDatabase<Schema>;
/** Tipo do objeto `tx` recebido em `db.transaction(async (tx) => ...)`. */
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
/** Aceita tanto o `db` quanto um `tx`, para funções reutilizáveis dentro/fora de transações. */
export type DbOrTx = Database | Transaction;

export interface DbConnection {
  db: Database;
  /** Cliente postgres.js subjacente (para health checks / SQL cru). */
  client: postgres.Sql;
  close: () => Promise<void>;
}

export interface CreateDbOptions {
  /** Tamanho máximo do pool de conexões. */
  max?: number;
}

export function createDb(url: string, options: CreateDbOptions = {}): DbConnection {
  const client = postgres(url, {
    max: options.max ?? 10,
    // Silencia NOTICEs (ex.: "relation already exists" em migrations).
    onnotice: () => {},
  });
  const db = drizzle(client, { schema });
  return {
    db,
    client,
    close: () => client.end({ timeout: 5 }),
  };
}

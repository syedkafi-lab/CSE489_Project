import { Pool, PoolClient } from "pg";
import { AuthPrincipal } from "../types";

/**
 * Control #11: Parameterized PostgreSQL client with Row-Level Security (RLS) session scoping.
 * Every authenticated request sets transaction-local session variables before running parameterized SQL.
 */
export class PostgresRlsClient {
  private readonly pool: Pool | null;

  constructor(databaseUrl?: string) {
    this.pool = databaseUrl
      ? new Pool({
          connectionString: databaseUrl,
          max: 15,
          idleTimeoutMillis: 30_000,
          connectionTimeoutMillis: 5_000,
        })
      : null;
  }

  get isConfigured(): boolean {
    return this.pool !== null;
  }

  async withRlsTransaction<T>(
    principal: Pick<AuthPrincipal, "sub" | "systemRole" | "activeDepartment"> | null,
    work: (client: PoolClient) => Promise<T>
  ): Promise<T> {
    if (!this.pool) {
      throw new Error("DATABASE_URL is not configured.");
    }
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      if (principal) {
        // Strictly parameterized SET LOCAL via set_config() — zero SQL interpolation.
        await client.query("SELECT set_config('app.user_id', $1, true)", [principal.sub]);
        await client.query("SELECT set_config('app.system_role', $1, true)", [principal.systemRole]);
        await client.query("SELECT set_config('app.active_department', $1, true)", [
          principal.activeDepartment,
        ]);
      }
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
    }
  }
}

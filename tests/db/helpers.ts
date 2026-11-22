import { randomUUID } from "node:crypto";
import pg from "pg";

/**
 * Test helpers that impersonate Supabase API roles directly in Postgres.
 * `asUser` behaves like a request carrying that user's JWT: RLS applies.
 */
export const pool = new pg.Pool({
  connectionString:
    process.env.TEST_DATABASE_URL ?? "postgres://postgres@127.0.0.1:54329/academy_test",
  max: 4,
});

type Row = Record<string, unknown>;

async function run<T extends Row = Row>(
  role: "anon" | "authenticated" | "service_role" | null,
  userId: string | null,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    if (role) await client.query(`set local role ${role}`);
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify(userId ? { sub: userId, role: "authenticated" } : { role: role ?? "anon" }),
    ]);
    const res = await client.query(sql, params);
    await client.query("commit");
    return res.rows as T[];
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    client.release();
  }
}

export const asUser = <T extends Row = Row>(userId: string, sql: string, params?: unknown[]) =>
  run<T>("authenticated", userId, sql, params);
export const asAnon = <T extends Row = Row>(sql: string, params?: unknown[]) =>
  run<T>("anon", null, sql, params);
export const asService = <T extends Row = Row>(sql: string, params?: unknown[]) =>
  run<T>("service_role", null, sql, params);
/** Superuser: seeding only (stands in for Supabase Auth creating auth.users rows). */
export const asAdmin = <T extends Row = Row>(sql: string, params?: unknown[]) =>
  run<T>(null, null, sql, params);

/** Simulates a person who has verified their phone with Supabase Auth (SMS OTP). */
export async function createAuthUser(): Promise<{ id: string; phone: string }> {
  const id = randomUUID();
  // Random 7 digits so separate test files never collide.
  const digits = `1612${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`;
  // Supabase stores phone numbers without the leading "+".
  await asAdmin("insert into auth.users (id, phone) values ($1, $2)", [id, digits]);
  return { id, phone: `+${digits}` };
}

/** Full invite → claim → verify → accept flow. Returns the new user id. */
export async function onboard(token: string): Promise<string> {
  const user = await createAuthUser();
  await asService("select public.claim_invitation($1, $2)", [token, user.phone]);
  await asUser(user.id, "select * from public.accept_invitation($1)", [token]);
  return user.id;
}

export async function expectDenied(promise: Promise<unknown>, pattern?: RegExp) {
  let error: unknown;
  try {
    await promise;
  } catch (e) {
    error = e;
  }
  if (!error) throw new Error("Expected the database to reject this operation, but it succeeded");
  if (pattern && !pattern.test(String((error as Error).message))) {
    throw new Error(`Rejected with an unexpected error: ${(error as Error).message}`);
  }
}

import "server-only";
import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";

/**
 * ⚠️ SERVICE-ROLE client: bypasses Row Level Security.
 * Only for the few operations that must happen before a user has a session
 * (claiming an invite, creating the auth user, rate limiting).
 * `server-only` makes the build fail if this is ever imported by client code.
 */
export function createAdminClient() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("Missing environment variable SUPABASE_SECRET_KEY. See .env.example.");
  return createClient(publicEnv.supabaseUrl(), key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

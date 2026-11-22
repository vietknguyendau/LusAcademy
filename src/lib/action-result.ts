import { unstable_rethrow } from "next/navigation";

/** Server actions return translation keys, never raw database errors. */
export type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

/**
 * Wraps a server action so unexpected failures (network, misconfiguration)
 * show a friendly message instead of a crash screen. Redirects still work.
 */
export async function guarded<T>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await fn();
  } catch (error) {
    unstable_rethrow(error);
    console.error("server action failed", error);
    return { ok: false, error: "common.tryAgain" };
  }
}

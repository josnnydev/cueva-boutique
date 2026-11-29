import { createClient } from "@supabase/supabase-js";

// Node 22 y Bun ya exponen WebSocket global. La app no usa Realtime, así que
// no hace falta el transport `ws` ni esa dependencia.
export function createSupabaseClient(url, key, options = {}) {
  return createClient(url, key, {
    ...options,
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      ...(options.auth || {})
    }
  });
}

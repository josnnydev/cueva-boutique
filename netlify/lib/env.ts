type RuntimeEnv = Record<string, unknown>;

let runtimeEnv: RuntimeEnv | null = null;

/**
 * Inyecta las variables de entorno del hosting actual.
 * Netlify las expone en `process.env`; Cloudflare Pages/Workers entrega los
 * secrets y variables en `context.env`, así que el adaptador de Pages las
 * registra aquí antes de ejecutar la API.
 */
export function setRuntimeEnv(values: RuntimeEnv | null | undefined): void {
  runtimeEnv = values || null;
}

function readProcessEnv(name: string): string {
  if (typeof process === "undefined" || !process.env) return "";
  return String(process.env[name] || "");
}

function readRaw(name: string): string {
  if (runtimeEnv !== null) {
    const value = runtimeEnv[name];
    return value === undefined || value === null ? "" : String(value);
  }
  return readProcessEnv(name);
}

function read(name: string): string {
  return readRaw(name).trim();
}

// Supabase renombró las claves: `SUPABASE_SECRET_KEY` (sb_secret_...)
// sustituye a la antigua `service_role`. Aceptamos ambas durante la transición.
function secretKey(): string {
  return read("SUPABASE_SECRET_KEY") || read("SUPABASE_SERVICE_ROLE_KEY");
}

export const env = {
  get SUPABASE_URL(): string {
    return read("SUPABASE_URL");
  },
  get SUPABASE_ANON_KEY(): string {
    return read("SUPABASE_ANON_KEY");
  },
  get SUPABASE_SECRET_KEY(): string {
    return secretKey();
  },
  // Alias heredado: el resto del código sigue leyendo este nombre.
  get SUPABASE_SERVICE_ROLE_KEY(): string {
    return secretKey();
  },
  get SESSION_SECRET(): string {
    return read("SESSION_SECRET");
  },
  get ALLOWED_ORIGIN(): string {
    return read("ALLOWED_ORIGIN");
  },
  get NETLIFY_BUILD_HOOK(): string {
    return read("NETLIFY_BUILD_HOOK");
  },
  // Deploy hook de Cloudflare Pages (Settings → Builds & deployments).
  get CLOUDFLARE_DEPLOY_HOOK(): string {
    return read("CLOUDFLARE_DEPLOY_HOOK");
  },
  // Cloudflare Turnstile: si falta el secreto, el captcha queda desactivado.
  get TURNSTILE_SECRET_KEY(): string {
    return read("TURNSTILE_SECRET_KEY");
  },
  get CONTEXT(): string {
    return read("CONTEXT") || "dev";
  },
  get isProduction(): boolean {
    const context = read("CONTEXT");
    if (context === "production" || context === "deploy-preview") return true;
    // Cloudflare Pages marca sus builds y Functions con CF_PAGES=1.
    return read("CF_PAGES") === "1";
  },
  get configured(): boolean {
    return Boolean(
      this.SUPABASE_URL && this.SUPABASE_SECRET_KEY && this.SESSION_SECRET
    );
  }
};

export function missingEnv(): string[] {
  const missing: string[] = [];
  if (!env.SUPABASE_URL) missing.push("SUPABASE_URL");
  if (!env.SUPABASE_SECRET_KEY) missing.push("SUPABASE_SECRET_KEY");
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) missing.push("SESSION_SECRET");
  return missing;
}

# Publicar Cueva Boutique en Cloudflare Pages

Migración a Cloudflare Pages manteniendo **Netlify como respaldo** hasta verificar
todo en la URL nueva `*.pages.dev`. La tienda, el catálogo, las ofertas flash
(`America/Santo_Domingo`), el panel, los pedidos por WhatsApp, Puntos Cueva,
precios, productos, diseño y textos no cambian.

## Qué se añadió

- `functions/api/[[path]].ts`: recibe `/api` y `/api/*` y ejecuta la misma
  Function que Netlify (`netlify/functions/api.ts`) mediante un adaptador
  (`cloudflare/api.ts`). Las variables se leen de `context.env`.
- `functions/admin/[[path]].ts`: sirve el shell del panel para rutas profundas
  de `/admin/*`. Los assets `/admin/assets/*` quedan excluidos en `_routes.json`
  y se sirven como estáticos con caché inmutable.
- `functions/keepalive.ts`: equivalente HTTP de la Function programada de
  Netlify (`GET /keepalive`).
- `cloudflare/`: adaptador de `Request`/`Response`, cabeceras de seguridad y
  utilidades Web Crypto compatibles con Workers, Node y Bun.
- `_headers`: cabeceras de `netlify.toml` adaptadas a Cloudflare (CSP, HSTS,
  caché, panel, PWA). Se copia a `dist/` solo en builds de Cloudflare
  (`CF_PAGES=1`).
- `_redirects`: proxy `/offline.html /offline 200` para evitar el 308 de URLs
  limpias de Cloudflare (el service worker precachea `/offline.html`).
- `_routes.json`: limita las invocaciones de Functions a `/api`, `/api/*`,
  `/admin`, `/admin/*` y `/keepalive`, excluyendo `/admin/assets/*`.
- `scripts/build-store.mjs`: copia `_headers`, `_redirects` y `_routes.json` a
  `dist/` cuando `CF_PAGES=1`.
- `CLOUDFLARE_DEPLOY_HOOK`: deploy hook opcional para que el panel regenere la
  tienda (tiene prioridad sobre `NETLIFY_BUILD_HOOK`).

`netlify.toml`, `netlify/functions/` y el resto de la configuración de Netlify
se conservan intactos. No borres Netlify hasta completar la verificación.

---

## 1. Requisitos previos

1. El repositorio debe estar en GitHub con los últimos cambios en `main`.
2. Ten a mano los valores de `.env` o de Netlify: `SUPABASE_URL`,
   `SUPABASE_SECRET_KEY`, `SESSION_SECRET`, `ALLOWED_ORIGIN` y, si usas captcha,
   `TURNSTILE_SECRET_KEY` y `VITE_TURNSTILE_SITE_KEY`.
3. No subas `.env`, `node_modules` ni `dist` al repositorio.

---

## 2. Crear el proyecto en Cloudflare Pages

1. Entra a <https://dash.cloudflare.com> → **Workers & Pages**.
2. **Create** → **Pages** → **Connect to Git**.
3. Autoriza GitHub y selecciona `josnnydev/cueva-boutique`.
4. Configura exactamente:

| Ajuste | Valor |
| --- | --- |
| Project name | `cueva-boutique` (o el que prefieras; anota la URL `*.pages.dev`) |
| Production branch | `main` |
| Framework preset | **None** (manual; si aparece React (Vite), sobrescribe los campos) |
| Root directory | `/` (déjalo vacío) |
| Build command | `bun install --frozen-lockfile && bun run build:cloudflare` |
| Build output directory | `dist` |

> El build de Cloudflare inyecta `CF_PAGES=1`; el script `build:cloudflare` lo
> fija también para que `_headers`, `_redirects` y `_routes.json` se copien a
> `dist/` aunque se ejecute manualmente. No hace falta configurar Functions
> directory: Cloudflare detecta `functions/` en la raíz automáticamente.

---

## 3. Variables y Secrets

En el proyecto de Pages: **Settings → Variables and Secrets**. Configura en
**Production** (y duplica en **Preview** si quieres que los previews funcionen).
Los cambios de variables solo aplican en el siguiente despliegue.

### Build

| Variable | Valor | Notas |
| --- | --- | --- |
| `BUN_VERSION` | `1.4.5` | Igual que `.bun-version` y `bun.lock` |
| `NODE_VERSION` | `22.23.4` | Node del build (el runtime de Functions es Workers) |
| `SKIP_DEPENDENCY_INSTALL` | `1` | Evita doble instalación; el build command ya ejecuta `bun install` |

### Aplicación (build y runtime)

| Variable | Valor | Tipo |
| --- | --- | --- |
| `SUPABASE_URL` | `https://TU-PROYECTO.supabase.co` | Texto |
| `SUPABASE_SECRET_KEY` | `sb_secret_...` (o `service_role`) | **Secret** |
| `SESSION_SECRET` | El mismo secreto largo de Netlify (≥32 caracteres) | **Secret** |
| `ALLOWED_ORIGIN` | `https://cueva-boutique.pages.dev` (tu URL real, sin `/` final) | Texto |
| `CONTEXT` | `production` | Texto |
| `CLOUDFLARE_DEPLOY_HOOK` | URL del deploy hook (paso 5) | **Secret** |
| `TURNSTILE_SECRET_KEY` | Secret Key de Turnstile, si lo usas | **Secret** |
| `VITE_TURNSTILE_SITE_KEY` | Site Key de Turnstile, si lo usas | Texto (build) |

- `SUPABASE_ANON_KEY` no es necesaria para la tienda ni para el panel.
- **No** configures `NETLIFY_BUILD_HOOK` en Cloudflare: ahí debe ir
  `CLOUDFLARE_DEPLOY_HOOK`. Si ambos existen, el código prioriza Cloudflare.
- `ADMIN_EMAIL`, `ADMIN_PASSWORD` y `ADMIN_NAME` son solo para el seed local; no
  las pongas en Cloudflare.
- Si usas Turnstile, añade el dominio `*.pages.dev` (y luego el dominio final)
  en **Turnstile → tu sitio → Hostname Management**, y configura las dos claves
  a la vez.
- Si cambias de `pages.dev` a un dominio propio, actualiza `ALLOWED_ORIGIN` y
  vuelve a desplegar. El `same-origin` de la API acepta automáticamente el host
  real de la petición, pero CORS y documentación deben apuntar al dominio final.

Pulsa **Save and deploy**. Si el primer deploy falla, revisa los logs del build.

---

## 4. Fallback con Node si Bun falla en Cloudflare

El código no cambia: el build de la tienda y el panel funcionan con Node 22.

1. En **Settings → Variables and Secrets**, mantén `NODE_VERSION=22.23.4` y
   `SKIP_DEPENDENCY_INSTALL=1`.
2. Cambia el **Build command** por:

```bash
npm install && npm run build:cloudflare:node
```

`npm run build:cloudflare:node` ejecuta `node scripts/build-store.mjs` con
`CF_PAGES=1` y compila el panel con Vite. Necesita las mismas variables de
Supabase en el build; sin ellas el build publica el respaldo estático local.

---

## 5. Deploy hook para publicar cambios desde el panel

1. Termina el primer despliegue y comprueba que la URL `*.pages.dev` funciona.
2. En el proyecto: **Settings → Builds & deployments → Deploy hooks**.
3. **Add deploy hook**: nombre `cms`, rama `main`.
4. Copia la URL.
5. En **Variables and Secrets**, crea/edita `CLOUDFLARE_DEPLOY_HOOK` con esa URL
   (como Secret) y guarda.
6. Vuelve a desplegar (por ejemplo, **Retry deployment** o un push) para que la
   Function reciba la variable.

Desde ese momento, al guardar productos o pulsar **Ajustes → Publicar versión**
en el panel, la API llamará al deploy hook de Cloudflare y regenerará el HTML
estático, JSON-LD, sitemap, imágenes locales y versión. Sin el hook, la API y
el panel siguen funcionando en vivo, pero el HTML estático no se regenera.

---

## 6. Keepalive de Supabase en Cloudflare

Cloudflare Pages no ejecuta tareas programadas. La Function de Netlify
(`netlify/functions/keepalive.ts`) sigue existiendo como respaldo, pero tras
apagar Netlify necesitas un ping diario para que el proyecto gratuito de
Supabase no se pause. `GET https://TU-PROYECTO.pages.dev/keepalive` consulta
Supabase y responde `{"ok":true}`.

Opción recomendada: un Worker pequeño con Cron Trigger en la misma cuenta.

`keepalive-worker/index.js`:

```js
export default {
  async scheduled(_controller, _env, ctx) {
    ctx.waitUntil(fetch("https://cueva-boutique.pages.dev/keepalive"));
  }
};
```

`keepalive-worker/wrangler.toml`:

```toml
name = "cueva-keepalive"
main = "index.js"
compatibility_date = "2026-12-23"

[triggers]
crons = ["0 6 * * *"]
```

Despliega con `npx wrangler deploy` dentro de esa carpeta (o usa cualquier
servicio de cron externo que haga `GET /keepalive` una vez al día). Comprueba
manualmente `curl https://TU-PROYECTO.pages.dev/keepalive`.

---

## 7. Verificación antes de apagar Netlify

No borres `netlify.toml`, `netlify/` ni el sitio de Netlify hasta completar esta
lista en la URL `*.pages.dev`.

### 7.1 Automática

```bash
bun run verify -- https://cueva-boutique.pages.dev
```

Debe mostrar el catálogo completo, versión actual y `Todo correcto.`

### 7.2 API y cabeceras

```bash
BASE=https://cueva-boutique.pages.dev

curl -sS "$BASE/api/health"
# configured: true, missing: [], turnstile según corresponda

curl -sS -D - "$BASE/api/public/catalog" -o /dev/null
# 200, ETag, Cache-Control público y Access-Control-Allow-Origin: *

curl -sS -D - "$BASE/" -o /dev/null
# CSP, X-Frame-Options, HSTS, Referrer-Policy, Cache-Control: max-age=0

curl -sS -D - "$BASE/admin/" -o /dev/null
# Cache-Control: no-store, X-Robots-Tag: noindex, CSP

curl -sS -D - "$BASE/admin/productos/123" -o /dev/null
# 200 con index.html del panel (fallback SPA)

curl -sS -D - "$BASE/sw.js" -o /dev/null
# Cache-Control: max-age=0, must-revalidate y Service-Worker-Allowed: /

curl -sS -D - "$BASE/offline.html" -o /dev/null
# 200 (no 308) y X-Robots-Tag: noindex

curl -sS "$BASE/keepalive"
# {"ok":true,...}
```

### 7.3 Flujo funcional

- [ ] La tienda muestra los productos, precios, textos, imágenes limpias y el
      pie con la versión actual.
- [ ] Las ofertas flash rotan con la zona `America/Santo_Domingo` y los
      descuentos son los mismos que en Netlify.
- [ ] El carrito genera el pedido por WhatsApp con los mismos mensajes/totales.
- [ ] `/admin/` inicia sesión; la cookie es `HttpOnly`, `Secure`, `SameSite=Lax`.
      Navegan Productos, Pedidos, Puntos, Estadísticas, Ajustes y Actividad.
- [ ] Puntos Cueva: consulta de saldo, pedido pendiente, entrega que acredita,
      canje en un pedido, cancelación que libera reserva y no acredita. Usa un
      teléfono de prueba y limpia los datos de prueba al terminar.
- [ ] Guardar un producto actualiza la API en vivo; **Ajustes → Publicar
      versión** dispara el deploy hook y termina con un build nuevo.
- [ ] Un pedido real de prueba por WhatsApp funciona desde móvil.
- [ ] La PWA se instala, el service worker se actualiza y `/offline.html`
      funciona sin conexión.

### 7.4 Comprobaciones de seguridad

- [ ] `POST /api/...` sin cabecera `X-CB-Request: 1` devuelve 403 `CSRF_CHECK`.
- [ ] Un `Origin` ajeno devuelve 403 `ORIGIN_NOT_ALLOWED`.
- [ ] Las rutas protegidas sin cookie devuelven 401 `UNAUTHORIZED`.
- [ ] No hay claves de Supabase en el HTML, JS del navegador ni en el repo.
- [ ] `SUPABASE_SECRET_KEY`, `SESSION_SECRET` y `CLOUDFLARE_DEPLOY_HOOK` están
      como Secrets cifrados en Cloudflare.

### 7.5 Después de verificar

1. Opcional: conecta tu dominio propio en **Custom domains** y actualiza
   `ALLOWED_ORIGIN`, Turnstile, y las URLs canónicas/Open Graph/JSON-LD de
   `index.html`, `robots.txt` y `sitemap.xml` cuando decidas el dominio final.
2. Mantén Netlify sin desplegar y como respaldo mientras te familiarizas con
   Cloudflare. Puedes borrarlo más adelante si todo sigue bien.
3. No borres todavía `netlify.toml` ni `netlify/functions/` si quieres conservar
   el respaldo y la posibilidad de volver atrás.

---

## 8. Solución rápida de problemas

- **`configured: false` o faltan variables:** revisa los nombres exactos en
  **Variables and Secrets** y vuelve a desplegar; los cambios no aplican al
  despliegue ya publicado.
- **Login sin `Secure` o sesión rara:** confirma `CONTEXT=production` y que la
  URL sea HTTPS (`*.pages.dev` o dominio propio).
- **El panel se ve en blanco en una ruta profunda:** comprueba que
  `functions/admin/[[path]].ts` está desplegado y que `_routes.json` no excluye
  la ruta; solo debe excluir `/admin/assets/*`.
- **El panel no regenera la tienda:** falta `CLOUDFLARE_DEPLOY_HOOK` o no se
  volvió a desplegar después de guardarlo.
- **Error de captcha:** configura `VITE_TURNSTILE_SITE_KEY` y
  `TURNSTILE_SECRET_KEY` a la vez y agrega el hostname en Turnstile.
- **Build con Bun falla:** usa el fallback de la sección 4.
- **Sin conexión no aparece la página offline:** verifica que `/offline.html`
  responde 200 en Cloudflare y que `sw.js` se sirve con
  `Cache-Control: max-age=0, must-revalidate`.

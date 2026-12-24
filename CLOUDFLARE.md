# Cueva Boutique en Cloudflare Pages + Supabase

**Cloudflare Pages es el único hosting** de Cueva Boutique. La tienda pública, el
panel de administración y la API funcionan con Cloudflare Pages + Pages
Functions + Supabase, sin ningún otro proveedor de hosting.

La tienda pública lee el catálogo en vivo desde `/api/public/catalog` al cargar
(caché corta de 15 s), y el HTML generado en el build queda como respaldo/SEO.
Así los cambios del admin (stock, precios, agotados, ofertas, colores y
micrófono) se ven al recargar sin depender de un redespliegue. Las ofertas flash
(`America/Santo_Domingo`), el panel, los pedidos por WhatsApp, Puntos Cueva,
precios, productos, diseño y textos se mantienen.

Estado actual del catálogo en producción (23/12/2026): **43 productos** y
**7 categorías** (`Audífonos`, `Cables`, `Accesorios`, `Relojes`, `Lifestyle`,
`Perfumes` y `Vapeo y nicotina`). Los datos reales viven en Supabase y no se
modifican al desplegar.

## 1. Arquitectura y archivos clave

- `backend/api.ts`: router REST compartido. Atiende catálogo público, login,
  productos, categorías, imágenes, pedidos, Puntos Cueva, visitas, ajustes y
  build.
- `backend/lib/`: lógica del backend (auth, sesión, productos, categorías,
  imágenes, catálogo, puntos, estadísticas, validación, seguridad, Supabase).
- `cloudflare/`: adaptador de `Request`/`Response` de Cloudflare Pages
  (`cloudflare/api.ts` traduce la petición a `ApiEvent`), cabeceras de
  seguridad y utilidades Web Crypto compatibles con Workers, Node y Bun.
- `functions/api/[[path]].ts` y `functions/api/index.ts`: reciben `/api` y
  `/api/*` y ejecutan la API. Las variables se leen de `context.env`.
- `functions/admin/[[path]].ts` y `functions/admin/index.ts`: sirven el shell
  del panel para rutas profundas de `/admin/*`. Los assets `/admin/assets/*`
  quedan excluidos en `_routes.json` y se sirven como estáticos con caché
  inmutable.
- `functions/keepalive.ts`: endpoint `GET /keepalive` que consulta Supabase para
  que el proyecto gratuito no se pause por inactividad. También responde a
  `HEAD` y `POST`.
- `_headers`: CSP, HSTS, caché, panel y PWA. Se copia a `dist/` en builds de
  Cloudflare (`CF_PAGES=1`).
- `_redirects`: proxy `/offline.html /offline 200` para evitar el 308 de URLs
  limpias de Cloudflare (el service worker precachea `/offline.html`).
- `_routes.json`: limita las invocaciones de Functions a `/api`, `/api/*`,
  `/admin`, `/admin/*` y `/keepalive`, excluyendo `/admin/assets/*`.
- `scripts/build-store.mjs`: copia `_headers`, `_redirects` y `_routes.json` a
  `dist/` cuando `CF_PAGES=1`.
- `CLOUDFLARE_DEPLOY_HOOK`: deploy hook de Cloudflare Pages para que el panel
  regenere el HTML estático/SEO de respaldo. No hace falta para que la tienda
  muestre los cambios del admin.
- `js/live-catalog.js` y `js/render-card.js`: la tienda consulta
  `/api/public/catalog` al cargar, vuelve a pintar tarjetas y filtros con el
  mismo renderizador del build, y si la API falla conserva intacto el HTML
  generado. El service worker usa network-first con `no-store` para el catálogo.
- `keepalive-worker/`: Worker cron diario que llama a `GET /keepalive`.

---

## 2. Requisitos previos

1. El repositorio debe estar en GitHub con los últimos cambios en `main`.
2. Ten a mano los valores de `.env` o de Cloudflare Pages: `SUPABASE_URL`,
   `SUPABASE_SECRET_KEY`, `SESSION_SECRET`, `ALLOWED_ORIGIN` y, si usas captcha,
   `TURNSTILE_SECRET_KEY` y `VITE_TURNSTILE_SITE_KEY`.
3. No subas `.env`, `node_modules` ni `dist` al repositorio.

---

## 3. Proyecto en Cloudflare Pages

El proyecto `cueva-boutique` ya está creado y conectado a GitHub. Si necesitas
recrearlo o revisar la configuración:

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

## 4. Variables y Secrets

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
| `SESSION_SECRET` | Secreto largo (≥32 caracteres) | **Secret** |
| `ALLOWED_ORIGIN` | `https://cueva-boutique.pages.dev` (tu URL real, sin `/` final) | Texto |
| `CONTEXT` | `production` | Texto |
| `CLOUDFLARE_DEPLOY_HOOK` | URL del deploy hook (paso 6, opcional como respaldo) | **Secret** |
| `TURNSTILE_SECRET_KEY` | Secret Key de Turnstile, si lo usas | **Secret** |
| `VITE_TURNSTILE_SITE_KEY` | Site Key de Turnstile, si lo usas | Texto (build) |

- `SUPABASE_ANON_KEY` no es necesaria para la tienda ni para el panel.
- `CLOUDFLARE_DEPLOY_HOOK` es la única variable de deploy hook que usa la
  aplicación.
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

## 5. Fallback con Node si Bun falla en Cloudflare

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

## 6. Deploy hook opcional (respaldo de HTML/SEO)

La tienda ya **no depende** del deploy hook para mostrar cambios: al cargar la
página consulta `/api/public/catalog` (caché máxima de 15 s) y actualiza
productos, precios, stock, agotados, colores, micrófono y ofertas flash. Si
borras un producto, cambias un precio o lo marcas agotado en el admin, se ve al
recargar la tienda sin redesplegar.

El hook sigue siendo útil como respaldo para regenerar el HTML estático con
JSON-LD, sitemap, imágenes locales y versión (SEO y modo offline). Para
configurarlo:

1. Termina el primer despliegue y comprueba que la URL `*.pages.dev` funciona.
2. En el proyecto: **Settings → Builds & deployments → Deploy hooks**.
3. **Add deploy hook**: nombre `cms`, rama `main`.
4. Copia la URL.
5. En **Variables and Secrets**, crea/edita `CLOUDFLARE_DEPLOY_HOOK` con esa URL
   (como Secret) y guarda.
6. Vuelve a desplegar (por ejemplo, **Retry deployment** o un push) para que la
   Function reciba la variable.

Con el hook configurado, al guardar productos o pulsar **Ajustes → Publicar
versión** en el panel, la API llama al deploy hook de Cloudflare y regenera el
HTML estático. Sin el hook, la tienda, la API y el panel siguen funcionando en
vivo; solo queda sin regenerar el HTML de respaldo/SEO hasta el siguiente push.

El botón **Ajustes → Regenerar tienda ahora** llama a `POST /api/build` con
`force: true`. **Ya está configurado y verificado en producción:** desde el
admin se ejecutó `POST /api/build` con `force: true`, respondió
`{"triggered":true,"reason":"Build iniciado en Cloudflare Pages."}` y Cloudflare
Pages publicó un despliegue nuevo manteniendo la tienda operativa.

---

## 7. Keepalive de Supabase con Worker cron

Cloudflare Pages no ejecuta tareas programadas. Para que el proyecto gratuito de
Supabase no se pause por inactividad, `GET
https://cueva-boutique.pages.dev/keepalive` consulta Supabase y responde
`{"ok":true,...}` (también responde a `HEAD` y `POST`).

El Worker está en el repositorio y desplegado gratis con el plan Free de
Cloudflare Workers:

- `keepalive-worker/index.js`: `scheduled` hace el ping diario a
  `KEEPALIVE_URL` y `fetch` permite probarlo manualmente.
- `keepalive-worker/wrangler.toml`: nombre `cueva-keepalive`, cron
  `0 12 * * *` (todos los días a las 12:00 UTC = 8:00 a. m. en Santo Domingo)
  y variable `KEEPALIVE_URL = "https://cueva-boutique.pages.dev/keepalive"`.

**Estado actual: ya está desplegado y activo** en
<https://cueva-keepalive.pjosnny.workers.dev> con el cron `0 12 * * *`.
Comprobado el 23/12/2026: el Worker respondió
`{"ok":true,"url":"https://cueva-boutique.pages.dev/keepalive","status":200}`.
Los pasos siguientes quedan como referencia por si hay que recrearlo o cambiar
la URL.

### Desplegarlo de nuevo o en otra cuenta (una sola vez)

1. Inicia sesión en Cloudflare desde tu computadora:

```bash
npx wrangler login
```

2. Despliega el Worker:

```bash
cd keepalive-worker
npx wrangler deploy
```

3. Comprueba que quedó activo:

```bash
curl -sS https://cueva-keepalive.TU-SUBDOMINIO.workers.dev
# {"ok":true,"url":"https://cueva-boutique.pages.dev/keepalive","status":200}
```

4. En **Workers & Pages → cueva-keepalive → Settings → Triggers** verifica que
   aparezca el cron `0 12 * * *`. En **Logs** puedes ver la ejecución diaria.

También puedes crearlo desde el panel sin terminal: **Workers & Pages → Create
→ Worker**, pega el contenido de `keepalive-worker/index.js`, y en **Settings →
Triggers → Cron Triggers** agrega `0 12 * * *` y la variable
`KEEPALIVE_URL`.

> El Worker es gratis (el plan Free incluye Cron Triggers y 100 000
> invocaciones al día; aquí solo se usa una vez al día). Si algún día cambias
> de URL (`pages.dev` o dominio propio), actualiza `KEEPALIVE_URL` en
> `keepalive-worker/wrangler.toml` y vuelve a ejecutar `npx wrangler deploy`.
>
> Alternativa sin Worker: cualquier cron externo gratis que haga
> `GET https://TU-PROYECTO.pages.dev/keepalive` una vez al día.

---

## 8. Catálogo en vivo, ofertas flash, seguridad y SEO

### Catálogo en vivo

- `GET /api/public/catalog` responde con `ETag` y
  `Cache-Control: public, max-age=15, stale-while-revalidate=15`, además de
  `Access-Control-Allow-Origin: *`.
- `js/live-catalog.js` consulta el catálogo al cargar y actualiza tarjetas,
  precios, stock, agotados, variantes, filtros y ofertas con el renderizador
  compartido.
- `sw.js` usa network-first con `no-store` para `/api/public/catalog`, de modo
  que el service worker no sirve datos viejos.
- Si la API falla, la página conserva el HTML de respaldo generado en el build.
- El filtro de categorías se regenera desde las categorías activas de Supabase.
  En producción están activas las 7 categorías, incluidas `Perfumes` (3
  productos) y `Vapeo y nicotina` (5 productos).

### Ofertas flash

- La configuración `daily_offers` de Supabase se corrigió al valor esperado:
  `enabled: true`, `count: 6`, `highCount: 3`, `highDiscount: 15`,
  `lowDiscount: 10`, `startDate: "2026-10-31"`, `seed: 484`, `step: 0`.
  Antes tenía `highCount: 10` y `lowDiscount: 15`, por lo que no había tres
  ofertas al 15% y tres al 10%.
- `backend/lib/validation.ts` ahora rechaza `highCount > count` o
  `highDiscount < lowDiscount` desde el panel.
- `backend/lib/catalog.ts` y `scripts/build-store.mjs` sanean los valores antes
  de usarlos, de modo que un registro corrupto no vuelva a romper la tienda.
- Los productos agotados (`soldOut`) se excluyen siempre de las ofertas, tanto
  en la tienda (`js/app.js`) como en el servidor que cobra el pedido
  (`backend/lib/puntos-calc.ts` y `backend/lib/puntos.ts`). Las tarjetas
  agotadas también llevan `data-offer-eligible="false"`.
- El contador termina a medianoche de `America/Santo_Domingo` (04:00 UTC),
  calculada de forma explícita en `js/app.js`, sin depender de la zona horaria
  del navegador. La rotación diaria del servidor usa la misma zona.

### JSON-LD, URLs y mapa

- `scripts/build-store.mjs` calcula `priceRange` del JSON-LD desde el catálogo
  real. También marca `OutOfStock` en los productos agotados y actualiza el
  `lastmod` del sitemap.
- `index.html`, `robots.txt` y `sitemap.xml` apuntan a
  `https://cueva-boutique.pages.dev/`. Si usas un dominio propio, define
  `SITE_URL=https://tu-dominio` en las variables del build: `build-store.mjs`
  reemplaza automáticamente las URLs canónicas, Open Graph, JSON-LD, sitemap y
  robots.
- La CSP incluye `https://www.google.com` y `https://maps.google.com` en
  `frame-src` para que el mapa de contacto cargue. El cambio está en `_headers`
  y `cloudflare/security.ts`.
- El CORS acepta el mismo host de la petición además de `ALLOWED_ORIGIN`,
  evitando bloqueos si el sitio se abre desde el dominio `pages.dev` o un
  preview. Las mutaciones siguen exigiendo `Origin` válido y
  `X-CB-Request: 1`.

### Migración `rate_limits`

La migración de Supabase ya está aplicada: existen la tabla `public.rate_limits`
y la función `consumir_rate_limit`. Se comprobó con una llamada real a la RPC
(`allowed: true`, `remaining: 2`) y se limpió el registro de prueba. No hace
falta ejecutar SQL adicional. Si en el futuro se crea otro proyecto Supabase,
hay que ejecutar `supabase/migrations/20261110000200_seguridad.sql` y las
migraciones de `puntos` antes de usar la API.

### Stock y variantes de producto (migración aplicada)

La migración `supabase/migrations/20261223000100_variantes_stock.sql` ya está
aplicada en el proyecto Supabase `jnqmkrnfvcdppontttba`. Es segura e idempotente:
no borra productos, pedidos ni ajustes, y puede volver a ejecutarse sin
duplicar columnas ni restricciones.

Qué agrega y corrige:

- Columnas en `public.products`: `stock_quantity` (entero, por defecto `99`),
  `available_colors` (lista JSON, por defecto `[]`) y `microphone_option`
  (booleano, por defecto `false`), con restricciones de stock no negativo y
  colores en formato lista.
- Actualiza la vista `public.catalog_public` para exponer las tres columnas
  nuevas al final, sin romper la definición anterior.
- Reemplaza `public.entregar_pedido_puntos` para que, en la misma transacción
  en que se marca un pedido como **entregado**, reste el stock agrupando las
  variantes por producto (UUID). Si no alcanza el stock, lanza
  `STOCK_INSUFICIENTE` y revierte todo: el pedido sigue `nuevo`, no se acreditan
  puntos y no se descuenta stock. Si el pedido ya estaba entregado, la operación
  es idempotente y no vuelve a restar stock.
- Los productos existentes recibieron stock `99`, sin colores y sin opción de
  micrófono, por lo que siguen vendiéndose como antes (solo con cantidad).

Si necesitas ejecutarla manualmente (por ejemplo, en un proyecto Supabase nuevo
o restaurado), el paso exacto es:

1. Entra a <https://supabase.com/dashboard> → tu proyecto → **SQL Editor**.
2. Pulsa **New query**.
3. Copia y pega el contenido completo de
   `supabase/migrations/20261223000100_variantes_stock.sql`.
4. Pulsa **Run**. Debe terminar sin errores; puedes repetirlo sin riesgo.

Comportamiento en la tienda y el panel:

- **Admin → Productos → Editar/Crear:** campos editables de cantidad en stock,
  colores disponibles (uno por línea o separados por coma) y casilla para
  permitir elegir con/sin micrófono. El listado muestra stock, colores y
  micrófono, y considera **Agotado** cuando el stock es 0 o el producto está
  desactivado.
- **Tienda:** selector de color, selector con/sin micrófono solo si el producto
  lo tiene configurado y cantidad con botones `+`/`-` sin superar el stock.
  Con stock 0 se muestra **Agotado** y se bloquea el pedido; los agotados quedan
  fuera de las ofertas flash. Los productos sin variantes conservan solo el
  control de cantidad.
- **Carrito:** guarda color, micrófono y cantidad por variante, comparte el
  stock entre variantes del mismo producto y migra automáticamente el carrito
  anterior guardado en `localStorage`. El mensaje de WhatsApp incluye producto,
  color, con/sin micrófono, cantidad, precio unitario (con descuento flash si
  aplica) y total.
- **API/pedidos:** valida color, micrófono y stock contra el catálogo actual,
  agrupa cantidades repetidas de la misma variante, aplica el descuento flash
  del día y calcula los Puntos Cueva sobre el total final. El stock solo baja
  al marcar el pedido como entregado en el panel.
- **Ejemplo real configurado:** `KZ ZSN Pro X` tiene colores `Oro`, `Azul` y
  `Negro`, opción de micrófono activada y stock `12`. Puedes ajustar su stock o
  variantes desde **Admin → Productos** en cualquier momento.

> La tienda consulta el catálogo en vivo al cargar, por lo que el stock,
> precios, agotados, variantes y ofertas se ven al recargar sin esperar al
> redespliegue. El HTML estático de respaldo/SEO se regenera con el deploy hook
> opcional o con un push (ver paso 6).

---

## 9. Verificación en producción

Cloudflare Pages es el único hosting. Verifica siempre en
`https://cueva-boutique.pages.dev` después de cada despliegue.

### 9.1 Automática

```bash
bun run verify -- https://cueva-boutique.pages.dev
```

Debe mostrar el catálogo completo, versión actual y `Todo correcto.`

### 9.2 API y cabeceras

```bash
BASE=https://cueva-boutique.pages.dev

curl -sS "$BASE/api/health"
# configured: true, missing: [], turnstile según corresponda

curl -sS -D - "$BASE/api/public/catalog" -o /dev/null
# 200, ETag, Cache-Control público con max-age=15 y Access-Control-Allow-Origin: *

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

### 9.3 Flujo funcional

- [ ] La tienda muestra los productos, precios, textos, imágenes limpias y el
      pie con la versión actual.
- [ ] Las categorías activas aparecen como filtros; en producción están
      `Perfumes` (3) y `Vapeo y nicotina` (5).
- [ ] Las ofertas flash rotan con la zona `America/Santo_Domingo` y muestran
      siempre 6 productos distintos: 3 al 15% y 3 al 10%, sin agotados, con
      precio original tachado, precio final y etiqueta.
- [ ] El carrito genera el pedido por WhatsApp con los mismos mensajes/totales,
      incluyendo color, con/sin micrófono, cantidad y precio unitario final.
- [ ] Un producto con stock, colores y micrófono muestra sus selectores y
      botones `+`/`-`; no deja superar el stock; con stock 0 muestra **Agotado** y
      bloquea el pedido. Un producto sin variantes conserva solo la cantidad.
- [ ] `/admin/` inicia sesión; la cookie es `HttpOnly`, `Secure`, `SameSite=Lax`.
      Navegan Productos, Pedidos, Puntos, Estadísticas, Ajustes y Actividad. El
      formulario de producto permite editar stock, colores y micrófono.
- [ ] Puntos Cueva: consulta de saldo, pedido pendiente, entrega que acredita y
      descuenta stock, canje en un pedido, cancelación que libera reserva y no
      acredita. Si el stock no alcanza al entregar, la API responde
      `STOCK_INSUFICIENTE` sin acreditar puntos ni cambiar el pedido. Usa un
      teléfono de prueba y limpia los datos de prueba al terminar.
- [ ] Al cambiar un precio, stock o agotado desde el admin, al recargar la
      tienda se ve el cambio sin redesplegar (caché máxima de 15 s). Si la API
      falla, la página sigue mostrando el HTML de respaldo, nunca en blanco.
- [ ] Guardar un producto actualiza la API en vivo; **Ajustes → Publicar
      versión** o **Regenerar tienda ahora** dispara el deploy hook de respaldo
      y termina con un build nuevo.
- [ ] Un pedido real de prueba por WhatsApp funciona desde móvil.
- [ ] La PWA se instala, el service worker se actualiza y `/offline.html`
      funciona sin conexión.

### 9.4 Comprobaciones de seguridad

- [ ] `POST /api/...` sin cabecera `X-CB-Request: 1` devuelve 403 `CSRF_CHECK`.
- [ ] Un `Origin` ajeno devuelve 403 `ORIGIN_NOT_ALLOWED`.
- [ ] Las rutas protegidas sin cookie devuelven 401 `UNAUTHORIZED`.
- [ ] No hay claves de Supabase en el HTML, JS del navegador ni en el repo.
- [ ] `SUPABASE_SECRET_KEY`, `SESSION_SECRET` y `CLOUDFLARE_DEPLOY_HOOK` están
      como Secrets cifrados en Cloudflare.

### 9.5 Después de verificar

1. Opcional: conecta tu dominio propio en **Custom domains** y actualiza
   `ALLOWED_ORIGIN`, Turnstile, y las URLs canónicas/Open Graph/JSON-LD de
   `index.html`, `robots.txt` y `sitemap.xml` cuando decidas el dominio final.
2. Revisa que el último despliegue en **Cloudflare → Workers & Pages →
   cueva-boutique** esté activo y que el Worker `cueva-keepalive` siga con su
   cron.
3. Conserva las copias de seguridad de Supabase (`bun run backup`): Cloudflare
   Pages no almacena la base de datos.

---

## 10. Solución rápida de problemas

- **`configured: false` o faltan variables:** revisa los nombres exactos en
  **Variables and Secrets** y vuelve a desplegar; los cambios no aplican al
  despliegue ya publicado.
- **Login sin `Secure` o sesión rara:** confirma `CONTEXT=production` y que la
  URL sea HTTPS (`*.pages.dev` o dominio propio).
- **El panel se ve en blanco en una ruta profunda:** comprueba que
  `functions/admin/[[path]].ts` está desplegado y que `_routes.json` no excluye
  la ruta; solo debe excluir `/admin/assets/*`.
- **El panel no regenera el HTML estático:** falta `CLOUDFLARE_DEPLOY_HOOK` o no
  se volvió a desplegar después de guardarlo. Los cambios del admin sí se ven
  igualmente en la tienda porque el catálogo se lee en vivo.
- **La tienda tarda unos segundos en mostrar un cambio:** la API del catálogo
  tiene caché máxima de 15 s; recarga sin caché (`Ctrl/Cmd + Shift + R`). Si
  persiste, comprueba `/api/public/catalog` y la consola del navegador.
- **Error de captcha:** configura `VITE_TURNSTILE_SITE_KEY` y
  `TURNSTILE_SECRET_KEY` a la vez y agrega el hostname en Turnstile.
- **Build con Bun falla:** usa el fallback de la sección 5.
- **Sin conexión no aparece la página offline:** verifica que `/offline.html`
  responde 200 en Cloudflare y que `sw.js` se sirve con
  `Cache-Control: max-age=0, must-revalidate`.
- **`/keepalive` no responde:** verifica que `functions/keepalive.ts` esté
  desplegado y que el Worker tenga `KEEPALIVE_URL` apuntando a
  `https://cueva-boutique.pages.dev/keepalive`.

---

## 11. Lista corta de revisión mensual (plan gratuito)

Todo lo de abajo se puede hacer gratis en unos 10 minutos:

- [ ] Abrir `https://cueva-boutique.pages.dev/` y confirmar que carga la tienda,
      las categorías (incluidas Perfumes y Vapeo y nicotina), las ofertas flash y
      el contador; revisar que no haya productos agotados entre las ofertas.
- [ ] Abrir `https://cueva-boutique.pages.dev/admin/`, iniciar sesión y mirar
      **Pedidos**, **Puntos** y **Actividad**. Cerrar sesión al terminar.
- [ ] En **Cloudflare Dashboard → Workers & Pages → cueva-boutique**:
      confirmar que el último despliegue fue correcto y que hay cuota gratis
      disponible (Pages Free: 500 builds/mes; Functions: 100 000 invocaciones/día).
- [ ] En **Workers & Pages → cueva-keepalive → Settings → Triggers**: confirmar
      que el cron `0 12 * * *` sigue activo; abrir la URL
      `https://cueva-keepalive.pjosnny.workers.dev` y verificar `{"ok":true}`.
- [ ] En **Supabase → Project Settings → Usage**: confirmar que el proyecto no
      está pausado y que el uso de base de datos/Storage está dentro del plan
      gratuito. Abrir Supabase al menos una vez al mes (el Worker mantiene el
      ping diario, pero revisar el uso evita sorpresas).
- [ ] Hacer un pedido de prueba por WhatsApp desde el móvil y confirmar que
      llega el mensaje con el producto y el total correctos (sin dejar datos de
      prueba en el panel).
- [ ] Revisar que **Cloudflare → Notifications** tenga avisos por correo de
      fallos de despliegue o límites de uso.
- [ ] Opcional: descargar un respaldo con `bun run backup` y guardarlo fuera del
      proyecto.

---

## 12. Estado de la verificación (24 de diciembre de 2026)

- **Pruebas automáticas locales:** `bun test` (44 pruebas), `bun run typecheck`
  y `CF_PAGES=1 bun run build` en verde. Incluyen schemas de stock, colores y
  micrófono, items con variantes, render de controles, agotado con stock 0,
  ofertas sin agotados, render de botones de categoría y mapeo del catálogo en
  vivo de la API.
- **Filtros de categoría dinámicos:** `build-store.mjs` regenera los botones de
  `.filters` desde las categorías activas de Supabase (conserva el orden actual
  y añade las nuevas al final). En la verificación local se publicaron 43
  productos y 7 categorías.
- **Variantes y stock en local (navegador + API + Supabase):** `KZ ZSN Pro X`
  muestra Oro/Azul/Negro, micrófono y stock 12; los botones `+`/`-` llegan hasta
  12 y se deshabilitan; el carrito y WhatsApp muestran producto, variante,
  cantidad, precio unitario y total. Validaciones API: producto agotado
  `PRODUCTO_AGOTADO`, color o micrófono faltante/inválido `VARIANTE_INVALIDA`,
  cantidad sobre stock `STOCK_INSUFICIENTE`, variante combinada sobre el límite
  `CANTIDAD_INVALIDA`. Al intentar entregar con stock insuficiente la API
  responde 409 `STOCK_INSUFICIENTE` sin acreditar puntos ni descontar stock.
- **Panel admin local con variantes:** el listado muestra la columna Stock y el
  formulario de edición carga stock, colores y micrófono; el formulario de
  producto nuevo parte con stock 99, sin colores y sin micrófono.
- **Tienda pública en producción (`https://cueva-boutique.pages.dev`):**
  - `bun run verify -- https://cueva-boutique.pages.dev` en verde con el
    catálogo completo y el panel compilado.
  - Navegador headless: **43 tarjetas**, **7 agotados**, **7 categorías**
    (`Audífonos` 17, `Cables` 11, `Accesorios` 1, `Relojes` 2, `Lifestyle` 4,
    `Perfumes` 3 y `Vapeo y nicotina` 5). Los precios, stock y estado agotado de
    las 43 tarjetas coincidieron con `/api/public/catalog`.
  - Ofertas flash: 6 productos distintos, 3 al 15% y 3 al 10%, sin agotados,
    con precio original tachado, precio final y etiqueta; contador hasta
    medianoche de Santo Domingo con delta menor de 90 s.
  - Filtros `Perfumes` (3 Lattafa) y `Vapeo y nicotina` (5 productos)
    funcionando. `KZ ZSN Pro X` muestra stock 12, colores Oro/Azul/Negro y
    opción de micrófono; al elegir `Azul` + `Sin micrófono` + cantidad 2 el
    carrito muestra `Color: Azul · Sin micrófono`, total `$2,502` con el
    descuento flash del 10% y el enlace de WhatsApp incluye
    `2 × KZ ZSN Pro X (Color: Azul, Sin micrófono) — $1,251 c/u (10% OFF) = $2,502`.
  - Cero errores de consola o peticiones fallidas (ignorando el bloqueo
    intencional de `wa.me`).
- **Admin, CRUD y reflejo en vivo en producción:** login/logout con cookie
  `HttpOnly`, `Secure` y `SameSite=Lax`; se creó un producto temporal de prueba
  con stock 5, colores Rojo/Azul y micrófono activo y apareció al instante en la
  API y en la tienda (44 tarjetas). Se editó a precio `$1,450`, stock 7, colores
  Rojo/Azul/Verde y sin micrófono; el catálogo lo reflejó y la tienda lo mostró
  al recargar en ~2 s. Después se eliminó desde el admin y la tienda volvió a 43
  productos. **No se modificó ningún producto, precio ni dato real.**
- **Puntos Cueva y pedidos en producción:** con el producto temporal y un
  teléfono de prueba se verificó saldo 0, pedido pendiente con 14 puntos,
  cancelación (saldo 0, sin acreditar), entrega de un pedido (14 puntos
  disponibles y stock 7 → 6), ajuste `+50` (saldo 64), canje de 50 puntos
  (`subtotal $1,450`, `descuento $250`, `total $1,200`, `puntosGanados 12`) y
  entrega con stock 6 → 5 y saldo final 26. El admin listó los 3 pedidos
  (`entregado:1200`, `entregado:1450`, `cancelado:1450`). Los pedidos, puntos,
  movimientos, cliente y auditorías del teléfono de prueba se eliminaron al
  terminar.
- **Deploy hook desde el admin:** el botón **Regenerar tienda ahora** ejecutó
  `POST /api/build` con `force: true` y respondió
  `{"triggered":true,"reason":"Build iniciado en Cloudflare Pages."}`; Cloudflare
  Pages publicó un despliegue nuevo y la tienda siguió operativa.
- **Keepalive:** `GET /keepalive` en producción responde `{"ok":true,...}`; el
  Worker pasó las pruebas unitarias, `wrangler deploy --dry-run` y está
  desplegado en <https://cueva-keepalive.pjosnny.workers.dev> con cron
  `0 12 * * *` (respondió `{"ok":true,...,"status":200}`).
- **Catálogo en vivo sin redespliegue:** prueba real cambiando temporalmente en
  Supabase `Cable KZ Type-C` de `$650`/stock `99` a `$651`/stock `0`; la API lo
  reflejó en ~0,2 s y la tienda al recargar mostró `$651`, `Agotado` y lo sacó
  de ofertas en ~2,6 s, sin build nuevo. Datos restaurados a `$650`/stock `99`.
- **Seguridad y configuración manual verificada:** `ALLOWED_ORIGIN` es
  `https://cueva-boutique.pages.dev`; un `POST` con un `Origin` ajeno responde
  403 `ORIGIN_NOT_ALLOWED`, mientras que con el origen correcto pasa la
  comprobación (sin `X-CB-Request` responde `CSRF_CHECK`, no
  `ORIGIN_NOT_ALLOWED`). `CLOUDFLARE_DEPLOY_HOOK` está configurado y funcionando.
- **Limpieza completada:** el backend compartido se movió de la carpeta antigua
  a `backend/`, la API de Pages usa un adaptador propio sin tipos de terceros y
  se eliminaron la configuración, variables y documentación exclusivas del
  hosting anterior. No se borró nada de Supabase ni se alteraron precios,
  productos o datos reales; solo se crearon y limpiaron registros temporales de
  prueba.
- **Verificación posterior a la limpieza (24/12/2026, commit `607262d`):**
  `bun run verify -- https://cueva-boutique.pages.dev` confirmó 43 productos,
  7 categorías y 86 URLs de imagen. `/api/public/catalog` respondió con
  `Cache-Control: public, max-age=15, stale-while-revalidate=15` y sin cabeceras
  del hosting anterior; `/api/health` → `configured: true`; `/keepalive` y el
  Worker → `ok: true`; `/admin/` → `Cache-Control: no-store` y
  `X-Robots-Tag: noindex, nofollow`. Se repitió un CRUD temporal por API
  (crear con stock 5, colores Rojo/Azul y micrófono; editar a `$1,450`, stock 7,
  colores Rojo/Azul/Verde y sin micrófono; verlo en el catálogo público y
  eliminarlo), quedando de nuevo 43 productos. Se disparó el deploy hook con
  `POST /api/build` (`force: true`) y respondió `Build iniciado en Cloudflare
  Pages.`; el logout devolvió la cookie con `Max-Age=0`. Los registros
  temporales de producto y auditoría se eliminaron y no se tocaron datos reales.

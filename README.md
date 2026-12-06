# MercaNova

Tienda de tecnología para el obligatorio de Sistemas de Soporte de Decisión. Permite buscar en el catálogo, pedir recomendaciones por texto o voz, comparar productos y completar una compra simulada. Las órdenes y el stock se guardan en PostgreSQL.

## Requisitos

- **Con Docker**, necesitás Git, Docker Engine o Docker Desktop, y Docker Compose v2. La aplicación y la base se ejecutan en contenedores.
- **Sin Docker**, necesitás Git, Node.js 24 con npm y una base PostgreSQL 16 o superior que tenga pgvector disponible. El usuario de la base debe poder habilitar la extensión `vector`, si todavía no está habilitada, y aplicar las migraciones.
- **Para el asistente**, necesitás una clave de Gemini API (Google AI Studio) para consultas escritas y de voz y para generar embeddings. Con la clave vacía se puede navegar el catálogo y completar compras con el carrito.

## Obtener y configurar el proyecto

```sh
git clone --branch develop https://github.com/JoaquinDecia/SistemasDeSoporteDeDecision-289568-319108-308012.git
cd SistemasDeSoporteDeDecision-289568-319108-308012
```

En la raíz, creá `.env` a partir de `.env.example`.

```powershell
# Windows PowerShell
Copy-Item .env.example .env
```

```sh
# Linux o macOS
cp .env.example .env
```

| Variable | Uso |
| --- | --- |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Usuario, contraseña y base que crea Compose. Los valores de ejemplo son para la demo local. |
| `POSTGRES_PORT` | Puerto que Compose publica en la máquina. Por defecto, `5432`. |
| `DATABASE_URL` | Conexión que usan la aplicación y los scripts cuando se ejecutan fuera de Docker. Ajustala al puerto y a las credenciales de tu base. Compose configura su propia conexión a `db:5432`. |
| `APP_PORT` | Puerto que Compose publica para la aplicación. Por defecto, `3000`. |
| `GEMINI_API_KEY` | Clave personal de Gemini. Guardala en tu `.env` local y mantené vacía la entrada en `.env.example`. Git ignora `.env`. |
| `E2E_DATABASE_URL` | Conexión a una base descartable para Playwright. Solo hace falta al ejecutar las pruebas de navegador. |

## Ejecutar con Docker Compose

Con el motor de Docker en ejecución, corré este comando desde la raíz.

```sh
docker compose up --build
```

Compose inicia PostgreSQL con pgvector, aplica las migraciones y carga el Excel incluido en `data/`. Cuando termine la carga, abrí [http://localhost:3000](http://localhost:3000). Si cambiaste `APP_PORT`, usá ese puerto. La primera ejecución puede tardar por la descarga de imágenes y la carga inicial.

Si alguno de los puertos está ocupado, cambiá `APP_PORT` o `POSTGRES_PORT` en `.env`. Para detener la aplicación, presioná **Ctrl+C** y corré `docker compose down`. El volumen conserva el inventario y las órdenes simuladas.

## Ejecutar con Node.js y PostgreSQL

Con PostgreSQL y pgvector listos, creá una base vacía o usá una base de demo dedicada y configurá su conexión en `DATABASE_URL`. Corré estos comandos desde la raíz del repositorio.

```sh
npm ci
node --env-file=.env --import tsx scripts/bootstrap-db.ts
npm run dev
```

La segunda línea aplica las migraciones y carga el catálogo del Excel. Abrí la URL que indique Next.js, normalmente [http://localhost:3000](http://localhost:3000). Para elegir otro puerto, ejecutá `npm run dev -- --port 3001`. Presioná **Ctrl+C** para detener el servidor.

Si querés correr solo la base en un contenedor, ejecutá `docker compose up -d --wait db` antes de esos tres comandos y apuntá `DATABASE_URL` al puerto publicado en `POSTGRES_PORT`.

## Comprobar la instalación

1. En **Catálogo**, buscá `MON-10000` y verificá que aparezca el monitor con precio y disponibilidad.
2. Agregá una unidad al carrito. Entrá al checkout, elegí **Retiro simulado**, revisá y confirmá la compra.
3. Abrí la orden desde **Órdenes**. Al volver al catálogo, el monitor debe mostrar una unidad menos.
4. Con Gemini configurado, enviá «Mostrame monitores de hasta USD 600» y verificá las recomendaciones. Para probar voz, permití el acceso al micrófono en el navegador, grabá la misma consulta y seleccioná **Detener y enviar**.

## Pruebas

- `npm test`, `npm run lint` y `npm run typecheck` ejecutan las verificaciones locales de código.
- `npm run test:int` usa PostgreSQL con el catálogo cargado. Exportá `DATABASE_URL` en la terminal para ese comando.
- La [guía de Playwright](docs/pruebas/e2e.md) explica cómo correr los recorridos de compra en el navegador.
- La [guía de Gemini](docs/asistente/gemini-tools.md) explica cómo correr `npm run eval:gemini` a pedido y revisar los informes.

# Pruebas E2E de compra

Playwright abre la tienda en Chromium y usa el catálogo de PostgreSQL con pgvector. Las pruebas usan una sesión de navegador por caso y no requieren una clave de Gemini.

## Cómo ejecutar

1. Instalá las dependencias con `npm ci` y Chromium con `npx playwright install --only-shell chromium`. En Linux, agregá `--with-deps` si faltan las dependencias del navegador.
2. Usá una base descartable de PostgreSQL con pgvector. Configurá `DATABASE_URL` para esa base y corré `npm run db:bootstrap` con `GEMINI_API_KEY` vacía para aplicar las migraciones y cargar el Excel.
3. Asigná la misma conexión a `E2E_DATABASE_URL` y ejecutá `npm run test:e2e`. Playwright levanta la tienda en el puerto 3100. La compra registra una orden simulada y descuenta una unidad del SKU `MON-10000`. Usá una base nueva para restablecer el catálogo de la prueba.
4. Abrí el reporte con `npx playwright show-report`. Cada caso adjunta una captura y, si falla, el reporte incluye la traza.

El workflow del hito pasa la conexión de su PostgreSQL descartable a Playwright y publica el reporte HTML como artefacto `reporte-e2e` en los PR de `develop` a `main`.

El caso de confirmación también verifica una caída de disponibilidad después de revisar la compra. En la base de pruebas reserva temporalmente las unidades disponibles, comprueba que la confirmación no modifica el inventario ni crea una orden y restaura las reservas al terminar. El reporte adjunta `confirmacion-sin-stock.png`.

## Evidencia para el documento técnico

Ejecución local del 5 de diciembre de 2026 con Chromium y PostgreSQL 17 con pgvector. Pasaron los dos casos.

| Recorrido | Verificación | Captura |
| --- | --- | --- |
| Compra simulada | Se buscó por SKU, se agregó una unidad, se confirmó el retiro, se consultó la orden y el catálogo mostró una unidad menos. | [Orden confirmada](evidencia-e2e/orden-confirmada.png) |
| Stock insuficiente | La tienda rechazó la cantidad solicitada, conservó el carrito y no registró una orden ni descontó stock. | [Error de stock](evidencia-e2e/stock-insuficiente.png) |

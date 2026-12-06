# Gemini con tools y salida estructurada

Se verificó la combinación con Gemini `gemini-3.5-flash-lite` y el adaptador de Google del Vercel AI SDK. El mismo flujo ejecutó una tool que devolvió un código conocido y validó con Zod el objeto final que contenía ese código.

El adaptador usa `generateText` con `Output.object`. En los primeros pasos mantiene disponibles las herramientas que pueden ejecutarse. Cuando terminan, `prepareStep` desactiva las tools y le permite al modelo responder con el objeto final. El límite de pasos deja lugar para esa respuesta.

Para repetir la verificación con Gemini real, configurá `GEMINI_API_KEY` en el entorno y ejecutá `npm run test:gemini-tools`. Los tests de integración ejecutan el recorrido de compra con el modelo simulado.

En el recorrido mínimo, el modelo busca productos y solicita agregarlos al carrito. El sitio muestra los productos y los importes que devolvió la base de datos. La confirmación de compra se ejecuta mediante el botón del carrito y crea la orden en PostgreSQL.

## Evaluación del asistente con Gemini real

Con el catálogo del Excel cargado en PostgreSQL con pgvector, configurá `DATABASE_URL` y `GEMINI_API_KEY` en el entorno o en el `.env` local. Si necesitás preparar la base, ejecutá `npm run db:bootstrap`. Después ejecutá a pedido:

```bash
npm run eval:gemini
```

Se prueban ocho escenarios: aclaración de un pedido ambiguo, búsqueda con presupuesto, detalle por SKU, comparación, referencia inexistente, SKU fuera de presupuesto, producto agotado con sustitutos y seguimiento de una comparación. El seguimiento primero ejecuta una comparación y reutiliza ese intercambio como historial para preguntar cuál de los dos productos tiene más stock.

El script usa el mismo asistente, adaptador de Gemini y catálogo que la aplicación. Cada caso registra las tools ejecutadas y contrasta los precios y el stock mostrados con las lecturas del catálogo. No modifica el carrito ni registra órdenes. Las llamadas a Gemini se espacian durante la evaluación para respetar la cuota por minuto.

El comando guarda un JSON con fecha, resultado por caso, respuesta, trazas redactadas y datos utilizados en `reports/gemini/`. Termina con código 1 si falta configuración, falla una verificación o el proveedor no responde. El registro «sin ejecutar» indica que no se llamó a Gemini. El directorio de informes locales se excluye de Git y la evaluación no corre en CI.

### Ejecución del 5 de diciembre de 2026

**Resultado: 2 de 5 casos aprobados.** Se usó Gemini real y el Excel del repositorio cargado en una base local efímera de PGlite con pgvector, sin embeddings precargados. El motor de Docker no estaba disponible. [Informe de ejecución](evidencia-gemini/2026-12-05.json)

| Caso | Resultado observado |
| --- | --- |
| Solicitud ambigua | Pidió el tipo de producto sin publicar precio ni stock. |
| Búsqueda con presupuesto | No llamó a `buscar_productos` ni devolvió resultados. |
| Detalle por SKU | Encontró el producto y mostró el precio y el stock del catálogo. La tool de detalle no devolvió datos. |
| Comparación | Pidió el tipo de producto pese a que la consulta incluía dos IDs. No llamó a la tool de comparación. |
| Referencia inexistente | Indicó que no encontró el producto sin publicar precio ni stock. |

### Validación tras las correcciones

**Resultado: 5 de 5 casos aprobados.** Se repitió `npm run eval:gemini` con Gemini real y el catálogo del Excel cargado en PostgreSQL nativo 16.15 con pgvector 0.6.0, en una base descartable de WSL. [Informe de validación](evidencia-gemini/2026-12-05-validacion.json)

La búsqueda con presupuesto ejecutó `buscar_productos`. El detalle por SKU ejecutó `buscar_productos` y luego `ver_detalle_producto`, con un resultado válido. La comparación ejecutó `comparar_productos` con los dos IDs solicitados. Los casos de aclaración y referencia inexistente siguieron pasando.

### Evaluación ampliada

**Resultado: 8 de 8 casos aprobados en cada una de dos corridas**, con Gemini real y el catálogo cargado en PostgreSQL nativo 16.15 con pgvector 0.6.0. [Primera corrida](evidencia-gemini/2026-12-05-ampliada-1.json) · [Segunda corrida](evidencia-gemini/2026-12-05-ampliada-2.json)

El monitor de USD 468,62 quedó fuera del tope de USD 300. Para el dock agotado se mostró el sustituto disponible de USD 345,31 y se excluyó el que superaba USD 350. En el seguimiento, el asistente recuperó los dos monitores del turno anterior, volvió a consultar sus fichas y señaló el de mayor stock, aunque el otro era más barato.

### Prueba de voz en el navegador

Chromium grabó un audio sintético mediante un micrófono simulado y lo envió a la ruta de transcripción. Gemini devolvió «I am looking for a monitor under $600.» y la tienda mostró ocho productos con stock dentro de ese presupuesto. [Evidencia de voz](evidencia-gemini/2026-12-05-voz.json)

Para el ensayo de la demo, repetí el recorrido con el micrófono que se usará al grabar. Pulsá **Grabar consulta**, decí «Busco un monitor de hasta 600 dólares» y pulsá **Detener y enviar**. Verificá que aparezcan la transcripción y los resultados.

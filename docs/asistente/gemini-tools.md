# Gemini con tools y salida estructurada

Se verificó la combinación con Gemini `gemini-3.5-flash-lite` y el adaptador de Google del Vercel AI SDK. El mismo flujo ejecutó una tool que devolvió un código conocido y validó con Zod el objeto final que contenía ese código.

El adaptador usa `generateText` con `Output.object`. En los primeros pasos mantiene disponibles las herramientas que pueden ejecutarse. Cuando terminan, `prepareStep` desactiva las tools y le permite al modelo responder con el objeto final. El límite de pasos deja lugar para esa respuesta.

Para repetir la verificación con Gemini real, configurá `GEMINI_API_KEY` en el entorno y ejecutá `npm run test:gemini-tools`. Los tests de integración ejecutan el recorrido de compra con el modelo simulado.

En el recorrido mínimo, el modelo busca productos y solicita agregarlos al carrito. El sitio muestra los productos y los importes que devolvió la base de datos. La confirmación de compra se ejecuta mediante el botón del carrito y crea la orden en PostgreSQL.

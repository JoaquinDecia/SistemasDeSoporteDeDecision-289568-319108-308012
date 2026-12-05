# Registro de decisiones de diseño

Decisiones técnicas de MercaNova con la estructura de la sección 12 de la letra: **Problema, Alternativas, Decisión, Justificación y Trade-offs**. Guían al coding agent (ver `AGENTS.md`) y alimentan el documento técnico.

Cada decisión se tomó eligiendo entre tres alternativas, comparadas por mérito técnico. Cuando una decisión cambia, se actualiza su entrada, se deja constancia en su **Historial** y se ajusta la tabla de índice.

## Índice

| # | Área | Decisión | Estado |
|---|------|----------|--------|
| 1 | Arquitectura | Next.js full-stack (TypeScript) | Vigente |
| 2 | Persistencia | PostgreSQL + pgvector | Vigente |
| 3 | Búsqueda | Híbrida: filtros extraídos por el LLM + semántica | Vigente |
| 4 | LLM | Gemini (chat, embeddings y voz) | Vigente |
| 5 | Agente | Vercel AI SDK con tools | Vigente |
| 6 | Estado | Conversación guardada en Postgres por sesión | Vigente |
| 7 | Aclaraciones | Structured output con datos faltantes | Vigente |
| 8 | No invención | Datos solo vía tools; tarjetas pintadas desde la base | Vigente |
| 9 | Comparación | Tool + tabla armada por la UI | Vigente |
| 10 | Voz | Grabar en el navegador y transcribir con Gemini | Vigente |
| 11 | Acciones del asistente | Maneja el carrito; la compra solo por botón | Vigente |
| 12 | Usuario | Sesión anónima por cookie | Vigente |
| 13 | Stock | Disponible = suma de los depósitos | Vigente |
| 14 | Stock | Descuento al confirmar, en una transacción | Vigente |
| 15 | Acceso a datos | Drizzle ORM | Vigente |
| 16 | Datos | Importación única y recuperación automática de embeddings al levantar Docker | Vigente (modificada) |
| 17 | Frontend | Tienda con chat lateral | Vigente |
| 18 | Testing | Unitarios + integración con LLM simulado + E2E + evaluaciones con Gemini real | Vigente (modificada) |
| 19 | Proceso | Milestones por fase + labels | Vigente |
| 20 | Coding agent | Skills: auditoría, testing, code review, commits y diagramas | Vigente (modificada) |
| 21 | Documentación | Diagramas al final, sobre lo implementado, con el MCP oficial de draw.io | Vigente |
| 22 | Proceso | TDD en lógica crítica | Vigente |
| 23 | Arquitectura | Capas con reglas de import verificadas por ESLint | Vigente |
| 24 | Arquitectura | DDD con contextos y eventos de dominio en proceso | Vigente |
| 25 | Diseño | Repository, Adapter y Strategy; SOLID, KISS y DRY | Vigente |
| 26 | Proceso | Rama por issue → `develop`; `develop` → `main` por milestone | Vigente (modificada) |
| 27 | Arquitectura | Carpetas mixtas: módulos por contexto + `shared` | Vigente |
| 28 | Datos | Productos inactivos: importar y ocultar | Vigente |
| 29 | Datos | `reserved_qty` como reservas externas fijas | Vigente |
| 30 | Datos | Cobrar `current_price` y mostrar la oferta | Vigente |
| 31 | Datos | Las tres relaciones del dataset, vía tools | Vigente |
| 32 | Búsqueda | Embedding de un documento compuesto por producto | Vigente |
| 33 | Datos / UI | Datos en inglés, aplicación en español | Vigente |
| 34 | Persistencia | Esquema Drizzle por contexto, re-exportado desde `shared` | Vigente |
| 35 | Persistencia | Especificaciones en tabla atributo/valor | Vigente |
| 36 | Persistencia | Montos en `numeric(10,2)` | Vigente |
| 37 | Búsqueda | Embeddings de 768 dimensiones con índice HNSW | Vigente |
| 38 | Persistencia | Disponibilidad por vista SQL | Vigente |
| 39 | Ventas | Orden con UUID y número correlativo visible | Vigente |
| 40 | Ventas | Ítems de orden con copia de datos + referencia | Vigente |
| 41 | Persistencia | Claves del catálogo: ids del dataset | Vigente |
| 42 | CI | Workflow para PR hacia `main` y job limitado al `develop` del repositorio | Vigente |
| 43 | Checkout | Destinatario ficticio y modalidad de entrega simulada | Vigente |
| 44 | Justificación bilingüe | Interpretación con Gemini y coincidencia con el catálogo | Vigente |

---

## 1. Stack: Next.js full-stack

**Problema.** Elegir la tecnología de frontend y backend para una aplicación completa (no una demo de consola) que integre catálogo, asistente y compra.

**Alternativas.**
- *FastAPI + React*: backend Python con el ecosistema de IA más maduro y frontend React separado. Separación front/back nítida; dos proyectos, dos lenguajes y dos contenedores.
- *Next.js full-stack*: un solo proyecto TypeScript con UI y route handlers. Menos piezas y un solo lenguaje; el tooling de IA en TypeScript es algo menor y la separación front/back depende de la organización interna.
- *FastAPI + Streamlit*: todo en Python con la UI más simple de construir. La interfaz tiende a verse como un notebook, y la letra pide que se sienta como una aplicación.

**Decisión.** Next.js full-stack con TypeScript.

**Justificación.** Un solo lenguaje y un solo build para UI, API y lógica de dominio; tipos compartidos de punta a punta (desde el esquema de base hasta los componentes); soporte de streaming nativo para el chat. La separación de responsabilidades se garantiza con capas y reglas de import (decisiones 23 y 27), no con proyectos separados.

**Trade-offs.** Menos bibliotecas de IA que en Python. Frontend y backend se despliegan juntos: no escalan por separado, algo que el prototipo no necesita.

## 2. Persistencia: PostgreSQL + pgvector

**Problema.** Persistir catálogo, stock, carrito, órdenes y conversaciones, y además buscar por similitud semántica.

**Alternativas.**
- *PostgreSQL + pgvector*: una sola base para datos relacionales y embeddings, con transacciones reales.
- *SQLite + índice vectorial* (Chroma, FAISS o sqlite-vec): sin servidor; concurrencia limitada y dos almacenes que mantener sincronizados.
- *PostgreSQL + Qdrant*: base relacional y base vectorial dedicada. Búsqueda más potente, pero un servicio más y complejidad difícil de justificar para un catálogo chico.

**Decisión.** PostgreSQL con la extensión pgvector.

**Justificación.** Un solo almacén evita la sincronización entre datos y vectores, y permite combinar filtros SQL y similitud en una misma consulta (decisión 3). Las transacciones garantizan que la compra y el descuento de stock sean atómicos (decisión 14, RNF-04).

**Trade-offs.** Un contenedor más en Docker Compose. pgvector es menos especializado que una base vectorial dedicada, suficiente para el tamaño del catálogo.

## 3. Búsqueda: híbrida (filtros + semántica)

**Problema.** Encontrar productos a partir de necesidades en lenguaje natural sin depender solo de filtros rígidos (RF-02), respetando restricciones duras como precio o categoría.

**Alternativas.**
- *Híbrida*: el LLM extrae filtros estructurados (categoría, precio máximo, marca) y se combina con búsqueda por embeddings sobre la descripción y los usos recomendados.
- *Solo semántica (RAG)*: top-k por similitud. Simple, pero no respeta restricciones duras como "menos de USD 200".
- *Solo filtros vía LLM*: el LLM traduce la consulta a filtros SQL. Confiable, pero flojo con necesidades vagas ("algo cómodo para trabajar").

**Decisión.** Búsqueda híbrida.

**Justificación.** Cubre los dos tipos de consulta del ejemplo de la letra: la restricción dura ("no más de USD 200") va por filtro exacto y la necesidad difusa ("cómodos para videollamadas") por similitud.

**Trade-offs.** Depende de que la extracción de filtros sea correcta. Se mitiga validando los filtros con esquemas y testeando la combinación de ambos criterios. Requiere generar y mantener embeddings.

## 4. Proveedor de LLM: Gemini

**Problema.** Elegir el modelo para chat con tools, structured outputs, embeddings y transcripción de voz.

**Alternativas.**
- *OpenAI*: un solo proveedor para chat, embeddings y voz (Whisper).
- *Claude (Anthropic)*: muy bueno en uso de tools y razonamiento multi-paso, pero sin embeddings ni voz a texto: requiere sumar otro proveedor.
- *Gemini*: chat, embeddings y audio en un solo proveedor, con capa gratuita.

**Decisión.** Gemini para chat, embeddings y transcripción.

**Justificación.** Cubre las tres capacidades con una sola API key (una sola variable de entorno para el docente) y su capa gratuita permite desarrollar y correr evaluaciones sin costo.

**Trade-offs.** Menos ejemplos del curso alineados con este proveedor. Se mitiga aislándolo detrás de adaptadores (decisión 25): cambiar de proveedor no afecta dominio ni casos de uso.

## 5. Agente: Vercel AI SDK con tools

**Problema.** Implementar dentro de Next.js el loop en el que el modelo decide qué tools llamar, en uno o varios pasos, y responde en streaming.

**Alternativas.**
- *Vercel AI SDK*: tools tipadas con Zod, loop multi-paso, streaming y structured outputs resueltos, con provider oficial de Gemini.
- *LangGraph.js*: el flujo como grafo explícito de estados (aclarar → buscar → recomendar). Muy expresivo, pero con más código y conceptos.
- *Loop propio con el SDK de Gemini*: control total, pero hay que escribir a mano streaming, reintentos, límite de pasos y errores de tools.

**Decisión.** Vercel AI SDK.

**Justificación.** Resuelve la mecánica genérica del agente (loop, streaming, validación de entradas) y deja el código propio enfocado en lo específico: las tools y las reglas del negocio. Las entradas de las tools se validan con esquemas antes de ejecutarse.

**Trade-offs.** Parte del loop queda dentro de la biblioteca; el equipo tiene que entender su funcionamiento para explicarlo. Dependencia de un SDK de terceros.

## 6. Estado de la conversación: Postgres por sesión

**Problema.** Dónde vive el historial de la conversación con el asistente.

**Alternativas.**
- *Guardado en Postgres por sesión*: la conversación sobrevive a recargas y reinicios, y sirve para depurar y testear.
- *Solo en el navegador*: el cliente manda el historial en cada request. Se pierde al recargar y el servidor confía en lo que manda el cliente.
- *Resumen + últimos N mensajes*: controla el tamaño de contexto con una llamada extra al LLM y riesgo de perder detalles.

**Decisión.** Persistir la conversación en Postgres, asociada a la sesión (decisión 12).

**Justificación.** Coherente con "la información necesaria para un comportamiento coherente entre operaciones deberá persistirse". El servidor es la fuente de verdad del historial, y se puede auditar qué tools se llamaron en cada conversación.

**Trade-offs.** Tablas adicionales. Hay que limitar cuánto historial se envía al modelo en conversaciones largas.

## 7. Aclaraciones: structured output con datos faltantes

**Problema.** Cuándo el asistente debe pedir información antes de recomendar (RF-05).

**Alternativas.**
- *Structured output con datos faltantes*: el modelo devuelve un JSON con la necesidad interpretada (categoría, presupuesto, uso) y qué falta; si falta algo clave, pregunta.
- *Lo decide el modelo por prompt*: simple y natural, pero no determinista y difícil de testear.
- *Regla fija en código*: exige siempre categoría y presupuesto. Controlado, pero rígido aunque el usuario haya sido claro de otra forma.

**Decisión.** Structured output con la necesidad interpretada y los datos faltantes.

**Justificación.** Comportamiento predecible y testeable: se puede verificar que una consulta ambigua produce una aclaración. Aplica Structured Outputs, un concepto del curso.

**Trade-offs.** Un paso más por consulta, con mayor latencia.

## 8. No invención: datos solo vía tools y tarjetas desde la base

**Problema.** Garantizar que el asistente no presente precio, stock ni productos que no estén respaldados por el sistema (RF-07, RF-18).

**Alternativas.**
- *Datos solo vía tools + tarjetas desde la base*: el modelo conoce productos solo por tools que leen la base en el momento y devuelve IDs; la UI pinta precio y stock desde la base, no desde el texto del modelo.
- *Validar la respuesta después*: un paso posterior chequea los datos mencionados contra la base. Más lento, más caro y difícil de hacer bien sobre texto libre.
- *Solo instrucciones en el prompt*: sin garantía real; depende de un comportamiento no controlado.

**Decisión.** Datos solo vía tools y tarjetas de producto renderizadas desde la base.

**Justificación.** Aunque el modelo se equivoque en su texto, los números que ve el usuario en las tarjetas son los reales. La garantía la da la arquitectura, no el prompt.

**Trade-offs.** Hay que diseñar el formato de respuesta (texto + referencias a productos) y los componentes que lo interpretan.

## 9. Comparación: tool + tabla armada por la UI

**Problema.** Comparar alternativas con la información del sistema (RF-06).

**Alternativas.**
- *Tool de comparación + tabla en la UI*: el asistente llama una tool con los IDs; la tool trae specs, precio y stock de la base y la UI arma la tabla; el modelo solo agrega la conclusión.
- *El modelo compara en texto*: casi sin UI, pero los números pasan por el texto del modelo (contradice la decisión 8).
- *Comparador manual en la UI*: determinista, pero desconectado del asistente.

**Decisión.** Tool de comparación y tabla construida por la UI.

**Justificación.** Coherente con la decisión 8: los datos de la tabla salen de la base. Integra la comparación en la conversación.

**Trade-offs.** Requiere un componente de tabla específico.

## 10. Voz: grabar en el navegador y transcribir con Gemini

**Problema.** Convertir audio a texto y procesarlo como una consulta normal (RF-08).

**Alternativas.**
- *Grabar y transcribir con Gemini*: el navegador graba con MediaRecorder y el backend envía el audio a Gemini.
- *Web Speech API del navegador*: gratis e instantáneo, pero confiable solo en Chrome/Edge, depende de un servicio que no se controla y es difícil de testear.
- *Whisper local en Docker*: independiente de internet, pero con una imagen de varios GB, lento sin GPU y peor para la reproducibilidad.

**Decisión.** Grabación en el navegador y transcripción con Gemini en el backend.

**Justificación.** Funciona en cualquier navegador moderno, usa la misma API key y cumple literalmente que "la aplicación convierte el audio a texto". El endpoint de transcripción es testeable.

**Trade-offs.** Latencia de algunos segundos y consumo de cuota.

## 11. Acciones del asistente: carrito sí, compra solo por botón

**Problema.** Qué acciones con efectos puede ejecutar el asistente (RF-12, sección 8 de la letra).

**Alternativas.**
- *Carrito sí, compra solo por botón*: el asistente agrega, quita y cambia cantidades con tools y puede llevar al checkout; la orden solo se registra con el botón Confirmar.
- *Compra por chat con tarjeta de confirmación*: más integrado, con más estados (pendiente, confirmada, vencida) y datos de checkout dentro del chat.
- *Asistente solo consulta*: el más seguro, pero no ayuda en el proceso de compra.

**Decisión.** El asistente gestiona el carrito; la compra se registra solo con el botón de confirmación de la UI.

**Justificación.** Es imposible que el modelo concrete una compra por error: la confirmación explícita es una acción del usuario. Las tools de carrito siguen mostrando un uso real de tools con efectos.

**Trade-offs.** La compra no se cierra completamente dentro del chat.

## 12. Usuario: sesión anónima por cookie

**Problema.** Identificar al usuario para carrito, órdenes y conversación, sin autenticación productiva (fuera de alcance según la letra).

**Alternativas.**
- *Sesión anónima por cookie*: un ID de sesión en cookie al entrar, con todo asociado a él en la base.
- *Login ficticio simple*: nombre o email sin contraseña. Historial por usuario, con una pantalla y una tabla más.
- *Usuario único demo*: lo más simple, pero el carrito se comparte entre navegadores y el modelo de datos queda pobre.

**Decisión.** Sesión anónima identificada por cookie.

**Justificación.** El docente entra y usa la aplicación sin pasos previos; cada navegador tiene su propio carrito, órdenes y conversación.

**Trade-offs.** Si se borran las cookies o se cambia de navegador, no se ven las órdenes anteriores.

## 13. Stock disponible: suma de los depósitos

**Problema.** El dataset trae el stock separado en cinco depósitos; hay que definir qué significa "disponible".

**Alternativas.**
- *Suma de los depósitos*: disponible = suma de `available_qty`; al comprar se descuenta en un orden fijo de depósitos.
- *Elegir depósito o retiro en el checkout*: usa toda la información del dataset (retiro, ciudades), con bastante más lógica, casos límite y pantallas.
- *Un solo depósito*: modelo mínimo que descarta información del dataset.

**Decisión.** El disponible de un producto es la suma de sus depósitos.

**Justificación.** El usuario ve un solo número, se conserva el dato original por depósito y la validación de disponibilidad es simple.

**Trade-offs.** No se modela desde dónde se envía ni el retiro en sucursal.

## 14. Descuento de stock: al confirmar, en una transacción

**Problema.** Cuándo se descuenta el stock (RF-10, RF-15) sin dejar estado inconsistente (RNF-04).

**Alternativas.**
- *Al confirmar, en una transacción*: una transacción revalida stock, crea la orden y descuenta; si no alcanza, no se registra nada.
- *Reservar al agregar al carrito*: los carritos abandonados bloquean stock y hay que liberar reservas.
- *Reservar al iniciar el checkout, con vencimiento*: como un e-commerce real, pero con vencimientos, limpieza y más estados.

**Decisión.** Descontar al confirmar, dentro de una única transacción.

**Justificación.** O se registra la orden con su descuento o no se registra nada: el estado nunca queda inconsistente. Es simple y muy testeable.

**Trade-offs.** Un producto puede agotarse entre que se agrega al carrito y se confirma; se maneja con un mensaje claro al confirmar.

## 15. Acceso a datos: Drizzle ORM

**Problema.** Cómo accede el código a PostgreSQL.

**Alternativas.**
- *Drizzle ORM*: tipado en TypeScript, soporte directo de columnas vector, migraciones en SQL legible y liviano en Docker.
- *Prisma*: el más popular y con esquema muy legible, pero pgvector requiere SQL crudo y el cliente generado agrega pasos al build.
- *SQL directo con el driver*: transparencia total, sin tipos ni migraciones; más código repetido.

**Decisión.** Drizzle ORM.

**Justificación.** Tipos de punta a punta, soporte de pgvector sin SQL crudo para la búsqueda semántica, y migraciones legibles y versionables.

**Trade-offs.** Menos documentación y ejemplos que Prisma.

## 16. Carga del dataset: seed automático al levantar Docker

**Problema.** Cómo se carga el Excel de la cátedra en la base, incluidos los embeddings.

**Alternativas.**
- *Importación única y recuperación automática*: importar el Excel cuando el catálogo está vacío y completar embeddings pendientes en los arranques. Permite recuperarse de fallos del proveedor.
- *Ejecutar todo solo en el primer arranque*: evita consultas de arranque posteriores y requiere un mecanismo adicional si Gemini falla al importar.
- *Completar embeddings con un comando manual*: da control sobre la cuota y agrega un paso operativo.

**Decisión.** Al levantar Docker se aplican migraciones pendientes. El Excel se importa solo si el catálogo está vacío. El seed completa en cada arranque los embeddings de productos activos que todavía no tienen vector.

**Justificación.** `docker compose up` deja disponible el catálogo y se puede buscar con filtros si la clave de Gemini falta o el proveedor falla (RNF-07). Los arranques posteriores pueden completar los vectores pendientes.

**Trade-offs.** El arranque puede demorar mientras haya embeddings pendientes. Al completarlos se evitan nuevas solicitudes para esos productos.

**Historial.** En la issue #62 se ratificó el comportamiento de la #9 y se actualizó el registro, que describía todo el seed como una operación exclusiva del primer arranque.

## 17. Layout: tienda con chat lateral

**Problema.** Cómo se organiza la pantalla entre la tienda y el asistente.

**Alternativas.**
- *Tienda con chat lateral*: catálogo, carrito y órdenes como una tienda, con el asistente en un panel siempre visible.
- *Chat como pantalla principal*: resalta la IA, pero relega el catálogo (RF-01).
- *Páginas separadas*: simple, pero desconecta conversación y compra.

**Decisión.** Tienda con el asistente en un panel lateral.

**Justificación.** Se siente como una aplicación completa y muestra en vivo cómo la conversación afecta el carrito: la integración entre conversación y compra que pide la letra.

**Trade-offs.** Más trabajo de diseño responsive.

## 18. Testing: unitarios, integración, E2E y evaluaciones

**Problema.** Estrategia de testing acorde a la arquitectura que cubra los componentes críticos (RNF-05).

**Alternativas.**
- *Unitarios + integración con LLM simulado*: Vitest sobre lógica de dominio e integración contra Postgres real, con el modelo simulado. Rápido y determinista; no prueba la UI ni la calidad de las respuestas.
- *Lo anterior + E2E con Playwright*: suma recorridos completos en el navegador; tests más lentos y frágiles.
- *Lo anterior + evaluaciones del asistente*: suma consultas reales contra Gemini que verifican la tool llamada, la aclaración y la no invención; no deterministas y con consumo de cuota.

**Decisión.** Las tres capas: unitarios + integración con LLM simulado, E2E con Playwright y evaluaciones con Gemini real.

**Justificación.** Cada nivel cubre un riesgo distinto: reglas de negocio (unitarios), persistencia y tools (integración), flujo de usuario (E2E) y comportamiento real del modelo (evaluaciones).

**Trade-offs.** Las evaluaciones no son deterministas y consumen cuota: se ejecutan aparte de `npm test`, no en cada cambio.

**Historial.** Se eligió primero "unitarios + integración + E2E". Al planificar se sumaron las evaluaciones con Gemini real para cubrir el comportamiento del asistente.

## 19. Issues: milestones por fase + labels

**Problema.** Cómo organizar el trabajo en GitHub.

**Alternativas.**
- *Milestones por fase + labels*: fases en orden de dependencia, cada issue con los requerimientos que cubre y criterios de aceptación.
- *Un issue por requerimiento*: trazabilidad directa, pero issues artificiales cuando varios RF se resuelven juntos.
- *Épicas con sub-issues*: vista ejecutiva con más burocracia de mantener.

**Decisión.** Cinco milestones por fase (base, catálogo y asistente, compra y voz, calidad, entrega) e issues con labels por área.

**Justificación.** Refleja el orden real de dependencias y mantiene la trazabilidad, porque cada issue declara los RF/RNF que cubre.

**Trade-offs.** Un requerimiento puede quedar repartido en varias issues.

## 20. Skills del coding agent

**Problema.** Qué skills reutilizables versionar (sección 10 de la letra: mínimo dos).

**Alternativas.**
- *Testing + code review*: las del ejemplo de la letra.
- *Testing + code review + nueva tool*: suma un procedimiento específico para agregar tools al asistente.
- *Code review + auditoría contra la letra*: útil antes de entregar, sin testing explícito.

**Decisión.** Cinco skills: auditoría contra la letra, testing (TDD), code review, commits académicos y diagramas UML/draw.io.

**Justificación.** Cubren los procedimientos que el equipo repite y responden cómo se revisó y validó el código generado: testing y review en cada PR, auditoría antes de cada milestone, commits con formato uniforme y diagramas consistentes con el código.

**Trade-offs.** Más instrucciones para mantener alineadas con el código.

**Historial.** La elección inicial combinaba las alternativas en cuatro skills (auditoría, testing, code review y commits). Después se sumó la de diagramas (decisión 21).

## 21. Diagramas: al final, sobre lo implementado

**Problema.** Cuándo y cómo se hacen los diagramas UML del documento técnico.

**Alternativas.**
- *Diseño primero, liviano*: antes de cada fase se aprueban los diagramas que la guían (arquitectura, IA, ER, secuencias, deployment).
- *Gate completo 4+1*: todas las vistas, baseline aprobado y cambio formal para modificarlo. La letra no pide 4+1.
- *Diagramas al final*: se programa primero y se dibuja lo implementado.

**Decisión.** Diagramas al final, documentando lo implementado, con el MCP oficial de draw.io (`@drawio/mcp`) y el estilo amarillo del equipo.

**Justificación.** Los diagramas coinciden con el código entregado: la letra pide un "diagrama de arquitectura real de la solución". El diseño se guía mientras tanto con `AGENTS.md`, las reglas de import y este registro. Entre los MCP evaluados (el oficial, `drawio-mcp-server` con extensión de navegador, o escribir el XML sin MCP) se eligió el oficial: lo mantienen los creadores de draw.io y no requiere extensiones.

**Trade-offs.** Los diagramas no sirven como guía previa a la implementación. El MCP oficial abre diagramas en el editor pero no edita en vivo uno ya abierto.

## 22. TDD en lógica crítica

**Problema.** Cómo y dónde aplicar TDD.

**Alternativas.**
- *TDD en lógica crítica*: test primero en carrito, stock, orden transaccional, búsqueda y tools; la UI se cubre después con E2E.
- *TDD estricto en todo*: incluida la UI y los prompts, donde los tests previos son frágiles.
- *Tests después de implementar*: los tests tienden a postergarse y el historial no muestra la práctica.

**Decisión.** TDD en lógica crítica (ver skill `testing-tdd`).

**Justificación.** Protege lo que no puede fallar (consistencia de stock y órdenes, RNF-04) y deja un historial `test` → `feat` verificable, sin forzar TDD donde aporta poco.

**Trade-offs.** Hay que acordar qué cuenta como crítico; está listado en la skill y en `AGENTS.md`.

## 23. Capas con reglas de import

**Problema.** Cómo materializar dominio, aplicación, infraestructura y frontend dentro de un proyecto Next.js.

**Alternativas.**
- *Carpetas + reglas de import*: un solo proyecto con ESLint impidiendo dependencias hacia afuera.
- *Monorepo con paquetes*: separación física real, con build, TypeScript y Docker mucho más complejos.
- *Solo carpetas, sin reglas*: sin control automático; con un coding agent generando código, las capas se mezclan sin que se note.

**Decisión.** Carpetas por capa con reglas de `import/no-restricted-paths` en ESLint: el dominio no importa de ninguna otra capa, la aplicación no importa de infraestructura ni frontend, y un contexto no importa el dominio de otro.

**Justificación.** La dirección de dependencias queda verificada automáticamente en `npm run lint`, con un solo build y un Docker simple.

**Trade-offs.** La separación es por convención verificada, no física: se puede saltear desactivando la regla, algo visible en el code review.

## 24. DDD con contextos y eventos en proceso

**Problema.** Con qué profundidad aplicar DDD.

**Alternativas.**
- *DDD con contextos y eventos en proceso*: tres contextos como módulos (Catálogo, Ventas, Asistente), agregados con sus reglas y eventos de dominio síncronos.
- *DDD táctico liviano, sin eventos*: un solo modelo con agregados, value objects, repositorios y casos de uso. Más simple, sin límites explícitos entre contextos.
- *DDD completo + event-driven con cola*: desacople máximo, pero con consistencia eventual que choca con RF-07 y RF-15, y un servicio más en Docker.

**Decisión.** Contextos Catálogo, Ventas y Asistente, con eventos de dominio síncronos dentro del proceso (por ejemplo, `OrdenConfirmada` descuenta stock dentro de la misma transacción).

**Justificación.** El Asistente queda como contexto separado que solo opera a través de los casos de uso de los otros, por lo que no puede saltearse validaciones. Los eventos síncronos mantienen el stock siempre consistente.

**Trade-offs.** Más piezas que cada integrante debe poder explicar. Los eventos se usan solo donde hay una reacción real entre contextos.

## 25. Patrones y principios

**Problema.** Qué patrones adoptar como guía, además de SOLID, KISS y DRY.

**Alternativas.**
- *Solo los que resuelven algo real*: Repository, Adapter y Strategy.
- *Catálogo más amplio*: suma Factory, State, Facade y Observer, varios sin un problema real que resolver acá.
- *Principios sin patrones formales*: se usarían repositorios y adaptadores igual, pero sin nombrarlos ni justificarlos.

**Decisión.** Repository (persistencia detrás de puertos), Adapter (Gemini para chat, embeddings y voz detrás de contratos propios) y Strategy (criterios de búsqueda), con SOLID, KISS y DRY como principios.

**Justificación.** Cada patrón protege un eje de cambio concreto: la base de datos, el proveedor de LLM y el algoritmo de búsqueda. Respeta KISS y es defendible.

**Trade-offs.** Lista corta. Un patrón solo se declara si sus participantes existen en el código.

## 26. Flujo de ramas

**Problema.** Cómo fluye el trabajo entre ramas con `main` y `develop`.

**Alternativas.**
- *Rama por issue → PR a `develop`; `develop` → `main` por milestone*: `main` siempre tiene una versión estable y revisada.
- *Rama por issue → PR a `develop`; `main` solo al entregar*: menos pasos, sin versiones estables intermedias.
- *Commits directos a `develop`*: sin ramas ni PRs, sin revisión visible del código generado.

**Decisión.** Una rama por issue, trabajadas de a una, con PR a `develop`. Antes de mergear se corre la skill `code-review`, se publica el resultado en el PR y se corrigen los hallazgos; el merge es por rebase y la rama se elimina. Al cerrar cada milestone, un PR de `develop` a `main` con aprobación del otro integrante. Detalle en `CONTRIBUTING.md`.

**Justificación.** Cada cambio del coding agent queda revisado y con evidencia en su PR; `main` acumula una versión estable por milestone a la que se puede volver.

**Trade-offs.** Más PRs para gestionar. La protección de `main` y la rama por defecto requieren permisos de administrador del repositorio.

**Historial.** Se eligió primero "`main` solo al entregar"; se cambió a un PR por milestone para tener versiones estables intermedias. Durante el milestone 1 se agregaron la review con la skill en cada PR, el merge por rebase y el borrado de la rama al mergear.

## 27. Organización de carpetas: mixta con módulo compartido

**Problema.** Cómo organizar en carpetas los tres contextos y las cuatro capas.

**Alternativas.**
- *Mixta con módulo compartido*: `src/modules/<contexto>/{domain,application,infrastructure}`, más `src/shared` para lo transversal y `src/app` y `src/ui` como frontend.
- *Primero por contexto*: `src/<contexto>/{domain,application,infrastructure,ui}`. Contextos autosuficientes; lo común se repite o queda dentro de un contexto.
- *Primero por capa*: `src/<capa>/<contexto>`. Reglas de ESLint más simples, pero cada contexto queda disperso en cuatro carpetas.

**Decisión.** Organización mixta con `src/shared`.

**Justificación.** Cada contexto queda junto y aislado, y lo transversal (cliente de base de datos, adaptador de Gemini, errores) vive una sola vez en `shared` (DRY). Las reglas de ESLint se expresan por patrones sobre esa estructura.

**Trade-offs.** Hay que decidir caso a caso qué es transversal y qué pertenece a un contexto; `shared` no debe convertirse en un cajón de sastre.

## 28. Productos inactivos: importar y ocultar

**Problema.** El dataset tiene 17 productos con `active = false`, todos con stock y con 51 relaciones que apuntan a ellos. Hay que definir si existen en la aplicación y si se pueden vender.

**Alternativas.**
- *Importar y ocultar*: se importan con su flag; no aparecen en catálogo, búsqueda ni tools, y no se pueden comprar.
- *No importarlos*: imposible mostrarlos por error, pero se pierde información de la cátedra y las relaciones hacia ellos quedan colgadas.
- *Mostrar como discontinuados*: visibles sin botón de compra, ofreciendo sus alternativas; mezcla en el catálogo productos que no se venden.

**Decisión.** Importarlos con su estado y excluirlos en los repositorios del catálogo de todo lo que ve o usa el usuario y el asistente.

**Justificación.** Se conserva el dato original y ninguna referencia se rompe; el filtro vive en un solo lugar y se cubre con tests.

**Trade-offs.** Cada consulta nueva del catálogo debe pasar por ese filtro; un olvido mostraría un producto inactivo.

## 29. `reserved_qty`: reservas externas fijas

**Problema.** El dataset trae por depósito `on_hand_qty`, `reserved_qty` y `available_qty = on_hand − reserved` (2477 unidades reservadas). La decisión 14 establece que la aplicación no reserva stock.

**Alternativas.**
- *Reservas externas fijas*: `reserved_qty` representa reservas de otros canales que la aplicación no toca; al comprar se descuenta `on_hand_qty`.
- *Ignorar lo reservado*: disponible = `on_hand`; más simple, pero contradice el dato y cambia qué productos figuran sin stock.
- *Usarlo para reservas propias*: el carrito reserva stock; contradice la decisión 14 y exige liberar carritos abandonados.

**Decisión.** Mantener `reserved_qty` como reservas externas fijas. Disponible = `on_hand − reserved`, sumado por depósito; el estado de stock se calcula, no se guarda.

**Justificación.** Respeta la regla que el propio dataset cumple en todas sus filas sin inventar un mecanismo de reservas que la aplicación no usa.

**Trade-offs.** Esas unidades nunca se liberan dentro del prototipo.

## 30. Precios: cobrar `current_price` y mostrar la oferta

**Problema.** Cada producto tiene `list_price`, `current_price` y `discount_percent` (190 con descuento), en USD con impuestos incluidos.

**Alternativas.**
- *Guardar los tres y cobrar `current_price`*: la UI muestra el precio de lista tachado y el porcentaje cuando hay descuento.
- *Solo `current_price`*: un único precio, sin información de ofertas.
- *Lista + descuento con precio calculado*: una sola fuente de verdad, con riesgo de redondeos distintos al dato original.

**Decisión.** Guardar los tres valores, validar en el seed que cierren y cobrar y filtrar por `current_price`.

**Justificación.** El asistente puede filtrar por el precio real y responder sobre ofertas con datos de la base (RF-18).

**Trade-offs.** Tres columnas que deben mantenerse coherentes; la validación del seed lo garantiza para los datos iniciales.

## 31. Relaciones entre productos vía tools

**Problema.** El dataset trae `alternative_to` (720, misma categoría, dirigidas), `accessory_for` (300) y `often_bought_with` (60), con un `strength`.

**Alternativas.**
- *Las tres vía tools*: sustitutos con `alternative_to`, complementos con `accessory_for` y `often_bought_with`.
- *Solo `alternative_to`*: cubre el caso "sin stock", desaprovecha las relaciones de complemento.
- *Ignorarlas y usar similitud de embeddings*: funciona para cualquier producto, pero descarta conocimiento explícito del negocio y las sugerencias son menos explicables.

**Decisión.** Usar las tres relaciones desde tools del asistente: `alternative_to` para sustitutos (sin stock, inactivo, comparación) y las otras dos para complementos al agregar al carrito. Se ordenan por `strength` y se descartan destinos inactivos o sin stock. Se respetan dirigidas, sin agregar inversas.

**Justificación.** Las recomendaciones salen de datos reales del sistema y cubren casos límite como la falta de stock (RF-17).

**Trade-offs.** Una tool más y reglas de filtrado que testear.

## 32. Texto de los embeddings: documento compuesto

**Problema.** Qué texto de cada producto se vectoriza para la búsqueda semántica (decisión 3).

**Alternativas.**
- *Documento compuesto*: nombre, categoría y subcategoría, descripciones, `recommended_for`, `key_features` y `not_recommended_for`.
- *Solo `description`*: lo más simple, pero pierde contraindicaciones y matices de uso.
- *Compuesto + specs aplanadas*: los números se buscan mal por similitud y diluyen la señal de uso.

**Decisión.** Un embedding por producto activo a partir del documento compuesto (plantilla en `docs/datos/dataset.md`). Precio, stock, marca y specs numéricas quedan fuera porque se filtran con SQL.

**Justificación.** Las consultas en lenguaje natural describen usos y características ("cómodos para videollamadas"), que es justamente lo que contiene el documento; es un texto estable que no cambia con el stock ni el precio.

**Trade-offs.** Si cambia la plantilla o el modelo, hay que regenerar todos los embeddings.

## 33. Idioma: datos en inglés, aplicación en español

**Problema.** Todo el texto del dataset está en inglés y los usuarios escriben en español.

**Alternativas.**
- *Datos en inglés, aplicación en español*: UI y asistente en español; los datos del producto se muestran tal cual.
- *Traducir el catálogo en el seed*: experiencia homogénea, pero con datos generados que pueden alterar una característica (riesgo para RF-18).
- *Todo en inglés*: coherente con los datos, pero la letra y los usuarios esperados están en español.

**Decisión.** Interfaz y respuestas del asistente en español; nombres, descripciones y specs se muestran como vienen en el dataset.

**Justificación.** No se altera ningún dato de la cátedra; Gemini resuelve consultas en español contra embeddings de texto en inglés.

**Trade-offs.** Las tarjetas de producto mezclan idiomas.

## 34. Esquema de Drizzle por contexto

**Problema.** Dónde se definen las tablas, dado que hay tres contextos con límites explícitos (decisión 24).

**Alternativas.**
- *Por contexto, en su infraestructura*: cada contexto define sus tablas en `src/modules/<contexto>/infrastructure/db/schema.ts`; `src/shared/infrastructure/db/schema.ts` las re-exporta.
- *Un solo `schema.ts` en `shared`*: el modelo se lee en un archivo, pero `shared` pasa a ser dueño de datos de negocio.
- *Schemas de Postgres por contexto*: el límite se ve también en la base, con más configuración y consultas más verbosas.

**Decisión.** Tablas por contexto en su capa de infraestructura; las sesiones, que usan Ventas y Asistente, viven en `shared`.

**Justificación.** Cada contexto es dueño de su persistencia, coherente con DDD y con las reglas de import.

**Trade-offs.** Las claves foráneas entre contextos (por ejemplo, ítem de orden → producto) obligan a que la infraestructura de un contexto importe la tabla de otro; las reglas de ESLint lo permiten solo entre capas de infraestructura.

## 35. Especificaciones en tabla atributo/valor

**Problema.** Las specs vienen como atributo/valor (texto o número con unidad) y varían por categoría.

**Alternativas.**
- *Tabla atributo/valor*: fiel al dataset, filtrable por número con SQL e índices.
- *JSONB en productos*: un producto en una fila; filtrar por números es más torpe y se puede perder el tipo.
- *Tabla + JSONB derivado*: lectura rápida a costa de dos copias sincronizadas.

**Decisión.** Tabla `product_specs` con `value_text` o `value_number` (nunca ambos, garantizado por un `CHECK`) y `unit`.

**Justificación.** Permite filtros numéricos y la tabla de comparación se arma directamente desde las filas.

**Trade-offs.** Leer un producto completo requiere un join.

## 36. Montos en `numeric(10,2)`

**Problema.** Tipo de dato para precios, subtotales y totales.

**Alternativas.**
- *`numeric(10,2)`*: decimal exacto como el dataset.
- *Enteros en centavos*: aritmética exacta en JavaScript, con conversiones en cada lectura y escritura.
- *`double precision`*: errores de redondeo inaceptables en montos.

**Decisión.** `numeric(10,2)` en la base.

**Justificación.** Sin errores de redondeo y legible en SQL. El `CHECK` de `order_items` verifica `subtotal = precio × cantidad` en la propia base.

**Trade-offs.** El driver devuelve los montos como texto; el dominio los maneja con un value object de dinero.

## 37. Embeddings de 768 dimensiones

**Problema.** `gemini-embedding-001` permite 768, 1536 o 3072 dimensiones, y el índice HNSW de pgvector sobre `vector` admite hasta 2000.

**Alternativas.**
- *768*: recorte recomendado por el proveedor, indexable y liviano.
- *1536*: algo más de precisión, el doble de espacio.
- *3072 con `halfvec`*: máxima calidad, tipo menos común y más complejidad sin beneficio visible para 343 documentos.

**Decisión.** `vector(768)` con índice HNSW por distancia coseno.

**Justificación.** Calidad muy cercana a la máxima para documentos cortos, con índice estándar.

**Trade-offs.** Algo menos de precisión que la dimensión completa.

## 38. Disponibilidad por vista SQL

**Problema.** Cómo obtiene el código el disponible de un producto (suma de `on_hand − reserved` de sus depósitos).

**Alternativas.**
- *Vista SQL*: una sola definición, siempre consistente, combinable en la búsqueda híbrida.
- *Consulta en cada repositorio*: la fórmula se repite y puede divergir.
- *Columna denormalizada*: lectura inmediata, con riesgo de desincronización.

**Decisión.** Vista `product_availability`, que devuelve 0 para productos sin inventario.

**Justificación.** Única fuente de verdad del disponible (DRY). Junto con el `CHECK` `0 ≤ reserved ≤ on_hand`, la base rechaza cualquier descuento que deje stock negativo.

**Trade-offs.** Drizzle maneja vistas con algo más de ceremonia que tablas.

## 39. Identificador de orden: UUID y número visible

**Problema.** Formato del identificador que recibe el usuario (RF-14).

**Alternativas.**
- *UUID + número correlativo*: id corto para mostrar o dictarle al asistente; la PK no revela el volumen de ventas.
- *Solo UUID*: largo e incómodo de mostrar.
- *Solo correlativo*: simple, pero adivinable.

**Decisión.** PK `uuid` y número visible desde la secuencia `order_number_seq`, mostrado como `ORD-000123`.

**Justificación.** El usuario maneja un id legible y el sistema uno no adivinable. Las consultas de órdenes siempre se filtran por sesión.

**Trade-offs.** Dos identificadores por orden.

## 40. Ítems de orden: copia de datos y referencia

**Problema.** Qué guarda cada ítem al confirmar la compra.

**Alternativas.**
- *Copia + referencia*: `product_id` y copia de nombre, SKU, precio unitario y subtotal.
- *Solo referencia*: si cambia el precio, el historial muestra un total distinto al cobrado.
- *Orden como JSON*: inmutable, pero sin consultas ni integridad referencial.

**Decisión.** `order_items` con referencia al producto y copia de nombre, SKU, precio unitario, cantidad y subtotal.

**Justificación.** El historial (RF-16) muestra exactamente lo que se pagó, aunque después cambien el precio o el estado del producto.

**Trade-offs.** Datos repetidos respecto del catálogo, intencionalmente congelados.

## 41. Claves del catálogo: ids del dataset

**Problema.** Qué usar como clave primaria en productos, marcas, categorías, subcategorías y depósitos.

**Alternativas.**
- *Ids del dataset* (`MN-MON-0001`, `BR001`, `WH-MVD-CEN`): el seed se repite por clave y las relaciones se cargan directo.
- *UUID + id original único*: independiza la base del formato, pero hay que traducir ids al importar y el asistente maneja dos.
- *Serial + id original único*: mismos costos de traducción, con ids que dependen del orden de inserción.

**Decisión.** Claves de texto con los ids originales.

**Justificación.** El seed conserva las claves originales del dataset. Los ids que usa el asistente coinciden con los del Excel y las relaciones se cargan directamente.

**Trade-offs.** Claves de texto algo más pesadas que enteros, irrelevante con este volumen.

## 42. CI de los PR hacia main

**Problema.** Ejecutar automáticamente los controles de calidad en los PR de `develop` hacia `main` y dejar el resultado visible en el PR (RNF-05, #11).

**Alternativas.**

- *Filtrar el destino en el workflow y el origen en el job*: usa el evento de PR de GitHub y conserva la evidencia automática. Los PR con otro origen muestran el job omitido.
- *Despachador externo*: puede filtrar antes de crear una ejecución. Requiere infraestructura, credenciales y publicar el resultado en el PR.
- *Ejecución manual*: permite elegir cuándo verificar el código y requiere iniciar los controles en cada PR de milestone.

**Decisión.** Mantener el evento `pull_request` para el destino `main` y ejecutar el job de calidad solo cuando el origen es `develop` de este mismo repositorio.

**Justificación.** GitHub aplica el filtro de ramas del evento al destino. Una condición en el job permite verificar la rama y el repositorio de origen y conserva el resultado en el PR. [Documentación de GitHub Actions](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#running-your-pull_request-workflow-based-on-the-head-or-base-branch-of-a-pull-request)

**Trade-offs.** GitHub registra una ejecución omitida para PR hacia `main` con otro origen.

**Historial.** En la #62 se acordó mantener el filtro del job y documentar la distinción.

## 43. Checkout con datos de demostración

**Problema.** Definir datos mínimos para completar y revisar la compra ficticia (RF-11 a RF-13, #24).

**Alternativas.**
- *Destinatario de demostración y modalidad de entrega*: el usuario elige entre envío y retiro simulados y revisa los productos y el total.
- *Perfil de demostración con dirección predefinida*: aporta una dirección al resumen y requiere mantener los perfiles de prueba.
- *Formulario de texto libre*: permite practicar la carga de datos y abre la posibilidad de recibir datos personales reales.

**Decisión.** Usar un destinatario fijo de demostración y guardar la modalidad elegida en la orden. El formulario abre un resumen con los datos y el total. El botón Confirmar compra envía la modalidad y la versión revisada del carrito.

**Justificación.** Los valores del formulario son datos de prueba. El resumen permite revisar el importe y la modalidad antes de registrar la orden.

**Trade-offs.** La modalidad es informativa. El cálculo de disponibilidad y el orden de descuento por depósito se rigen por las decisiones 13 y 14.

## 44. Justificación de recomendaciones en español

**Problema.** Los usuarios describen sus necesidades en español y el catálogo expresa los usos recomendados en inglés (RF-04, RF-18).

**Alternativas.**

- *Normalizar la necesidad con Gemini*: reutiliza la interpretación estructurada y comprueba la frase contra los usos de cada producto. Depende de que el modelo elija una formulación compatible.
- *Glosario bilingüe*: ofrece resultados deterministas y auditables. Requiere mantener traducciones y sinónimos del catálogo.
- *Pedir a Gemini que elija entre los usos de cada candidato*: admite más paráfrasis. Agrega una llamada y requiere comprobar la selección contra los datos del candidato.

**Decisión.** Conservar la necesidad original y pedir a Gemini su forma en inglés en la interpretación estructurada. Afirmar un uso recomendado cuando alguna de las dos formas coincide, tras normalizar mayúsculas y puntuación, con un valor de `recommended_for` del producto. Ante la falta de coincidencia, expresar la incertidumbre en español.

**Justificación.** Reutiliza la llamada actual y conserva el catálogo como fuente de evidencia. La traducción describe la necesidad del usuario.

**Trade-offs.** Una traducción correcta puede usar un sinónimo ausente del catálogo. En ese caso, la tarjeta conserva la advertencia de falta de respaldo.

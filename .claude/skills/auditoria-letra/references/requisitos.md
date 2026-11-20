# Requerimientos del obligatorio (resumen)

Resumen de trabajo de la letra "AI Shopping Assistant · Caso MercaNova". Ante dudas, manda la letra original.

## Funcionales

| ID | Requerimiento | Criterio mínimo |
|----|---------------|-----------------|
| RF-01 | Catálogo | consultar y ver los productos del dataset de la cátedra |
| RF-02 | Búsqueda y descubrimiento | encontrar productos desde necesidades en lenguaje natural, no solo con filtros rígidos |
| RF-03 | Asistente inteligente | experiencia conversacional que entiende solicitudes, responde y ayuda en la compra |
| RF-04 | Recomendaciones | recomendar una o más alternativas y explicar por qué son apropiadas |
| RF-05 | Aclaraciones | pedir información adicional cuando la consulta es insuficiente o ambigua |
| RF-06 | Comparación | comparar alternativas con la información del sistema |
| RF-07 | Información actual | usar el estado actual de la aplicación antes de afirmar precio o disponibilidad |
| RF-08 | Entrada por voz | convertir audio a texto y procesarlo como una consulta normal |
| RF-09 | Carrito | agregar, quitar, cambiar cantidades y ver el total |
| RF-10 | Validación de disponibilidad | impedir o manejar compras que excedan el stock |
| RF-11 | Checkout | flujo con los datos mínimos para simular una compra |
| RF-12 | Confirmación de compra | confirmación explícita antes de registrar la compra |
| RF-13 | Compra ficticia | sin pagos ni tarjetas reales |
| RF-14 | Orden | generar identificador y registrar la operación |
| RF-15 | Actualización de estado | la compra confirmada cambia coherentemente el estado (por ejemplo, el stock) |
| RF-16 | Historial | consultar las órdenes realizadas |
| RF-17 | Casos límite | manejar errores, información inexistente, productos sin stock, consultas ambiguas |
| RF-18 | No invención | no presentar como hechos datos no respaldados por el sistema |

## Frontend mínimo

Chat por texto, consulta por voz, ver productos, ver recomendaciones y comparaciones, gestionar carrito, checkout, confirmación de compra y consulta de órdenes.

## Datos

Importar el dataset de la cátedra; persistir disponibilidad, carrito y órdenes; documentar cualquier dato ficticio agregado.

## IA

La IA es funcional, no decorativa. No alcanza con un prompt genérico: debe integrarse con las capacidades reales de la aplicación (Structured Outputs, RAG, tools/function calling, agents, estado, según corresponda).

## No funcionales

| ID | Requerimiento | Criterio mínimo |
|----|---------------|-----------------|
| RNF-01 | Ejecución local | toda la solución corre localmente en un entorno reproducible |
| RNF-02 | Docker | configuración para levantarla con Docker, idealmente `docker compose` |
| RNF-03 | Configuración | credenciales y API keys por variables de entorno; sin secretos versionados |
| RNF-04 | Robustez | errores previsibles sin caídas ni estado inconsistente |
| RNF-05 | Testing | estrategia de testing acorde a la arquitectura, cubriendo componentes críticos |
| RNF-06 | Mantenibilidad | código legible, organizado y coherente con las decisiones documentadas |
| RNF-07 | Reproducibilidad | un docente clona, configura variables y ejecuta siguiendo la documentación |

## Coding agents (sección 10)

- `AGENTS.md` con las reglas generales.
- Al menos dos skills reutilizables versionadas.
- El equipo explica cómo las usó, cómo revisó y cómo validó lo generado.

## Entregables (sección 11)

Documento técnico en PDF (documento principal, con enlaces al resto): portada, resumen ejecutivo, requerimientos implementados, arquitectura general, arquitectura de IA, al menos dos diagramas de secuencia (una interacción con el asistente y un flujo de negocio), decisiones de diseño con alternativas y trade-offs, modelo de datos, frontend con capturas, manejo de errores, testing con evidencia, uso de coding agents, ejecución local y limitaciones. Además, el repositorio y el video de demostración.

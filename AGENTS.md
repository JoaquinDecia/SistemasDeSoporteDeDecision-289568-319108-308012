# AGENTS.md — MercaNova · AI Shopping Assistant

Reglas generales para cualquier coding agent que trabaje en este repositorio. Obligatorio de Sistemas de Soporte de Decisión (ORT): e-commerce de tecnología donde el usuario expresa su necesidad en lenguaje natural, recibe recomendaciones y completa una compra ficticia.

## Stack

- Next.js (App Router) + TypeScript, full-stack: frontend y route handlers en el mismo proyecto.
- PostgreSQL + pgvector, con Drizzle ORM.
- Gemini como LLM (chat, tools y embeddings).
- Vitest para tests unitarios e integración; Playwright para E2E.
- Docker Compose para ejecución local (`docker compose up`).

## Contextos y capas

Tres contextos de negocio: **Catálogo** (productos, búsqueda), **Ventas** (carrito, checkout, órdenes, stock) y **Asistente** (conversación, tools, LLM).

```text
src/
  app/                         frontend Next.js y route handlers (capa de entrada)
  ui/                          componentes React reutilizables
  modules/
    catalogo|ventas|asistente/
      domain/                  entidades, value objects, reglas, eventos, puertos de dominio
      application/             casos de uso y puertos que consumen
      infrastructure/          adaptadores: Drizzle, Gemini, etc.
  shared/
    domain/ application/ infrastructure/   lo transversal (errores, db, cliente Gemini)
```

### Reglas de import (las verifica ESLint)

- `domain` no importa de `application`, `infrastructure`, `app` ni `ui`.
- `application` no importa de `infrastructure`, `app` ni `ui`.
- `infrastructure` implementa los puertos de `application`/`domain`.
- `app` compone: instancia adaptadores e invoca casos de uso. No contiene reglas de negocio.
- Un contexto no importa el `domain` interno de otro: se comunica a través de su capa de aplicación o de eventos de dominio.

`npm run lint` debe pasar sin errores antes de abrir un PR.

## Principios

- **SOLID**: una responsabilidad por clase o módulo; dependencias hacia abstracciones (puertos) en las fronteras con infraestructura.
- **KISS**: la solución más simple que cumpla la letra. Una abstracción se justifica por una frontera real, una variación exigida o la necesidad de testear.
- **DRY**: una regla de negocio vive en un solo lugar (en el dominio), no repetida en UI, API y tools.
- **DDD**: agregados con invariantes (por ejemplo, el stock no puede quedar negativo), value objects para conceptos como precio o cantidad, eventos de dominio para efectos entre contextos (orden confirmada → descontar stock).

## Patrones adoptados

| Patrón | Dónde | Por qué |
|--------|-------|---------|
| Repository | puerto en `application`/`domain`, implementación Drizzle en `infrastructure` | aislar persistencia y poder testear casos de uso sin base |
| Adapter | Gemini, embeddings, voz | el contrato propio no depende de la API del proveedor |
| Strategy | criterios de búsqueda o ranking que varían | cambiar el algoritmo sin tocar a quien lo usa |

No declarar un patrón si sus participantes no existen en el código.

## Asistente de IA

- El modelo nunca inventa datos de producto, precio, stock ni órdenes: los obtiene de tools que leen el estado actual (RF-07, RF-18).
- Las acciones que cambian estado (agregar al carrito, comprar) pasan por tools validadas; la compra exige confirmación explícita del usuario (RF-12).
- Las entradas de tools se validan con esquemas antes de ejecutarse.

## Testing

- TDD en lógica crítica: stock y disponibilidad, totales del carrito, creación transaccional de órdenes, validación de entradas de tools y búsqueda.
- Tests junto al código (`*.test.ts`). Los puertos se sustituyen por fakes solo en la frontera; entidades y value objects no se mockean.
- `npm test` debe pasar antes de abrir un PR.

## Decisiones de diseño

Ante una decisión de diseño el agente **no decide solo**: presenta 3 alternativas con pros y contras, indica cuál recomienda y espera la elección del equipo. Las alternativas se comparan por mérito técnico (coherencia, consistencia de datos, simplicidad, defendibilidad), no por plazo ni esfuerzo. La decisión tomada se registra en `docs/decisiones-de-diseno.md` (Problema, Alternativas, Decisión, Justificación y Trade-offs). Antes de implementar algo que toque una decisión registrada, leer su entrada; si la implementación obliga a cambiarla, proponer el cambio al equipo y, una vez aceptado, actualizar la entrada y su historial.

## Flujo de ramas y commits

Detalle en `CONTRIBUTING.md`.

- Issues de a una: una rama por issue desde `develop` actualizado (`<tipo>/<n>-<descripcion>`) y PR hacia `develop` con `Closes #<n>`. La rama de la siguiente issue se crea recién después de mergear la anterior.
- Antes de mergear a `develop`: correr la skill `code-review`, dejar el resultado como comentario en el PR y corregir los hallazgos.
- Merge por rebase (`gh pr merge <n> --rebase --delete-branch`): sin merge commit y la rama se elimina al mergear.
- `develop` → `main` por PR al cerrar cada milestone (cinco en total), con aprobación de otro integrante. Nunca commitear directo a `main`.
- Commits de una sola línea: `<tipo>(<alcance>): <descripción breve en español>`, tipos `test`, `feat`, `fix`, `refactor`, `chore`, `style`. Sin cuerpo, coautores ni trailers. PRs sin firmas automáticas.

## Secretos

- Toda credencial va en variables de entorno. Solo se versiona `.env.example`, con todas las variables documentadas y sin valores reales.
- Nunca escribir una API key en código, tests, fixtures, logs ni mensajes de commit.

## Lo que el agente no redacta

La bitácora del proyecto y el informe de uso de IA los escribe el equipo.

## Skills del proyecto

En `.claude/skills/`:

| Skill | Cuándo usarla |
|-------|---------------|
| `auditoria-letra` | verificar el repositorio contra los requerimientos de la letra |
| `testing-tdd` | implementar lógica crítica con TDD |
| `code-review` | revisar un diff o PR antes de mergear |
| `commits-academicos` | redactar o validar un commit |
| `diagramas-uml` | crear o revisar diagramas draw.io de lo implementado |

## Comandos

```bash
npm run dev         # desarrollo
npm test            # Vitest
npm run lint        # ESLint con reglas de capas
npm run typecheck   # TypeScript
npm run build       # build de producción
docker compose up   # app + PostgreSQL con pgvector
```

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

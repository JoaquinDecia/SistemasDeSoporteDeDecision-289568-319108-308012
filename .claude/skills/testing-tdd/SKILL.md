---
name: testing-tdd
description: Implementar lógica crítica de MercaNova con TDD (rojo, verde, refactor) usando Vitest. Usar al implementar reglas de stock, carrito, órdenes, validación de tools del asistente o búsqueda, y al decidir qué y cómo testear.
---

# Testing y TDD

## Qué es lógica crítica (TDD obligatorio)

- Disponibilidad y stock: no vender más de lo disponible; descuento coherente al confirmar (RF-10, RF-15).
- Carrito: agregar, quitar, cambiar cantidades y total (RF-09).
- Orden: creación transaccional, identificador, confirmación explícita previa (RF-12 a RF-14).
- Tools del asistente: validación de entradas, respuestas basadas solo en datos del sistema (RF-07, RF-18).
- Búsqueda: combinación de filtros y similitud semántica, casos sin resultados (RF-02, RF-17).

El resto (componentes visuales, wiring) se cubre con tests de integración o E2E cuando aporten.

## Ciclo

1. **Rojo**: escribir un test que exprese un comportamiento de la letra y verlo fallar por el motivo correcto (no por un error de compilación). Commit: `test(<alcance>): <comportamiento>`.
2. **Verde**: la implementación mínima que lo hace pasar. Commit: `feat(...)` o `fix(...)`.
3. **Refactor**: mejorar la estructura con todos los tests en verde. Commit: `refactor(...)`.

Correr `npm test` en cada paso.

## Niveles

| Nivel | Qué cubre | Dependencias |
|-------|-----------|--------------|
| Unitario de dominio | entidades, value objects, invariantes | ninguna |
| Unitario de aplicación | casos de uso | puertos sustituidos por fakes en memoria |
| Integración | repositorios Drizzle, búsqueda pgvector | PostgreSQL real (Docker) |
| E2E | flujos de usuario | Playwright contra la app levantada |
| Evaluación del asistente | comportamiento con Gemini real | `GEMINI_API_KEY`; fuera de `npm test` |

## Reglas

- Archivo de test junto al código: `carrito.ts` → `carrito.test.ts`.
- Nombre del test en español, describiendo comportamiento: `it("rechaza una cantidad mayor al stock disponible")`.
- Arrange / Act / Assert separados; un comportamiento por test.
- No mockear entidades ni value objects. Sustituir solo puertos (repositorios, LLM, reloj, generador de ids).
- Preferir fakes escritos a mano (`InMemoryProductoRepository`) sobre mocks con expectativas de llamadas.
- Los tests unitarios no usan red ni base de datos ni `GEMINI_API_KEY`.
- Cubrir casos límite: cantidad 0 o negativa, producto inexistente, stock agotado, consulta ambigua.
- Un bug se corrige primero con un test que lo reproduzca.

## Checklist antes del PR

- [ ] Cada regla crítica nueva tiene al menos un test que falló antes de implementarla.
- [ ] `npm test`, `npm run lint` y `npm run typecheck` pasan.
- [ ] No quedan `it.only`, `describe.only` ni tests saltados sin motivo.

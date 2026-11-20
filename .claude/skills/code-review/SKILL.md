---
name: code-review
description: Revisar un diff o PR de MercaNova antes de mergear a develop. Verifica capas e imports, principios SOLID/KISS/DRY, DDD, reglas del asistente, manejo de errores, secretos, tests y formato de commits. Usar cuando se pide revisar código, un PR o una rama.
---

# Code review

## Alcance

Por defecto, el diff de la rama contra `develop`:

```bash
git fetch origin develop
git diff origin/develop...HEAD
```

Leer también la issue asociada (`Closes #n`) para contrastar con sus criterios de aceptación.

## Verificaciones automáticas

Correr y reportar el resultado:

```bash
npm run lint
npm run typecheck
npm test
```

## Checklist

### Arquitectura
- [ ] El código está en el contexto y la capa correctos según `AGENTS.md`.
- [ ] El dominio no depende de framework, base de datos ni Gemini.
- [ ] Los casos de uso dependen de puertos, no de adaptadores concretos.
- [ ] Ningún contexto importa el dominio interno de otro.
- [ ] Los route handlers y componentes no contienen reglas de negocio.

### Diseño
- [ ] Cada abstracción nueva tiene una razón concreta (frontera, variación, testabilidad).
- [ ] Sin duplicación de reglas de negocio entre UI, API y tools.
- [ ] Invariantes protegidas dentro del agregado, no validadas desde afuera.
- [ ] Patrones nombrados solo si sus participantes existen.
- [ ] Nombres en el lenguaje del dominio, consistentes con el resto del código.

### Asistente
- [ ] Precio, stock y datos de producto provienen de tools que leen el estado actual (RF-07, RF-18).
- [ ] Las entradas de tools se validan antes de ejecutar.
- [ ] Las acciones que cambian estado están controladas; la compra exige confirmación explícita.

### Robustez y seguridad
- [ ] Errores previsibles manejados sin dejar estado inconsistente (RNF-04).
- [ ] Operaciones de varias escrituras dentro de una transacción.
- [ ] Sin secretos en código, tests, logs ni commits; variables nuevas agregadas a `.env.example`.

### Tests
- [ ] La lógica crítica nueva tiene tests (ver skill `testing-tdd`).
- [ ] Los tests prueban comportamiento, no detalles de implementación.

### Proceso
- [ ] Commits con el formato de la skill `commits-academicos`.
- [ ] El PR apunta a `develop`, usa la plantilla y referencia la issue.
- [ ] Se cumplen los criterios de aceptación de la issue.

## Salida

Reportar hallazgos ordenados por severidad:

| Severidad | Significado |
|-----------|-------------|
| Bloqueante | rompe la letra, una regla de capas, deja estado inconsistente o expone un secreto |
| Importante | defecto de diseño o test faltante en lógica crítica |
| Menor | legibilidad, nombres, estilo |

Cada hallazgo indica `archivo:línea`, el problema, el escenario concreto en que falla y una corrección sugerida. Si no hay hallazgos, decirlo explícitamente junto con el resultado de lint, typecheck y tests.

## Después de la review

1. Publicar el resultado como comentario del PR (`gh pr comment <n> --body-file <archivo>`), con una tabla `Severidad | Hallazgo | Estado`.
2. Corregir los hallazgos bloqueantes e importantes en la misma rama, con commits de una línea, y marcarlos como corregidos.
3. En PRs de issue hacia `develop`, mergear con `gh pr merge <n> --rebase --delete-branch`: la rama se elimina al mergear.
4. Los PRs de `develop` a `main` no se mergean sin la aprobación de otro integrante.

---
name: commits-academicos
description: Redactar o validar commits del repositorio MercaNova con el formato académico de una sola línea. Usar al commitear, al revisar un mensaje de commit o antes de abrir un PR.
---

# Commits académicos

## Formato

```text
<tipo>(<alcance>): <descripción breve en español>
```

- **tipo**: uno de `test`, `feat`, `fix`, `refactor`, `chore`, `style`.
- **alcance**: contexto o área afectada, en minúscula: `catalogo`, `ventas`, `asistente`, `ui`, `db`, `docker`, `ci`, `repo`, etc.
- **descripción**: en español, imperativo o infinitivo, minúscula inicial, sin punto final, idealmente hasta 72 caracteres en total.

## Prohibido

- Cuerpo o líneas adicionales.
- `Co-Authored-By`, `Signed-off-by` u otros trailers.
- Firmas o menciones de herramientas de IA.
- Commits directos a `main`.

## Qué tipo usar

| Tipo | Cuándo |
|------|--------|
| `test` | se agrega o cambia un test, incluido el test rojo de un ciclo TDD |
| `feat` | comportamiento nuevo visible para el usuario o para otro módulo |
| `fix` | corrige un comportamiento incorrecto |
| `refactor` | cambia la estructura sin cambiar el comportamiento |
| `chore` | configuración, dependencias, Docker, CI, plantillas, documentación del repo |
| `style` | formato o estilo de código sin cambio de lógica |

## Procedimiento

1. Revisar `git diff --staged`: el commit contiene un solo cambio coherente y ningún archivo ignorado, `.env` ni secreto.
2. Si mezcla cambios de distinto tipo, separarlo en varios commits.
3. Escribir el mensaje y validarlo con la expresión:

```text
^(test|feat|fix|refactor|chore|style)\([a-z0-9-]+\): \S.*$
```

4. Commitear con `git commit -m "<mensaje>"`, sin `-m` adicionales.

## Ejemplos

```text
test(ventas): carrito rechaza cantidad mayor al stock
feat(ventas): validar stock al agregar al carrito
refactor(catalogo): extraer criterio de ranking a estrategia
chore(docker): agregar healthcheck de postgres
```

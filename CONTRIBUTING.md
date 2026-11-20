# Flujo de trabajo

## Ramas

| Rama | Uso |
|------|-----|
| `main` | Versión estable. Solo recibe PRs desde `develop` al cerrar cada milestone. Sin commits directos. |
| `develop` | Rama por defecto e integración. Recibe un PR por cada issue. |
| `<tipo>/<n>-<descripcion>` | Una rama por issue, creada desde `develop`. Ejemplo: `feat/13-catalogo`. |

## Ciclo de una issue

1. Crear la rama desde `develop` actualizada: `git switch develop && git pull && git switch -c feat/13-catalogo`.
2. Implementar con commits de una sola línea (ver abajo).
3. Abrir un PR hacia `develop` con la plantilla del repositorio e incluir `Closes #<n>`.
4. Correr la skill `code-review` sobre el PR, dejar el resultado como comentario y corregir los hallazgos en la misma rama.
5. Mergear con **rebase** (sin merge commit, para conservar los commits de una línea): `gh pr merge <n> --rebase --delete-branch`. La rama se elimina al mergear.
6. Recién entonces crear la rama de la issue siguiente desde `develop` actualizado. Las issues se trabajan de a una.

## Cierre de milestone

Al completar todas las issues de un milestone se abre un PR de `develop` a `main`: uno por milestone, cinco en total (M1 a M5). Ese PR requiere la aprobación de otro integrante. Las GitHub Actions corren en ese PR y quedan como evidencia.

## Commits

Una sola línea: `<tipo>(<alcance>): <descripción breve en español>`.

- Tipos: `test`, `feat`, `fix`, `refactor`, `chore`, `style`.
- Sin cuerpo, sin coautores y sin trailers.

Ejemplo: `feat(catalogo): listar productos con stock`.

## Configuración del repositorio (admin)

- Rama por defecto: `develop`.
- Protección de `main`: requerir PR antes de mergear y bloquear pushes directos.
- Borrado automático de ramas al mergear: Settings → General → "Automatically delete head branches".

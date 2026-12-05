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

Al completar todas las issues de un milestone se abre un PR de `develop` a `main`: uno por milestone, cinco en total (M1 a M5). Antes de fusionar, otro integrante debe registrar una revisión aprobada en GitHub. El workflow se activa para los PR hacia `main`. El job de calidad ejecuta los controles únicamente cuando el origen es `develop` de este repositorio y deja el resultado visible en el PR. Los demás PR hacia `main` muestran el job omitido.

## Commits

Una sola línea: `<tipo>(<alcance>): <descripción breve en español>`.

- Tipos: `test`, `feat`, `fix`, `refactor`, `chore`, `style`.
- Sin cuerpo, sin coautores y sin trailers.

Ejemplo: `feat(catalogo): listar productos con stock`.

## Configuración del repositorio (admin)

- Rama por defecto: `develop`.
- Protección de `main`: requerir PR antes de mergear y bloquear pushes directos. GitHub respondió HTTP 403 al consultar la protección del repositorio privado con el plan actual. Sigue vigente el flujo por PR y la aprobación de otro integrante. [Disponibilidad de ramas protegidas](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)
- Borrado automático de ramas al mergear: Settings → General → "Automatically delete head branches".

---
name: auditoria-letra
description: Auditar el repositorio MercaNova contra la letra del obligatorio (RF-01 a RF-18, RNF-01 a RNF-07, uso de coding agents y entregables). Usar antes de cerrar un milestone, antes del PR de develop a main o antes de la entrega.
---

# Auditoría contra la letra

## Fuente

La lista de requerimientos resumida está en `references/requisitos.md`. Ante una duda de interpretación, manda la letra original del obligatorio.

## Procedimiento

1. Leer `references/requisitos.md`, `AGENTS.md` y el README.
2. Para cada requerimiento, buscar evidencia concreta en el repositorio:
   - código que lo implementa (`archivo:línea`);
   - test que lo verifica;
   - pantalla o flujo del frontend donde se ve, si aplica;
   - documentación, si el requerimiento es de entrega.
3. Correr las verificaciones que no requieren credenciales: `npm run lint`, `npm run typecheck`, `npm test` y, si Docker está disponible, `docker compose up -d --build` y comprobar que la app responde.
4. Clasificar cada requerimiento:

| Estado | Criterio |
|--------|----------|
| CUMPLE | implementado y con evidencia verificable (test, ejecución o captura) |
| PARCIAL | implementado sin evidencia, o con alcance incompleto |
| FALTA | sin implementación |
| NO APLICA | solo con justificación explícita |

5. Revisar riesgos transversales:
   - secretos versionados (`git log -p` buscando claves, `.env` trackeado);
   - el asistente afirma precio o stock sin consultar tools (RF-18);
   - compra sin confirmación explícita (RF-12);
   - estado inconsistente ante error (RNF-04);
   - instrucciones de ejecución que no funcionan desde un clon limpio (RNF-07).

## Salida

Una tabla con `ID | Requerimiento | Estado | Evidencia | Acción sugerida`, seguida de:

- los FALTA y PARCIAL ordenados por impacto en la evaluación;
- issues del repositorio que los cubren, o propuesta de issue nueva si ninguna lo hace.

No modificar código durante la auditoría: solo reportar.

---
name: diagramas-uml
description: Crear, corregir y auditar diagramas UML en draw.io de la solución implementada de MercaNova (clases, secuencia, actividad, estados, ER, paquetes, componentes, deployment) con la notación del curso y el estilo amarillo del equipo. Usar cuando se pide un diagrama, se actualiza uno o se revisa su consistencia con el código.
---

# Diagramas UML y draw.io

## Regla principal

Los diagramas **documentan lo implementado**. Cada clase, mensaje, tabla o dependencia que aparece en un diagrama existe en el código de la rama actual. Antes de dibujar, leer el código; si el diagrama y el código divergen, se corrige el diagrama o se reporta la divergencia, nunca se dibuja algo que no existe.

## Dónde van

- Fuentes: `docs/diagramas/<nn>-<nombre>.drawio` (un diagrama por archivo, numerado).
- Exportaciones para el documento técnico: `docs/diagramas/export/<nn>-<nombre>.png`.
- Escribir el XML `.drawio` en el archivo y abrirlo con el MCP de draw.io (`.mcp.json`) para revisarlo: `open_drawio_xml` con `dark: "false"` para que no se inviertan los colores. Para editar una página de un archivo existente, usar `get_page` y `set_page`. Detalle en `docs/diagramas/README.md`.

## Diagramas mínimos para la entrega

| Diagrama | Contenido |
|----------|-----------|
| Arquitectura / componentes | app Next.js, contextos, PostgreSQL + pgvector, Gemini y sus interfaces |
| Paquetes | `src/modules/*` y `src/shared` con sus capas y dependencias reales |
| Secuencia del asistente | consulta → interpretación → tools → respuesta con productos reales |
| Secuencia de compra | carrito → checkout → confirmación explícita → orden → stock |
| Clases de dominio | por contexto, con relaciones y cardinalidades |
| ER | tablas, PK, FK, nulabilidad, unique, columna vector |
| Deployment | contenedores de `docker-compose.yml`, puertos y volúmenes |

Un diagrama completo no es una hoja gigante: si se vuelve ilegible, dividirlo en maestro + detalle.

## Estilo del equipo (amarillo)

Fuente Arial, borde negro `#000000`, relleno amarillo `#FFFFCC` para clases, lifelines y cajas principales; blanco para paquetes, notas y fondos de etiquetas. Usar estos estilos tal cual.

Clase (encabezado 36; usar `startSize=50` cuando lleva estereotipo):

```text
swimlane;fontStyle=0;childLayout=stackLayout;horizontal=1;startSize=36;horizontalStack=0;resizeParent=1;resizeLast=0;collapsible=0;marginBottom=0;html=1;whiteSpace=wrap;fillColor=#FFFFCC;swimlaneFillColor=#FFFFCC;strokeColor=#000000;fontFamily=Arial;fontSize=11;
```

Atributo u operación dentro de la clase:

```text
text;html=1;strokeColor=none;fillColor=none;align=left;verticalAlign=top;spacingLeft=6;spacingTop=0;whiteSpace=nowrap;overflow=hidden;fontFamily=Arial;fontSize=11;
```

Separador entre atributos y operaciones:

```text
line;strokeWidth=1;fillColor=none;align=left;verticalAlign=middle;spacingTop=-1;spacingLeft=3;spacingRight=3;rotatable=0;labelPosition=right;points=[];portConstraint=eastwest;
```

Paquete:

```text
shape=folder;tabWidth=70;tabHeight=22;tabPosition=left;html=1;whiteSpace=wrap;fillColor=#FFFFFF;strokeColor=#000000;fontFamily=Arial;fontSize=12;fontStyle=1;verticalAlign=top;align=left;spacingLeft=8;spacingTop=-1;
```

Participante de secuencia (cabecera de lifeline):

```text
rounded=0;whiteSpace=wrap;html=1;fillColor=#FFFFCC;strokeColor=#000000;fontFamily=Arial;fontSize=12;
```

Línea de vida, mensaje síncrono, retorno y marco de fragmento (`alt`, `opt`, `loop`):

```text
endArrow=none;dashed=1;html=1;strokeColor=#000000;
html=1;rounded=0;fontFamily=Arial;fontSize=11;verticalAlign=bottom;labelBackgroundColor=#FFFFFF;align=center;spacingBottom=1;endArrow=block;endFill=1;endSize=8;
html=1;rounded=0;fontFamily=Arial;fontSize=11;verticalAlign=bottom;labelBackgroundColor=#FFFFFF;align=center;spacingBottom=1;endArrow=open;endFill=0;endSize=8;dashed=1;
shape=umlFrame;whiteSpace=wrap;html=1;width=46;height=22;boundedLbl=1;verticalAlign=middle;align=left;spacingLeft=6;fillColor=none;strokeColor=#000000;fontFamily=Arial;fontSize=12;fontStyle=1;
```

Base de las relaciones entre clases (agregar el extremo según la tabla de relaciones):

```text
edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;fontFamily=Arial;fontSize=10;labelBackgroundColor=#FFFFFF;
```

Cardinalidad en el extremo de una asociación:

```text
edgeLabel;resizable=0;html=1;align=left;verticalAlign=bottom;fontFamily=Arial;fontSize=10;labelBackgroundColor=none;
```

## Notación

### Relaciones

| Relación | Significado | Dibujo | Extremo en draw.io |
|----------|-------------|--------|--------------------|
| Dependencia | usa temporalmente (parámetro, retorno, llamada) | `A - - -> B` | `endArrow=open;endFill=0;dashed=1;` |
| Asociación | mantiene una referencia estable | `A ──── B` | `endArrow=open;endFill=0;` si es navegable, `endArrow=none;` si no |
| Agregación | todo/parte débil; la parte vive sola | `Todo ◇── Parte` | `startArrow=diamondThin;startFill=0;endArrow=none;` |
| Composición | todo/parte fuerte; ciclo de vida compartido | `Todo ◆── Parte` | `startArrow=diamondThin;startFill=1;endArrow=none;` |
| Generalización | es un tipo de | `Hija ──▷ Padre` | `endArrow=block;endFill=0;endSize=12;` |
| Realización | implementa una interfaz | `Clase - -▷ Interfaz` | `endArrow=block;endFill=0;endSize=12;dashed=1;` |

### Cardinalidad

Obligatoria en ambos extremos de toda asociación, agregación y composición: `1`, `0..1`, `0..*`, `1..*`. Antes de dibujar, escribir la relación en lenguaje natural en ambos sentidos ("una orden tiene uno o más ítems; un ítem pertenece a exactamente una orden"). Una colección (`Item[]`) indica multiplicidad potencial, no mínimo uno.

### Visibilidad y tipos en TypeScript

- `-` `private`, `#` `protected`, `+` `public`.
- `~` para lo que no se exporta del módulo (visibilidad de paquete).
- Interfaces y puertos: estereotipo `«interface»`. Clases abstractas: nombre en cursiva o `«abstract»`.
- Tipos de TypeScript en la firma: `+ agregar(productoId: string, cantidad: number): void`.
- No listar getters/setters triviales.

### Secuencia

- El tiempo corre hacia abajo. Participantes de izquierda a derecha: actor, UI, route handler, caso de uso, dominio, puertos/adaptadores, servicios externos (Gemini, PostgreSQL).
- Cada mensaje corresponde a una función que existe en el código.
- Fragmentos `alt`, `opt`, `loop` para decisiones, aclaraciones y bucles de tools.
- En el asistente, mostrar explícitamente qué tools invoca el modelo y de dónde salen precio y stock.

### Estados

Transición `evento [condición] / acción`. Estados inicial y final. No llamar State Pattern a un enum con `switch`.

### ER

Tablas con PK, FK, nulabilidad, unique y tipos de columna (incluida la columna `vector`). Debe coincidir con el esquema Drizzle y las migraciones.

### Patrones

Declarar Repository, Adapter o Strategy solo si sus participantes existen y son reconocibles en el diagrama (puerto + implementación, contrato propio + proveedor adaptado, contexto + estrategias).

## Checklist

- [ ] Todo lo dibujado existe en el código de la rama actual.
- [ ] Estilo amarillo y fuente Arial aplicados.
- [ ] Relaciones con el símbolo correcto.
- [ ] Cardinalidad en ambos extremos.
- [ ] Visibilidades y estereotipos donde corresponde.
- [ ] Texto legible en la exportación PNG.
- [ ] ER consistente con el esquema Drizzle.
- [ ] Secuencias con mensajes reales y los fragmentos necesarios.

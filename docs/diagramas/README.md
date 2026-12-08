# Diagramas

Fuentes `.drawio` de los diagramas del documento técnico. Siguen la skill `diagramas-uml` (notación del curso y estilo amarillo del equipo) y documentan solo lo implementado.

| Archivo | Contenido |
|---------|-----------|
| `00-paquetes-scaffold.drawio` | paquetes y capas del scaffold con las dependencias que permiten las reglas de ESLint; diagrama de prueba del MCP |
| `01-arquitectura-general.drawio` | App Next.js, contextos y servicios externos |
| `02-arquitectura-ia.drawio` | Texto, voz, Gemini, tools y fuentes de datos |
| `03-modelo-er.drawio` | Dos páginas: catálogo y ventas con conversación |
| `04-secuencia-asistente.drawio` | Consulta, aclaración, tools y persistencia del turno |
| `05-secuencia-compra.drawio` | Confirmación, orden, actualización de stock y carrito |
| `06-deployment-docker.drawio` | Servicios, puertos y volumen de Docker Compose |

Las siete imágenes de `export/` son las exportaciones del documento técnico; el modelo de datos se divide en dos imágenes.

## MCP oficial de draw.io

El repositorio incluye el servidor MCP oficial de draw.io ([`@drawio/mcp`](https://github.com/jgraph/drawio-mcp)), configurado en `.mcp.json` con la versión fijada.

### Activarlo en Claude Code

1. Tener Node.js instalado (el servidor corre con `npx`).
2. Abrir Claude Code en la raíz del repositorio y aprobar el servidor `drawio` cuando lo pida (es un MCP de proyecto).
3. Verificar con `/mcp` que `drawio` figura como conectado.

En otros agentes se usa el mismo comando por stdio: `npx -y @drawio/mcp@1.13.0` (Cursor: `.cursor/mcp.json`; VS Code: `.vscode/mcp.json` con la clave `servers`).

### Tools disponibles

| Tool | Uso en el proyecto |
|------|--------------------|
| `open_drawio_xml` | abrir en el editor el XML de un `.drawio` para revisarlo o ajustarlo |
| `open_drawio_mermaid` | bocetar rápido desde Mermaid y luego pasarlo al estilo del equipo |
| `open_drawio_csv` | generar un diagrama desde datos tabulares |
| `get_drawio_reference` | referencia de XML o Mermaid antes de escribir un diagrama |
| `list_pages` / `get_page` / `set_page` | leer o reemplazar una página de un `.drawio` local sin tocar las demás |
| `search_shapes` | buscar íconos (no hace falta para UML) |

### Flujo de trabajo

1. El agente lee el código y escribe o actualiza el `.drawio` en esta carpeta, con los estilos de la skill `diagramas-uml`.
2. Lo abre con `open_drawio_xml` pasando `dark: "false"`, para que el editor no invierta los colores del estilo amarillo.
3. El equipo revisa en el editor. Los cambios hechos en el navegador se guardan con *Archivo → Guardar como* sobre el mismo `.drawio` (el link abre un diagrama nuevo, no el archivo).
4. Las exportaciones PNG para el documento técnico van en `export/`.

El diagrama viaja en el fragmento `#` de la URL del editor: no se sube a ningún servidor. Para obtener solo el link sin abrir el navegador (por ejemplo, en una sesión remota), agregar `"env": { "DRAWIO_BROWSER": "off" }` al servidor en la configuración local.

### Verificación

Con `00-paquetes-scaffold.drawio` se comprobó que el servidor arranca (`drawio-mcp 1.13.0`), expone las tools anteriores, `list_pages` lee el archivo y `open_drawio_xml` lo abre correctamente en `app.diagrams.net`.

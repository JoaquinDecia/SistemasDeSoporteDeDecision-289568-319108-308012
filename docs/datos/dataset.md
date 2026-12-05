# Dataset de la cátedra: análisis y reglas de importación

Fuente: `data/mercanova-dataset.xlsx`, el Excel entregado por la cátedra, versionado sin modificaciones. Es la única fuente inicial del catálogo (sección 6 de la letra, RF-01). Las decisiones de tratamiento están registradas en `docs/decisiones-de-diseno.md` (entradas 13, 14 y 28 a 33).

## Resumen

| Hoja | Filas | Clave | Contenido |
|------|------:|-------|-----------|
| Products | 360 | `product_id` | ficha del producto: textos, categoría, marca, dimensiones, garantía, rating, estado |
| Specifications | 3000 | `product_id` + `attribute_name` | especificaciones técnicas en formato atributo/valor (6 a 13 por producto) |
| Pricing | 360 | `product_id` | precio de lista, precio actual y descuento |
| Inventory | 1800 | `product_id` + `warehouse_id` | stock por producto y depósito (360 × 5) |
| Warehouses | 5 | `warehouse_id` | depósitos en Uruguay |
| Relations | 1080 | `product_id` + `related_product_id` + `relation_type` | relaciones entre productos con su fuerza |
| Categories | 37 | `subcategory_id` | 12 categorías con 3 o 4 subcategorías cada una |
| Brands | 20 | `brand_id` | marcas con país de origen y posicionamiento |

**Integridad verificada.** Todas las claves foráneas resuelven: cada producto de Inventory, Pricing, Specifications y Relations existe en Products; cada marca existe en Brands; cada par categoría/subcategoría de Products existe en Categories; cada depósito existe en Warehouses. No hay filas duplicadas por clave ni autorrelaciones.

Todo el texto está en inglés.

## Hojas

### Products

- 12 categorías con 30 productos cada una: Monitors, Laptops, Headphones, Keyboards, Mice, Webcams, Docking Stations, External Storage, Routers, Speakers, Printers, Tablets.
- Textos: `short_description`, `description` (172 a 278 caracteres), `recommended_for` y `key_features` (listas separadas por `; `), `not_recommended_for` (solo 59 productos), `tags`.
- `name` **no es único**: hay 3 pares con el mismo nombre que son productos distintos, con distinto SKU, specs y precio (por ejemplo, `MN-SSD-0004` y `MN-SSD-0008`, "Kairo Drive Pro 2TB"). Se identifica siempre por `product_id`; el SKU sirve para distinguirlos ante el usuario (la presentación se define en la issue del catálogo).
- `active`: 343 activos y 17 inactivos.
- `image_url`: placeholders de `placehold.co` con el SKU. Se usan tal cual.
- `launch_date` entre 2024 y octubre de 2026; ninguna fecha futura.

### Specifications

- Formato largo: `attribute_group`, `attribute_name`, y el valor en **`value_text` o en `value_number`** (nunca en ambos), con `unit` opcional para los numéricos.
- Los atributos dependen de la categoría (por ejemplo, Monitors: tamaño, resolución, panel, frecuencia; Headphones: formato, inalámbrico, cancelación de ruido, batería).
- **Valor `0` = no aplica**: Battery Life 0 h (modelos con cable: 38 casos), Curvature 0 R (monitores planos: 27), Power Delivery 0 W (sin carga por USB-C: 15).
- **Sin valor (37 filas) = no tiene la característica**: Water Resistance en auriculares y parlantes, Backlight en teclados.

### Pricing

- Moneda única USD, `tax_included = true` en todos: no se calculan impuestos.
- En las 360 filas, `current_price` coincide con el centavo más cercano a `list_price × (1 − discount_percent / 100)`. En un empate exacto de medio centavo, el Excel usa ambos sentidos de redondeo y el seed conserva el valor publicado.
- Descuentos: 0 % (170 productos), 5, 10, 15, 20 y 25 %.

### Inventory

- Se cumple en las 1800 filas que `available_qty = on_hand_qty − reserved_qty` y que `reserved_qty ≤ on_hand_qty`.
- `inventory_status` se deriva exactamente de `available_qty` por depósito: `Out of stock` = 0, `Low stock` = 1 a 2, `In stock` = 3 o más.
- Totales: 12 850 unidades físicas, 2477 reservadas, 10 373 disponibles.
- 22 productos activos tienen disponible total 0 en los cinco depósitos.

### Warehouses

Cinco depósitos en Uruguay, todos con envío y retiro habilitados: MercaNova Centro y MercaNova Este (Montevideo), Canelones (Ciudad de la Costa), Maldonado y Colonia (Colonia del Sacramento).

### Relations

| Tipo | Filas | Por producto | Categoría | Observaciones |
|------|------:|-------------:|-----------|---------------|
| `alternative_to` | 720 | 2 | siempre la misma | dirigida: solo 52 tienen la relación inversa |
| `accessory_for` | 300 | 2 (150 productos) | siempre distinta | por ejemplo, laptop → webcam o teclado |
| `often_bought_with` | 60 | 2 (30 productos) | siempre distinta | impresoras → routers |

`strength` entre 0,55 y 0,95. 51 relaciones apuntan a productos inactivos.

### Categories y Brands

- Categories normaliza categoría y subcategoría con ids y `sort_order`; un mismo nombre de subcategoría puede repetirse en categorías distintas (por ejemplo, "Gaming"), por lo que la subcategoría se identifica por `subcategory_id`.
- Brands: 20 marcas con `country_of_origin` y `positioning` (premium, value, gaming, etc.).

## Reglas de importación

### Catálogo

1. Se importan las 360 filas de Products con su `active`.
2. **Productos inactivos** (decisión 28): se guardan, pero los repositorios del catálogo los excluyen de listados, búsqueda, recomendaciones, relaciones y tools del asistente, y no se pueden agregar al carrito. El filtro vive en un único lugar del repositorio y tiene tests.
3. Las listas separadas por `; ` (`recommended_for`, `not_recommended_for`, `key_features`, `tags`) se guardan como arreglos de texto, sin espacios sobrantes.
4. Las specs se guardan atributo por atributo con su tipo. El valor `0` en Battery Life, Curvature y Power Delivery, y el valor vacío, se interpretan como "no aplica" o "no tiene" y la UI los muestra así, no como un número.
5. El texto del producto se conserva en inglés (decisión 33).

### Precios (decisión 30)

6. Se guardan `list_price`, `current_price` y `discount_percent`. El seed valida la relación al centavo y aborta si la diferencia supera medio centavo.
7. Se cobra y se filtra siempre por `current_price`. Si `discount_percent > 0`, la UI muestra el precio de lista tachado y el porcentaje.
8. Impuestos incluidos; no hay cálculo de impuestos.

### Stock (decisiones 13, 14 y 29)

9. Se importa `on_hand_qty` y `reserved_qty` por depósito. `reserved_qty` representa reservas de otros canales: la aplicación no las crea ni las libera.
10. Disponible por depósito = `on_hand_qty − reserved_qty`; disponible del producto = suma de los cinco depósitos.
11. El estado se calcula, no se importa: sin stock (0), stock bajo y en stock, con los mismos umbrales del dataset aplicados al total del producto.
12. Al confirmar una compra se descuenta `on_hand_qty`, recorriendo los depósitos en el orden de la hoja Warehouses (Centro, Este, Canelones, Maldonado, Colonia) y tomando de cada uno hasta su disponible, dentro de la misma transacción que crea la orden.

### Relaciones (decisión 31)

13. Se importan las 1080 relaciones tal cual, dirigidas (no se agregan inversas).
14. `alternative_to`: sustitutos de un producto, usados cuando no tiene stock o está inactivo, y para comparar.
15. `accessory_for` y `often_bought_with`: complementos sugeridos al agregar un producto al carrito.
16. En todos los casos se ordenan por `strength` descendente y se descartan destinos inactivos o sin stock.

### Embeddings (decisión 32)

17. Un embedding por producto activo, generado a partir de este documento:

```text
<name>
Categoría: <category> / <subcategory>
<short_description>
<description>
Recomendado para: <recommended_for>
Características: <key_features>
No recomendado para: <not_recommended_for>   (solo si existe)
```

18. Precio, stock, marca y specs numéricas no se incluyen: se resuelven con filtros SQL (decisión 3).
19. Si cambia la plantilla o el modelo de embeddings, se regeneran todos.

## Datos ficticios agregados

El catálogo conserva los datos del Excel. El checkout usa «Cliente de demostración» como destinatario fijo. El usuario elige envío o retiro simulados y esa modalidad se guarda en la orden. El formulario prescinde de nombres, direcciones y datos de pago (decisión 43).

import readXlsxFile from "read-excel-file/node";
import { z } from "zod";
import { relationType } from "../db/schema";

const text = z.string().trim().min(1);
const number = z.number();
const integer = z.number().int();
const boolean = z.boolean();
const date = z.date();
const list = z.string().nullable().transform((value) => value?.split(";").map((item) => item.trim()).filter(Boolean) ?? []);

export async function readDataset(path: string) {
  const workbook = await readXlsxFile(path);

  function rows<T>(name: string, schema: z.ZodType<T>): T[] {
    const sheet = workbook.find(({ sheet }) => sheet === name);
    if (!sheet || sheet.data.length < 2) throw new Error(`La hoja ${name} está vacía o no existe.`);
    const [headings, ...data] = sheet.data;
    return data.map((cells, index) => {
      const record = Object.fromEntries(headings.map((heading, column) => [String(heading), cells[column] ?? null]));
      const parsed = schema.safeParse(record);
      if (!parsed.success) {
        const columns = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
        throw new Error(`Hoja ${name}, fila ${index + 2}: datos inválidos (${columns}).`);
      }
      return parsed.data;
    });
  }

  const classification = rows("Categories", z.object({
    category_id: text, category_name: text, subcategory_id: text,
    subcategory_name: text, department: text, sort_order: integer,
  }));
  const categories = new Map(classification.map((row) => [row.category_id, {
    id: row.category_id, name: row.category_name, department: row.department,
  }]));
  const categoryByName = new Map(classification.map((row) => [
    JSON.stringify([row.category_name, row.subcategory_name]), row,
  ]));

  return {
    categories: [...categories.values()],
    subcategories: classification.map((row) => ({
      id: row.subcategory_id, categoryId: row.category_id, name: row.subcategory_name, sortOrder: row.sort_order,
    })),
    brands: rows("Brands", z.object({
      brand_id: text, brand_name: text, country_of_origin: text, positioning: text,
    })).map((row) => ({
      id: row.brand_id, name: row.brand_name, countryOfOrigin: row.country_of_origin, positioning: row.positioning,
    })),
    products: rows("Products", z.object({
      product_id: text, sku: text, name: text, brand_id: text, category: text, subcategory: text,
      short_description: text, description: text, recommended_for: list, not_recommended_for: list,
      key_features: list, tags: list, color: text, weight_kg: number, width_cm: number,
      height_cm: number, depth_cm: number, warranty_months: integer, return_days: integer,
      rating: number, review_count: integer, launch_date: date, active: boolean, image_url: text,
    })).map((row) => {
      const classification = categoryByName.get(JSON.stringify([row.category, row.subcategory]));
      if (!classification) throw new Error(`Categoría desconocida para ${row.product_id}.`);
      return {
        id: row.product_id, sku: row.sku, name: row.name, brandId: row.brand_id,
        categoryId: classification.category_id, subcategoryId: classification.subcategory_id,
        shortDescription: row.short_description, description: row.description,
        recommendedFor: row.recommended_for, notRecommendedFor: row.not_recommended_for,
        keyFeatures: row.key_features, tags: row.tags, color: row.color,
        weightKg: String(row.weight_kg), widthCm: String(row.width_cm), heightCm: String(row.height_cm),
        depthCm: String(row.depth_cm), warrantyMonths: row.warranty_months, returnDays: row.return_days,
        rating: String(row.rating), reviewCount: row.review_count, launchDate: row.launch_date.toISOString().slice(0, 10),
        active: row.active, imageUrl: row.image_url,
      };
    }),
    prices: rows("Pricing", z.object({
      product_id: text, currency: z.literal("USD"), list_price: number.nonnegative(),
      current_price: number.nonnegative(), discount_percent: integer.min(0).max(100),
      tax_included: boolean, price_updated_at: date,
    })).map((row) => {
      const expectedHundredths = Math.round(row.list_price * 100) * (100 - row.discount_percent);
      const actualHundredths = Math.round(row.current_price * 100) * 100;
      // A medio centavo el Excel usa ambos sentidos de redondeo. Se conserva el precio publicado.
      if (Math.abs(expectedHundredths - actualHundredths) > 50) {
        throw new Error(`Precio y descuento inconsistentes para ${row.product_id}.`);
      }
      return {
        productId: row.product_id, currency: row.currency, listPrice: row.list_price.toFixed(2),
        currentPrice: row.current_price.toFixed(2), discountPercent: row.discount_percent,
        taxIncluded: row.tax_included, updatedAt: row.price_updated_at,
      };
    }),
    specs: rows("Specifications", z.object({
      product_id: text, attribute_group: text, attribute_name: text, value_text: z.string().nullable(),
      value_number: number.nullable(), unit: z.string().nullable(),
    })).map((row) => ({
      productId: row.product_id, attributeGroup: row.attribute_group, attributeName: row.attribute_name,
      valueText: row.value_text, valueNumber: row.value_number, unit: row.unit,
    })),
    warehouses: rows("Warehouses", z.object({
      warehouse_id: text, warehouse_name: text, city: text, department: text,
      country: text, pickup_enabled: boolean, shipping_enabled: boolean,
    })).map((row, position) => ({
      id: row.warehouse_id, name: row.warehouse_name, city: row.city, department: row.department,
      country: row.country, pickupEnabled: row.pickup_enabled, shippingEnabled: row.shipping_enabled,
      stockPriority: position + 1,
    })),
    inventory: rows("Inventory", z.object({
      product_id: text, warehouse_id: text, on_hand_qty: integer.nonnegative(),
      reserved_qty: integer.nonnegative(), available_qty: integer.nonnegative(), inventory_updated_at: date,
    })).map((row) => {
      if (row.on_hand_qty - row.reserved_qty !== row.available_qty) {
        throw new Error(`Stock inconsistente para ${row.product_id} en ${row.warehouse_id}.`);
      }
      return {
        productId: row.product_id, warehouseId: row.warehouse_id, onHandQty: row.on_hand_qty,
        reservedQty: row.reserved_qty, updatedAt: row.inventory_updated_at,
      };
    }),
    relations: rows("Relations", z.object({
      product_id: text, related_product_id: text, relation_type: z.enum(relationType.enumValues), strength: number,
    })).map((row) => ({
      productId: row.product_id, relatedProductId: row.related_product_id,
      relationType: row.relation_type, strength: String(row.strength),
    })),
  };
}

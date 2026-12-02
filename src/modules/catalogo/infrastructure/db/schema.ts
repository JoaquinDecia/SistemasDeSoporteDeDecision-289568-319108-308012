import { sql } from "drizzle-orm";
import { EMBEDDING_DIMENSIONS } from "@/shared/application/ai-models";
import {
  boolean,
  check,
  char,
  date,
  doublePrecision,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  vector,
} from "drizzle-orm/pg-core";

// Las claves primarias son los ids del dataset de la cátedra (decisión 41).

export const brands = pgTable("brands", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  countryOfOrigin: text("country_of_origin").notNull(),
  positioning: text("positioning").notNull(),
});

export const categories = pgTable("categories", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  department: text("department").notNull(),
});

export const subcategories = pgTable(
  "subcategories",
  {
    id: text("id").primaryKey(),
    categoryId: text("category_id")
      .notNull()
      .references(() => categories.id),
    name: text("name").notNull(),
    sortOrder: integer("sort_order").notNull(),
  },
  (t) => [index("subcategories_category_idx").on(t.categoryId)],
);

export const products = pgTable(
  "products",
  {
    id: text("id").primaryKey(),
    sku: text("sku").notNull().unique(),
    name: text("name").notNull(),
    brandId: text("brand_id")
      .notNull()
      .references(() => brands.id),
    categoryId: text("category_id")
      .notNull()
      .references(() => categories.id),
    subcategoryId: text("subcategory_id")
      .notNull()
      .references(() => subcategories.id),
    shortDescription: text("short_description").notNull(),
    description: text("description").notNull(),
    recommendedFor: text("recommended_for").array().notNull(),
    notRecommendedFor: text("not_recommended_for").array().notNull(),
    keyFeatures: text("key_features").array().notNull(),
    tags: text("tags").array().notNull(),
    color: text("color").notNull(),
    weightKg: numeric("weight_kg", { precision: 6, scale: 2 }).notNull(),
    widthCm: numeric("width_cm", { precision: 6, scale: 1 }).notNull(),
    heightCm: numeric("height_cm", { precision: 6, scale: 1 }).notNull(),
    depthCm: numeric("depth_cm", { precision: 6, scale: 1 }).notNull(),
    warrantyMonths: smallint("warranty_months").notNull(),
    returnDays: smallint("return_days").notNull(),
    rating: numeric("rating", { precision: 2, scale: 1 }).notNull(),
    reviewCount: integer("review_count").notNull(),
    launchDate: date("launch_date").notNull(),
    active: boolean("active").notNull(),
    imageUrl: text("image_url").notNull(),
    // Nulo hasta que el seed genera el embedding; la búsqueda cae a solo filtros.
    embedding: vector("embedding", { dimensions: EMBEDDING_DIMENSIONS }),
    embeddingUpdatedAt: timestamp("embedding_updated_at", { withTimezone: true }),
  },
  (t) => [
    index("products_category_idx").on(t.categoryId),
    index("products_brand_idx").on(t.brandId),
    index("products_embedding_idx").using("hnsw", t.embedding.op("vector_cosine_ops")),
  ],
);

// Especificaciones atributo/valor como en el dataset (decisión 35).
export const productSpecs = pgTable(
  "product_specs",
  {
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    attributeGroup: text("attribute_group").notNull(),
    attributeName: text("attribute_name").notNull(),
    valueText: text("value_text"),
    valueNumber: doublePrecision("value_number"),
    unit: text("unit"),
  },
  (t) => [
    primaryKey({ columns: [t.productId, t.attributeName] }),
    check("product_specs_single_value", sql`${t.valueText} IS NULL OR ${t.valueNumber} IS NULL`),
    index("product_specs_attribute_idx").on(t.attributeName, t.valueNumber),
  ],
);

// Montos en numeric(10,2) (decisión 36).
export const prices = pgTable(
  "prices",
  {
    productId: text("product_id")
      .primaryKey()
      .references(() => products.id, { onDelete: "cascade" }),
    currency: char("currency", { length: 3 }).notNull(),
    listPrice: numeric("list_price", { precision: 10, scale: 2 }).notNull(),
    currentPrice: numeric("current_price", { precision: 10, scale: 2 }).notNull(),
    discountPercent: smallint("discount_percent").notNull(),
    taxIncluded: boolean("tax_included").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    check("prices_current_not_above_list", sql`${t.currentPrice} <= ${t.listPrice}`),
    check("prices_discount_range", sql`${t.discountPercent} BETWEEN 0 AND 100`),
    index("prices_current_price_idx").on(t.currentPrice),
  ],
);

export const relationType = pgEnum("relation_type", [
  "alternative_to",
  "accessory_for",
  "often_bought_with",
]);

// Relaciones dirigidas, tal como vienen en el dataset (decisión 31).
export const productRelations = pgTable(
  "product_relations",
  {
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    relatedProductId: text("related_product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    relationType: relationType("relation_type").notNull(),
    strength: numeric("strength", { precision: 3, scale: 2 }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.productId, t.relatedProductId, t.relationType] }),
    check("product_relations_not_self", sql`${t.productId} <> ${t.relatedProductId}`),
  ],
);

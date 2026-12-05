import { eq, sql } from "drizzle-orm";
import {
  boolean,
  char,
  check,
  index,
  integer,
  numeric,
  pgSequence,
  pgTable,
  pgView,
  primaryKey,
  smallint,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { products } from "@/modules/catalogo/infrastructure/db/schema";
import { DELIVERY_MODES } from "@/modules/ventas/application/checkout";
import { sessions } from "@/shared/infrastructure/db/sessions.schema";

export const warehouses = pgTable("warehouses", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  city: text("city").notNull(),
  department: text("department").notNull(),
  country: text("country").notNull(),
  pickupEnabled: boolean("pickup_enabled").notNull(),
  shippingEnabled: boolean("shipping_enabled").notNull(),
  // Orden en que se descuenta el stock al confirmar (orden de la hoja Warehouses).
  stockPriority: smallint("stock_priority").notNull().unique(),
});

// Stock por depósito. reserved_qty son reservas externas fijas (decisión 29).
export const inventory = pgTable(
  "inventory",
  {
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    warehouseId: text("warehouse_id")
      .notNull()
      .references(() => warehouses.id),
    onHandQty: integer("on_hand_qty").notNull(),
    reservedQty: integer("reserved_qty").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.productId, t.warehouseId] }),
    check("inventory_quantities_valid", sql`${t.reservedQty} >= 0 AND ${t.reservedQty} <= ${t.onHandQty}`),
  ],
);

// Disponible del producto = suma de (on_hand − reserved) de sus depósitos (decisiones 13 y 38).
export const productAvailability = pgView("product_availability").as((qb) =>
  qb
    .select({
      productId: products.id,
      availableQty: sql<number>`COALESCE(SUM(${inventory.onHandQty} - ${inventory.reservedQty}), 0)::int`.as(
        "available_qty",
      ),
    })
    .from(products)
    .leftJoin(inventory, eq(inventory.productId, products.id))
    .groupBy(products.id),
);

export const carts = pgTable("carts", {
  id: uuid("id").primaryKey().defaultRandom(),
  sessionId: uuid("session_id")
    .notNull()
    .unique()
    .references(() => sessions.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const cartItems = pgTable(
  "cart_items",
  {
    cartId: uuid("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    productId: text("product_id")
      .notNull()
      .references(() => products.id),
    quantity: integer("quantity").notNull(),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.cartId, t.productId] }), check("cart_items_quantity_positive", sql`${t.quantity} > 0`)],
);

// Número visible y correlativo de la orden (decisión 39).
export const orderNumberSeq = pgSequence("order_number_seq", { startWith: 1 });

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    number: integer("number")
      .notNull()
      .unique()
      .default(sql`nextval('order_number_seq')`),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id),
    status: text("status").notNull().default("confirmed"),
    currency: char("currency", { length: 3 }).notNull(),
    total: numeric("total", { precision: 10, scale: 2 }).notNull(),
    deliveryMode: text("delivery_mode", { enum: DELIVERY_MODES }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("orders_session_idx").on(t.sessionId, t.createdAt),
    check("orders_total_non_negative", sql`${t.total} >= 0`),
    check("orders_delivery_mode_valid", sql`${t.deliveryMode} IN ('delivery', 'pickup')`),
  ],
);

// Copia de los datos del producto al confirmar + referencia (decisión 40).
export const orderItems = pgTable(
  "order_items",
  {
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: text("product_id")
      .notNull()
      .references(() => products.id),
    sku: text("sku").notNull(),
    productName: text("product_name").notNull(),
    unitPrice: numeric("unit_price", { precision: 10, scale: 2 }).notNull(),
    quantity: integer("quantity").notNull(),
    subtotal: numeric("subtotal", { precision: 10, scale: 2 }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.orderId, t.productId] }),
    check("order_items_quantity_positive", sql`${t.quantity} > 0`),
    check("order_items_subtotal_consistent", sql`${t.subtotal} = ${t.unitPrice} * ${t.quantity}`),
  ],
);

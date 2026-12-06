import { expect, test, type Page, type TestInfo } from "@playwright/test";
import postgres from "postgres";

const sku = "MON-10000";
const productName = "Flux Vision 24 QHD IPS";

function catalogStock(page: Page) {
  const catalog = page.getByRole("region", { name: "Catálogo" });
  const product = catalog.getByRole("listitem").filter({
    has: page.getByRole("button", { name: productName, exact: true }),
  });
  return product.getByText(/^\d+ disponibles$/);
}

async function searchAndAddProduct(page: Page) {
  await page.goto("/");
  const catalog = page.getByRole("region", { name: "Catálogo" });
  await catalog.getByRole("textbox", { name: "Producto" }).fill(sku);
  await catalog.getByRole("button", { name: "Buscar", exact: true }).click();
  await expect(catalog.getByRole("listitem")).toHaveCount(1);
  const stock = catalogStock(page);
  await expect(stock).toBeVisible();
  const available = Number((await stock.innerText()).split(" ")[0]);
  expect(available, `Disponibilidad inicial de ${sku}`).toBeGreaterThan(1);
  await catalog.getByRole("button", { name: `Agregar ${productName} al carrito`, exact: true }).click();
  await page.getByRole("button", { name: "Carrito (1)", exact: true }).click();
  await expect(page.getByRole("region", { name: "Carrito" }).getByText(`1 × ${productName}`, { exact: true })).toBeVisible();
  return available;
}

async function saveScreenshot(page: Page, testInfo: TestInfo, fileName: string) {
  const path = testInfo.outputPath(fileName);
  await page.getByRole("main").screenshot({ path, animations: "disabled" });
  await testInfo.attach(fileName, { path, contentType: "image/png" });
}

async function reviewPurchase(page: Page) {
  await page.getByRole("button", { name: "Ir al checkout" }).click();
  await page.getByLabel("Modalidad de entrega").selectOption("pickup");
  await page.getByRole("button", { name: "Revisar compra" }).click();
  await expect(page.getByRole("heading", { name: "Revisá tu compra" })).toBeVisible();
  return page.getByRole("button", { name: "Confirmar compra", exact: true });
}

test("busca, agrega al carrito, confirma el checkout y consulta la orden", async ({ page }, testInfo) => {
  const before = await searchAndAddProduct(page);
  const confirm = await reviewPurchase(page);
  await confirm.click();

  const orders = page.getByRole("region", { name: "Órdenes" });
  const notice = orders.getByRole("status").filter({ hasText: /Orden ORD-\d+ confirmada/ });
  await expect(notice).toContainText("Retiro simulado");
  const number = await notice.getByText(/^ORD-\d+$/).innerText();
  await orders.getByRole("button", { name: `Ver orden ${number}` }).click();
  await expect(orders.getByRole("heading", { name: number })).toBeVisible();
  await expect(orders.getByText(`1 × ${productName}`, { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Carrito (0)", exact: true })).toBeVisible();
  await saveScreenshot(page, testInfo, "orden-confirmada.png");

  await page.getByRole("button", { name: "Catálogo", exact: true }).click();
  await expect(catalogStock(page)).toHaveText(`${before - 1} disponibles`);
});

test("muestra el error cuando la cantidad excede el stock y conserva el carrito", async ({ page }, testInfo) => {
  const available = await searchAndAddProduct(page);
  const cart = page.getByRole("region", { name: "Carrito" });
  await cart.getByRole("spinbutton", { name: `Cantidad de ${productName}` }).fill(String(available + 1));
  await cart.getByRole("button", { name: "Actualizar", exact: true }).click();

  await expect(page.getByRole("main").getByRole("alert")).toHaveText("No hay stock suficiente para completar la compra.");
  await expect(cart.getByText(`1 × ${productName}`, { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Carrito (1)", exact: true })).toBeVisible();
  await saveScreenshot(page, testInfo, "stock-insuficiente.png");

  await page.getByRole("button", { name: "Órdenes", exact: true }).click();
  await expect(page.getByText("Todavía no hay órdenes en esta sesión.")).toBeVisible();
  await page.getByRole("button", { name: "Catálogo", exact: true }).click();
  await expect(catalogStock(page)).toHaveText(`${available} disponibles`);
});

test("rechaza la confirmación si el stock baja después de revisar la compra", async ({ page }, testInfo) => {
  await searchAndAddProduct(page);
  const confirm = await reviewPurchase(page);

  const databaseUrl = process.env.E2E_DATABASE_URL;
  if (!databaseUrl) throw new Error("Falta configurar E2E_DATABASE_URL.");
  const sql = postgres(databaseUrl, { max: 1 });
  try {
    const product = sql`(SELECT id FROM products WHERE sku = ${sku})`;
    const readInventory = () => sql<{ warehouse_id: string; on_hand_qty: number; reserved_qty: number }[]>`
      SELECT warehouse_id, on_hand_qty, reserved_qty FROM inventory
      WHERE product_id = ${product} ORDER BY warehouse_id
    `;
    const original = await readInventory();
    expect(original.some(({ on_hand_qty, reserved_qty }) => on_hand_qty > reserved_qty)).toBe(true);
    try {
      await sql`UPDATE inventory SET reserved_qty = on_hand_qty WHERE product_id = ${product}`;

      await confirm.click();

      await expect(page.getByRole("main").getByRole("alert")).toHaveText("No hay stock suficiente para completar la compra.");
      await expect(page.getByRole("button", { name: "Carrito (1)", exact: true })).toBeVisible();
      await saveScreenshot(page, testInfo, "confirmacion-sin-stock.png");

      await page.getByRole("button", { name: "Carrito (1)", exact: true }).click();
      await expect(page.getByRole("region", { name: "Carrito" }).getByText(`1 × ${productName}`, { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Órdenes", exact: true }).click();
      await expect(page.getByText("Todavía no hay órdenes en esta sesión.")).toBeVisible();
      expect(await readInventory()).toEqual(original.map((row) => ({ ...row, reserved_qty: row.on_hand_qty })));
    } finally {
      await sql.begin(async (tx) => {
        for (const row of original) {
          await tx`UPDATE inventory SET reserved_qty = ${row.reserved_qty}
            WHERE product_id = ${product} AND warehouse_id = ${row.warehouse_id}`;
        }
      });
    }
  } finally {
    await sql.end();
  }
});

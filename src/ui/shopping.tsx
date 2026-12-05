"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ProductCard } from "@/modules/asistente/application/conversation";
import type { ChatMessage } from "@/shared/application/ai-models";
import { readChatStream } from "./chat-stream";
import { requestJson as request, requestResponse } from "./request";
import { VoiceRecorder } from "./voice-recorder";
import type { CatalogDetail, CatalogOptions } from "@/modules/catalogo/application/browse-catalog";
import type { CatalogProduct } from "@/modules/catalogo/application/search-products";
import { DELIVERY_MODES, EMPTY_CART, type Cart, type CartChange, type ConfirmedOrder, type DeliveryMode } from "@/modules/ventas/application/checkout";
import type { OrderDetail, OrderSummary } from "@/modules/ventas/application/order-history";

type CatalogResult = { products: CatalogProduct[]; cart: Cart; options: CatalogOptions; history: ChatMessage[] };


function post<T>(body: Record<string, string | number>, fallback?: string) {
  return request<T>("/api/compras", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }, fallback);
}

const price = new Intl.NumberFormat("es-UY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function money(amount: string, currency: string) {
  return `${currency} ${price.format(Number(amount))}`;
}

const views = {
  catalog: "Catálogo",
  cart: "Carrito",
  checkout: "Checkout",
  orders: "Órdenes",
};

const recipient = "Cliente de demostración";
const deliveryLabels: Record<DeliveryMode, string> = {
  delivery: "Envío simulado",
  pickup: "Retiro simulado",
};

const orderDate = new Intl.DateTimeFormat("es-UY", { dateStyle: "medium", timeStyle: "short" });

function OrderHistoryPanel({ confirmed }: { confirmed?: ConfirmedOrder }) {
  const [orders, setOrders] = useState<OrderSummary[]>();
  const [selection, setSelection] = useState<string>();
  const [detail, setDetail] = useState<OrderDetail>();
  const [listError, setListError] = useState("");
  const [detailError, setDetailError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const fallback = "No se pudo cargar el historial de órdenes. Probá de nuevo.";
    void request<{ orders: OrderSummary[] }>("/api/compras/ordenes", { signal: controller.signal }, fallback)
      .then((result) => { setOrders(result.orders); setListError(""); })
      .catch((failure) => { if (!controller.signal.aborted) setListError(failure.message); });
    return () => controller.abort();
  }, [confirmed]);

  useEffect(() => {
    if (!selection) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ id: selection });
    const fallback = "No se pudo cargar el detalle de la orden. Probá de nuevo.";
    void request<{ order: OrderDetail }>(`/api/compras/ordenes?${params}`, { signal: controller.signal }, fallback)
      .then((result) => setDetail(result.order))
      .catch((failure) => { if (!controller.signal.aborted) setDetailError(failure.message); });
    return () => controller.abort();
  }, [selection]);

  return <section className="receipt order-history" aria-labelledby="orders-title">
    <h2 id="orders-title">Órdenes</h2>
    {confirmed && <p className="notice" role="status">
      Orden <strong>{confirmed.number}</strong> confirmada por {money(confirmed.total, confirmed.currency)}. {deliveryLabels[confirmed.deliveryMode]}.
    </p>}
    {selection ? <>
      <button type="button" onClick={() => { setSelection(undefined); setDetail(undefined); setDetailError(""); }}>
        Volver a las órdenes
      </button>
      {detailError ? <p className="error" role="alert">{detailError}</p> : detail ? <>
        <h3>{detail.number}</h3>
        <p><time dateTime={detail.createdAt}>{orderDate.format(new Date(detail.createdAt))}</time>
          {detail.deliveryMode && ` · ${deliveryLabels[detail.deliveryMode]}`}</p>
        <ul className="cart-list">
          {detail.items.map((item) => <li key={item.productId}>
            <span>{item.quantity} × {item.name}</span>
            <span>{money(item.subtotal, detail.currency)}</span>
          </li>)}
        </ul>
        <p className="cart-total"><span>Total</span><strong>{money(detail.total, detail.currency)}</strong></p>
      </> : <p className="muted" role="status">Cargando detalle…</p>}
    </> : listError ? <p className="error" role="alert">{listError}</p> : orders ? (
      orders.length ? <ul className="cart-list">
        {orders.map((order) => <li key={order.id}>
          <div>
            <strong>{order.number}</strong>
            <small><time dateTime={order.createdAt}>{orderDate.format(new Date(order.createdAt))}</time></small>
            <span>{money(order.total, order.currency)}</span>
          </div>
          <button type="button" aria-label={`Ver orden ${order.number}`} onClick={() => setSelection(order.id)}>Ver detalle</button>
        </li>)}
      </ul> : <p className="muted">Todavía no hay órdenes en esta sesión.</p>
    ) : <p className="muted" role="status">Cargando órdenes…</p>}
  </section>;
}

function ComparisonTable({ products }: { products: CatalogDetail[] }) {
  const fields = [...new Set(products.flatMap((product) => product.specs.map(({ name }) => name)))];
  return <div className="chat-table">
    <table>
      <caption>Comparación de productos</caption>
      <thead><tr><th scope="col">Característica</th>{products.map((product) =>
        <th scope="col" key={product.id}>{product.name}</th>)}</tr></thead>
      <tbody>
        <tr><th scope="row">Precio</th>{products.map((product) =>
          <td key={product.id}>{money(product.currentPrice, product.currency)}</td>)}</tr>
        <tr><th scope="row">Stock</th>{products.map((product) =>
          <td key={product.id}>{product.available > 0 ? product.available : "Agotado"}</td>)}</tr>
        {fields.map((name) => <tr key={name}><th scope="row">{name}</th>{products.map((product) => {
          const spec = product.specs.find((entry) => entry.name === name);
          return <td key={product.id}>{spec?.text ?? (spec?.number != null
            ? [spec.number, spec.unit].filter((value) => value != null).join(" ") : "No informado")}</td>;
        })}</tr>)}
      </tbody>
    </table>
  </div>;
}

export function Shopping() {
  const [view, setView] = useState<keyof typeof views>("catalog");
  const [recommendations, setRecommendations] = useState<ProductCard[]>([]);
  const [comparison, setComparison] = useState<CatalogDetail[]>([]);
  const [options, setOptions] = useState<CatalogOptions>({ categories: [], brands: [] });
  const [detail, setDetail] = useState<CatalogDetail>();
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const appliedCatalogUrl = useRef("/api/compras");
  const [cart, setCart] = useState<Cart>(EMPTY_CART);
  const [checkoutReview, setCheckoutReview] = useState<{ token: string; deliveryMode: DeliveryMode }>();
  const review = checkoutReview?.token === cart.token ? checkoutReview : undefined;
  const [order, setOrder] = useState<ConfirmedOrder>();
  const [busy, setBusy] = useState<"search" | "chat" | "cart" | "confirm" | "voice" | null>("search");
  const [message, setMessage] = useState("");
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [cartNotice, setCartNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void request<CatalogResult>("/api/compras", { signal: controller.signal }).then((result) => {
      setHistory(result.history);
      setOptions(result.options);
      setProducts(result.products);
      setCart(result.cart);
    }).catch(() => {
      if (!controller.signal.aborted) setError("No se pudo cargar el catálogo.");
    }).finally(() => {
      if (!controller.signal.aborted) setBusy(null);
    });
    return () => controller.abort();
  }, []);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy("search");
    setError("");
    const values = new FormData(event.currentTarget);
    const params = new URLSearchParams({ text: String(values.get("text") ?? "") });
    const maximum = String(values.get("maxPrice") ?? "");
    if (maximum) params.set("maxPrice", maximum);
    for (const key of ["category", "brand"]) {
      const value = values.get(key);
      if (typeof value === "string" && value) params.set(key, value);
    }
    setDetail(undefined);

    const url = `/api/compras?${params}`;
    try {
      const result = await request<CatalogResult>(url);
      appliedCatalogUrl.current = url;
      setOptions(result.options);
      setProducts(result.products);
      setCart(result.cart);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo buscar.");
    } finally {
      setBusy(null);
    }
  }

  async function showDetail(id: string) {
    setError("");
    setDetail(undefined);
    setBusy("search");
    try {
      setDetail(await request<CatalogDetail>("/api/compras?" + new URLSearchParams({ productId: id })));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo cargar el detalle.");
    } finally {
      setBusy(null);
    }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !message.trim()) return;
    await sendMessage(message.trim());
  }

  async function sendMessage(query: string) {
    setBusy("chat");
    setError("");
    try {
      setRecommendations([]);
      setComparison([]);
      const fallback = "No se pudo iniciar el chat. Probá de nuevo.";
      const response = await requestResponse("/api/compras", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "chat", message: query }),
      }, fallback);
      if (!response.body || !response.headers.get("content-type")?.startsWith("application/x-ndjson")) {
        throw new Error(fallback);
      }
      await readChatStream(response.body, (event) => {
        if (event.type === "status") setStatus(event.message);
        if (event.type === "products") setRecommendations(event.products);
        if (event.type === "comparison") setComparison(event.products);
        if (event.type === "done") {
          setHistory((current) => [...current, { role: "user", content: query }, { role: "assistant", content: event.reply }]);
          setCart(event.cart);
          setMessage("");
        }
      });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo enviar la consulta.");
      setRecommendations([]);
      setComparison([]);
    } finally {
      setStatus("");
      setBusy(null);
    }
  }

  async function changeCart(change: CartChange, productName: string) {
    if (busy) return;
    setBusy("cart");
    setError("");
    setCartNotice("");
    try {
      const result = await post<{ cart: Cart }>(change);
      setCart(result.cart);
      const notice = {
        add: `Agregaste ${productName} al carrito.`,
        setQuantity: `Actualizaste la cantidad de ${productName}.`,
        remove: `Quitaste ${productName} del carrito.`,
      };
      setCartNotice(notice[change.action]);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo actualizar el carrito.");
    } finally {
      setBusy(null);
    }
  }

  function reviewCheckout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cart.token || busy) return;
    const selection = new FormData(event.currentTarget).get("deliveryMode");
    const deliveryMode = DELIVERY_MODES.find((mode) => mode === selection);
    if (!deliveryMode) return;
    setError("");
    setCheckoutReview({ token: cart.token, deliveryMode });
  }

  async function confirm() {
    if (!review || busy) return;
    setBusy("confirm");
    setError("");
    try {
      const result = await post<{ order: ConfirmedOrder }>({
        action: "confirm", cartToken: review.token, deliveryMode: review.deliveryMode,
      }, "No se pudo verificar la compra. Revisá tus órdenes antes de volver a confirmar.");
      setOrder(result.order);
      setView("orders");
      setCart(EMPTY_CART);
      setDetail(undefined);
      setCheckoutReview(undefined);
      setCartNotice("");
      setStatus("");
      const refreshed = await request<CatalogResult>(appliedCatalogUrl.current).catch(() => null);
      if (refreshed) {
        setProducts(refreshed.products);
        setCart(refreshed.cart);
      } else {
        setProducts([]);
        setError("La compra está confirmada. Volvé a buscar para actualizar el catálogo.");
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo confirmar la compra.");
      setCheckoutReview(undefined);
      const current = await request<CatalogResult>("/api/compras").catch(() => undefined);
      if (current) setCart(current.cart);
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="store">
      <header className="store-header">
        <h1>MercaNova</h1>
        <span>Compra de demostración</span>
      </header>
      <nav className="store-navigation" aria-label="Secciones de la tienda">
        {(Object.keys(views) as (keyof typeof views)[]).map((key) => (
          <button key={key} type="button" aria-current={view === key ? "page" : undefined}
            onClick={() => setView(key)}>
            {views[key]}{key === "cart" ? " (" + cart.items.reduce((sum, item) => sum + item.quantity, 0) + ")" : ""}
          </button>
        ))}
      </nav>
      {cartNotice && <p className="cart-notice" role="status">{cartNotice}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="store-layout">
        <section className="catalog" aria-labelledby="catalog-title" hidden={view !== "catalog"}>
          <h2 id="catalog-title">Catálogo</h2>
          <form className="search-form" onSubmit={search}>
            <label>Producto<input name="text" placeholder="Monitor, laptop…" maxLength={160} /></label>
            <label>Máximo en USD<input name="maxPrice" type="number" min="0.01" step="0.01" /></label>
            <label>Categoría<select name="category"><option value="">Todas</option>
              {options.categories.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
            </select></label>
            <label>Marca<select name="brand"><option value="">Todas</option>
              {options.brands.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
            </select></label>
            <button type="submit" disabled={Boolean(busy)}>{busy === "search" ? "Buscando…" : "Buscar"}</button>
          </form>
          {products.length === 0 && !busy ? <p className="muted">No hay productos para mostrar.</p> : null}
          {detail ? <section aria-label={"Detalle de " + detail.name}>
            <h3>{detail.name}</h3>
            <p>{detail.brand} · {detail.category}</p>
            <p>{detail.description}</p>
            <p>{money(detail.currentPrice, detail.currency)} · {detail.available > 0 ? detail.available + " disponibles" : "Agotado"}</p>
            <dl>{detail.specs.map((spec) => <div key={spec.name}>
              <dt>{spec.name}</dt><dd>{spec.text ?? [spec.number, spec.unit].filter((value) => value != null).join(" ")}</dd>
            </div>)}</dl>
            <button type="button" onClick={() => setDetail(undefined)}>Cerrar detalle</button>
          </section> : null}
          <ul className="product-list">
            {products.map((product) => (
              <li key={product.id}>
                <div>
                  <button type="button" disabled={Boolean(busy)} onClick={() => void showDetail(product.id)}>{product.name}</button>
                  <small>{product.available > 0 ? product.available + " disponibles" : "Agotado"}</small>
                </div>
                <div className="product-purchase">
                  <span>{money(product.currentPrice, product.currency)}</span>
                  <button type="button" disabled={Boolean(busy) || product.available <= 0}
                    aria-label={`Agregar ${product.name} al carrito`}
                    onClick={() => void changeCart({ action: "add", productId: product.id, quantity: 1 }, product.name)}>
                    Agregar
                  </button>
                </div>
              </li>
            ))}
          </ul>

        </section>
        {(view === "cart" || view === "checkout") && (
          <section className="receipt" aria-labelledby="cart-title">
            <h2 id="cart-title">{view === "checkout" && review ? "Revisá tu compra" : views[view]}</h2>
            {cart.items.length ? <>
              <ul className="cart-list">
                {cart.items.map((item) => <li key={item.productId}>
                  <div>
                    <span>{item.quantity} × {item.name}</span>
                    <small>{money(item.unitPrice, cart.currency)} c/u</small>
                  </div>
                  {view === "cart" && <form className="cart-controls" onSubmit={(event) => {
                    event.preventDefault();
                    const quantity = Number(new FormData(event.currentTarget).get("quantity"));
                    void changeCart({ action: "setQuantity", productId: item.productId, quantity }, item.name);
                  }}>
                    <label>Cantidad
                      <input key={item.quantity} name="quantity" type="number" min={1} step={1} required
                        aria-label={`Cantidad de ${item.name}`} defaultValue={item.quantity} disabled={Boolean(busy)} />
                    </label>
                    <button type="submit" disabled={Boolean(busy)}>Actualizar</button>
                    <button type="button" disabled={Boolean(busy)} aria-label={`Quitar ${item.name} del carrito`}
                      onClick={() => void changeCart({ action: "remove", productId: item.productId }, item.name)}>
                      Quitar
                    </button>
                  </form>}
                </li>)}
              </ul>
              <p className="cart-total"><span>Total</span><strong>{money(cart.total, cart.currency)}</strong></p>
              {view === "cart" ? (
                <button type="button" onClick={() => { setCheckoutReview(undefined); setView("checkout"); }}>
                  Ir al checkout
                </button>
              ) : review ? (
                <div className="checkout-details">
                  <dl>
                    <div><dt>Destinatario</dt><dd>{recipient}</dd></div>
                    <div><dt>Entrega</dt><dd>{deliveryLabels[review.deliveryMode]}</dd></div>
                  </dl>
                  <div className="checkout-actions">
                    <button type="button" onClick={() => setCheckoutReview(undefined)} disabled={Boolean(busy)}>
                      Editar entrega
                    </button>
                    <button type="button" onClick={confirm} disabled={Boolean(busy)}>
                      {busy === "confirm" ? "Confirmando…" : "Confirmar compra"}
                    </button>
                  </div>
                </div>
              ) : (
                <form className="checkout-details" onSubmit={reviewCheckout}>
                  <label>Destinatario ficticio<input value={recipient} readOnly /></label>
                  <label>Modalidad de entrega
                    <select name="deliveryMode" defaultValue={checkoutReview?.deliveryMode ?? ""} required disabled={Boolean(busy)}>
                      <option value="" disabled>Elegí una modalidad</option>
                      {DELIVERY_MODES.map((mode) => <option key={mode} value={mode}>{deliveryLabels[mode]}</option>)}
                    </select>
                  </label>
                  <button type="submit" disabled={Boolean(busy)}>Revisar compra</button>
                </form>
              )}
            </> : <p className="muted">Tu carrito está vacío.</p>}
          </section>
        )}
        {view === "orders" && <OrderHistoryPanel confirmed={order} />}
        <aside className="purchase-panel">
          <section aria-labelledby="assistant-title">
            <h2 id="assistant-title">Asistente de compras</h2>
            <form className="chat-form" onSubmit={send}>
              <label htmlFor="shopping-message">Consulta</label>
              <textarea
                id="shopping-message"
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="Buscá un monitor de hasta USD 400 y agregá uno al carrito"
                maxLength={1000}
                rows={3}
                disabled={busy === "voice"}
              />
              <button type="submit" disabled={Boolean(busy) || !message.trim()}>
                {busy === "chat" ? "Consultando…" : "Enviar consulta"}
              </button>
            </form>
            <VoiceRecorder disabled={Boolean(busy) && busy !== "voice"}
              onActive={(active) => setBusy(active ? "voice" : null)}
              onTranscript={(text, send) => {
                setMessage(text);
                if (send) void sendMessage(text);
              }}
            />
            {history.length > 0 && <ol aria-label="Conversación" className="chat-history">
              {history.map((entry, index) => <li key={index}>
                <strong>{entry.role === "user" ? "Vos" : "Asistente"}: </strong>{entry.content}
              </li>)}
            </ol>}
            {status ? <p className="notice" role="status">{status}</p> : null}
            {comparison.length >= 2 && <ComparisonTable products={comparison} />}
            {recommendations.length > 0 && <section className="chat-results" aria-label="Productos recomendados">
              <ul className="product-list">
                {recommendations.map((product) => <li key={product.id}>
                  <div>
                    <strong>{product.name}</strong>
                    <small>{product.available > 0 ? product.available + " disponibles" : "Agotado"}</small>
                    {product.reason && <small>{product.reason}</small>}
                  </div>
                  <span>{money(product.currentPrice, product.currency)}</span>
                </li>)}
              </ul>
              {recommendations.length > 1 && <details>
                <summary>Ver tabla de resultados</summary>
                <div className="chat-table">
                  <table>
                    <caption>Precio y disponibilidad</caption>
                    <thead><tr><th scope="col">Producto</th><th scope="col">Precio</th><th scope="col">Stock</th></tr></thead>
                    <tbody>{recommendations.map((product) => <tr key={product.id}>
                      <th scope="row">{product.name}</th>
                      <td>{money(product.currentPrice, product.currency)}</td>
                      <td>{product.available}</td>
                    </tr>)}</tbody>
                  </table>
                </div>
              </details>}
            </section>}
          </section>
        </aside>
      </div>
    </main>
  );
}

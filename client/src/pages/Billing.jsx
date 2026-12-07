import { useCallback, useEffect, useMemo, useState } from "react";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";

const money = (value) => Number(value || 0).toFixed(2);

function CashClosing() {
  const [summary, setSummary] = useState(null);
  const [declaredCash, setDeclaredCash] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function loadSummary() {
    setError("");
    try {
      const { data } = await api.get("/cash-close");
      setSummary(data);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Could not load cash summary.");
    }
  }

  async function closeRegister(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const { data } = await api.post("/cash-close", { declaredCash: Number(declaredCash) });
      setSummary((current) => ({ ...current, closure: data }));
      setMessage(`Register closed. Variance: ${money(data.variance)}.`);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Could not close the register.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="content-card cash-close-card">
      <div className="section-title-row">
        <div><h2>End-of-day cash close</h2><p className="muted-copy">Cash summary for your user and register today.</p></div>
        <button type="button" className="secondary-button" onClick={loadSummary}>Load Z-report</button>
      </div>
      {error && <p className="notice error-notice" role="alert">{error}</p>}
      {message && <p className="notice success-notice">{message}</p>}
      {summary && (
        <>
          <div className="totals">
            <div><span>Cash received</span><strong>{money(summary.cashReceived)}</strong></div>
            <div><span>Cash refunded</span><strong>{money(summary.cashRefunded)}</strong></div>
            <div className="grand-total"><span>Expected drawer</span><strong>{money(summary.expectedCash)}</strong></div>
            <div><span>Invoices</span><strong>{summary.invoiceCount}</strong></div>
          </div>
          {summary.closure ? (
            <p className="muted-copy">Closed at {new Date(summary.closure.closedAt).toLocaleString()} · Counted {money(summary.closure.declaredCash)} · Variance {money(summary.closure.variance)}</p>
          ) : (
            <form className="cash-close-form" onSubmit={closeRegister}>
              <label>Counted cash
                <input required type="number" min="0" step="0.01" value={declaredCash}
                  onChange={(event) => setDeclaredCash(event.target.value)} />
              </label>
              <button className="primary-button" disabled={busy}>{busy ? "Closing…" : "Close register"}</button>
            </form>
          )}
        </>
      )}
    </div>
  );
}

export default function Billing() {
  const { user } = useAuth();
  const canApprove = ["admin", "manager"].includes(user?.role);
  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [settings, setSettings] = useState({ vatRate: 0, paymentMethods: ["Cash", "Card"] });
  const [heldOrders, setHeldOrders] = useState([]);
  const [cart, setCart] = useState([]);
  const [customerId, setCustomerId] = useState("");
  const [search, setSearch] = useState("");
  const [layout, setLayout] = useState("touch");
  const [discountAmount, setDiscountAmount] = useState(0);
  const [payments, setPayments] = useState([{ method: "Cash", amount: "" }]);
  const [allowCredit, setAllowCredit] = useState(false);
  const [taxExempt, setTaxExempt] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [voidedItems, setVoidedItems] = useState([]);
  const [invoice, setInvoice] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [productResponse, customerResponse, settingsResponse, heldResponse, promotionResponse] = await Promise.all([
        api.get("/inventory"),
        api.get("/parties?type=customer"),
        api.get("/settings"),
        api.get("/billing/held"),
        api.get("/promotions")
      ]);
      const now = Date.now();
      const activePromotions = promotionResponse.data.filter((promotion) =>
        promotion.active &&
        new Date(promotion.startsAt).getTime() <= now &&
        (!promotion.endsAt || new Date(promotion.endsAt).getTime() >= now)
      );
      setProducts(productResponse.data.map((product) => {
        const promotion = activePromotions
          .filter((entry) => !entry.category || entry.category === product.category)
          .sort((left, right) => right.discountRate - left.discountRate)[0];
        return {
          ...product,
          effectivePrice: promotion
            ? Number((product.price * (1 - promotion.discountRate / 100)).toFixed(2))
            : product.price,
          promotionName: promotion?.name
        };
      }));
      setCustomers(customerResponse.data);
      setSettings(settingsResponse.data);
      setVoidReason((current) => current || settingsResponse.data.voidReasons?.[0] || "");
      setHeldOrders(heldResponse.data);
      setPayments((current) => current.map((payment, index) => ({
        ...payment,
        method: settingsResponse.data.paymentMethods?.includes(payment.method)
          ? payment.method
          : settingsResponse.data.paymentMethods?.[0] || "Cash",
        amount: index === 0 && current.length === 1 && payment.amount === ""
          ? ""
          : payment.amount
      })));
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Could not load checkout data.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const subTotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity * item.price, 0),
    [cart]
  );
  const selectedCustomer = customers.find((customer) => customer._id === customerId);
  const customerDiscount = subTotal * Number(selectedCustomer?.discountRate || 0) / 100;
  const discount = Math.min(Math.max(Number(discountAmount) || 0, 0) + customerDiscount, subTotal);
  const appliedTaxRate = taxExempt ? 0 : Number(settings.vatRate || 0);
  const tax = (subTotal - discount) * appliedTaxRate / 100;
  const total = subTotal - discount + tax;

  function addProduct(product) {
    setInvoice(null);
    setCart((current) => {
      const existing = current.find((item) => item._id === product._id);
      if (existing) {
        return current.map((item) => item._id === product._id
          ? { ...item, quantity: Math.min(item.quantity + 1, product.quantity) }
          : item);
      }
      if (product.quantity < 1) return current;
      return [...current, {
        _id: product._id,
        productName: product.name,
        quantity: 1,
        price: product.effectivePrice ?? product.price,
        costPrice: product.costPrice || 0,
        stock: product.quantity
      }];
    });
    setSearch("");
  }

  function setQuantity(productId, quantity) {
    const item = cart.find((entry) => entry._id === productId);
    if (!item) return;
    const next = Math.max(1, Math.min(Number(quantity) || 1, item.stock));
    setCart((current) => current.map((entry) => entry._id === productId
      ? { ...entry, quantity: next }
      : entry));
  }

  function voidCartItem(item) {
    if (!voidReason) {
      setError("Select a void reason before removing a cart item.");
      return;
    }
    setVoidedItems((current) => [
      ...current,
      { productName: item.productName, quantity: item.quantity, reason: voidReason }
    ]);
    setCart((current) => current.filter((entry) => entry._id !== item._id));
    setError("");
  }

  function updatePayment(index, key, value) {
    setPayments((current) => current.map((payment, paymentIndex) => (
      paymentIndex === index ? { ...payment, [key]: value } : payment
    )));
  }

  async function saveOrder(heldId) {
    if (!cart.length) {
      setError("Add at least one product before checkout.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const customer = customers.find((entry) => entry._id === customerId);
      const payload = {
        customerId: customer?._id,
        customerName: customer?.name || "Walk-in customer",
        customerPhone: customer?.phone || "",
        items: cart.map((item) => ({
          productId: item._id,
          productName: item.productName,
          quantity: item.quantity,
          unitPrice: item.price,
          costPrice: item.costPrice
        })),
        voidedItems,
        discountAmount: Number(discountAmount) || 0,
        payments: payments
          .filter((payment) => Number(payment.amount) > 0)
          .map((payment) => ({ method: payment.method, amount: Number(payment.amount) }))
          .concat(
            !allowCredit && payments.length === 1 && Number(payments[0].amount) <= 0
              ? [{ method: payments[0].method, amount: Number(total.toFixed(2)) }]
              : []
          ),
        allowCredit,
        taxExempt
      };
      const response = heldId
        ? await api.post(`/billing/held/${heldId}/checkout`, payload)
        : await api.post("/billing", payload);
      setInvoice(response.data);
      setCart([]);
      setCustomerId("");
      setDiscountAmount(0);
      setPayments([{ method: settings.paymentMethods?.[0] || "Cash", amount: "" }]);
      setAllowCredit(false);
      setTaxExempt(false);
      setVoidedItems([]);
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Checkout failed.");
    } finally {
      setBusy(false);
    }
  }

  async function holdOrder() {
    if (!cart.length) return setError("Add at least one product before holding an order.");
    setBusy(true);
    setError("");
    try {
      const customer = customers.find((entry) => entry._id === customerId);
      await api.post("/billing/held", {
        customerId: customer?._id,
        customerName: customer?.name || "Walk-in customer",
        items: cart.map((item) => ({
          productId: item._id,
          productName: item.productName,
          quantity: item.quantity,
          unitPrice: item.price,
          costPrice: item.costPrice
        })),
        voidedItems,
        discountAmount: Number(discountAmount) || 0
      });
      setCart([]);
      setCustomerId("");
      setDiscountAmount(0);
      setVoidedItems([]);
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Could not hold this order.");
    } finally {
      setBusy(false);
    }
  }

  async function recallOrder(order) {
    try {
      await api.delete(`/billing/held/${order._id}`);
      const restored = order.items.map((item) => {
        const product = products.find((entry) => entry._id === item.productId);
        return {
          _id: item.productId,
          productName: item.productName,
          quantity: item.quantity,
          price: product?.effectivePrice ?? item.unitPrice,
          costPrice: product?.costPrice ?? item.costPrice,
          stock: product?.quantity ?? item.quantity
        };
      });
      setCart(restored);
      setCustomerId(order.customerId || "");
      setVoidedItems(order.voidedItems || []);
      setDiscountAmount(order.discountAmount || 0);
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Could not recall this order.");
    }
  }

  const searchResults = search.trim()
    ? products.filter((product) =>
      product.name.toLowerCase().includes(search.toLowerCase()) ||
      product.sku.toLowerCase().includes(search.toLowerCase()) ||
      (product.barcodes || []).some((barcode) => barcode.includes(search.trim()))
    ).slice(0, 8)
    : [];

  function submitSearch(event) {
    event.preventDefault();
    const exact = products.find((product) =>
      product.sku.toLowerCase() === search.trim().toLowerCase() ||
      (product.barcodes || []).includes(search.trim())
    );
    if (exact) addProduct(exact);
  }

  return (
    <section>
      <header className="page-heading">
        <div>
          <h1>Point of Sale</h1>
          <p>Scan or search products, manage the cart, and record tender payments.</p>
        </div>
        <div className="layout-switch">
          <button type="button" className={layout === "standard" ? "primary-button" : "secondary-button"}
            onClick={() => setLayout("standard")}>Standard</button>
          <button type="button" className={layout === "touch" ? "primary-button" : "secondary-button"}
            onClick={() => setLayout("touch")}>Touchscreen</button>
          <span className="role-pill">{settings.terminalName || "Register 1"}</span>
        </div>
      </header>
      {error && <p className="notice error-notice" role="alert">{error}</p>}

      <div className="pos-layout">
        <div className="pos-products">
          <form className="search-bar" onSubmit={submitSearch}>
            <input
              autoFocus
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search product or scan barcode"
              aria-label="Search products or scan barcode"
            />
            <button type="submit" className="secondary-button">Add</button>
          </form>
          {searchResults.length > 0 && (
            <div className="product-results">
              {searchResults.map((product) => (
                <button key={product._id} type="button" onClick={() => addProduct(product)}>
                  <span>{product.name}<small>{product.sku} · Stock {product.quantity}</small></span>
                  <strong>{money(product.effectivePrice ?? product.price)}</strong>
                </button>
              ))}
            </div>
          )}
          {layout === "touch" && <div className="product-grid">
            {products.filter((product) => product.quantity > 0).slice(0, 30).map((product) => (
              <button
                className="product-tile"
                key={product._id}
                type="button"
                onClick={() => addProduct(product)}
              >
                {product.imageUrl && <img src={product.imageUrl} alt="" />}
                <strong>{product.name}</strong>
                <small>{product.category} · {product.quantity} in stock</small>
                <b>{money(product.effectivePrice ?? product.price)}</b>
                {product.promotionName && <small className="promotion-tag">{product.promotionName}</small>}
              </button>
            ))}
            {products.length === 0 && <p className="muted-copy">Create products in Inventory to begin selling.</p>}
          </div>}
        </div>

        <aside className="pos-cart content-card">
          <div className="cart-heading">
            <h2>Current order</h2>
            <span>{cart.length} lines</span>
          </div>
          <label className="field-label">
            Customer
            <select value={customerId} onChange={(event) => setCustomerId(event.target.value)}>
              <option value="">Walk-in customer</option>
              {customers.map((customer) => (
                <option key={customer._id} value={customer._id}>{customer.name}</option>
              ))}
            </select>
          </label>
          <div className="cart-items">
            {settings.voidReasons?.length > 0 && (
              <label className="field-label void-reason-field">
                Reason for removing an item
                <select value={voidReason} onChange={(event) => setVoidReason(event.target.value)}>
                  {settings.voidReasons.map((reason) => <option key={reason}>{reason}</option>)}
                </select>
              </label>
            )}
            {cart.map((item) => (
              <div className="cart-row" key={item._id}>
                <div>
                  <strong>{item.productName}</strong>
                  <small>{money(item.price)} each</small>
                </div>
                <input
                  type="number"
                  aria-label={`Quantity for ${item.productName}`}
                  min="1"
                  max={item.stock}
                  value={item.quantity}
                  onChange={(event) => setQuantity(item._id, event.target.value)}
                />
                <b>{money(item.price * item.quantity)}</b>
                <button
                  type="button"
                  className="icon-button danger-text"
                  aria-label={`Remove ${item.productName}`}
                  onClick={() => voidCartItem(item)}
                >
                  ×
                </button>
              </div>
            ))}
            {cart.length === 0 && <p className="muted-copy">The cart is empty.</p>}
          </div>
          {voidedItems.length > 0 && <p className="muted-copy">{voidedItems.length} removed line(s) will be recorded with a reason.</p>}
          {canApprove && (
            <label className="field-label">
              Manual discount amount
              <input type="number" min="0" max={Math.max(subTotal - customerDiscount, 0)} step="0.01" value={discountAmount}
                onChange={(event) => setDiscountAmount(event.target.value)} />
            </label>
          )}
          {canApprove && (
            <div className="inline-options">
              <label><input type="checkbox" checked={taxExempt} onChange={(event) => setTaxExempt(event.target.checked)} /> Tax exempt</label>
              <label><input type="checkbox" checked={allowCredit} onChange={(event) => setAllowCredit(event.target.checked)} /> Allow customer credit</label>
            </div>
          )}
          <div className="totals">
            <div><span>Subtotal</span><strong>{money(subTotal)}</strong></div>
            <div><span>Discount{customerDiscount > 0 ? " (including customer discount)" : ""}</span><strong>−{money(discount)}</strong></div>
            <div><span>Tax ({appliedTaxRate}%)</span><strong>{money(tax)}</strong></div>
            <div className="grand-total"><span>Total</span><strong>{money(total)}</strong></div>
          </div>
          <div className="payment-section">
            <div className="section-title-row">
              <h3>Tenders</h3>
              <button type="button" className="text-button" onClick={() =>
                setPayments((current) => [...current, { method: settings.paymentMethods?.[0] || "Cash", amount: "" }])
              }>+ Split payment</button>
            </div>
            {payments.map((payment, index) => (
              <div className="payment-row" key={index}>
                <select value={payment.method} onChange={(event) => updatePayment(index, "method", event.target.value)}>
                  {(settings.paymentMethods || ["Cash", "Card"]).map((method) => <option key={method}>{method}</option>)}
                </select>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Amount"
                  value={payment.amount}
                  onChange={(event) => updatePayment(index, "amount", event.target.value)}
                />
                {payments.length > 1 && (
                  <button type="button" className="icon-button" aria-label="Remove tender"
                    onClick={() => setPayments((current) => current.filter((_, currentIndex) => currentIndex !== index))}>×</button>
                )}
              </div>
            ))}
            <p className="muted-copy">Tender types are recorded only; this does not charge a card.</p>
          </div>
          <div className="form-actions">
            <button className="secondary-button" type="button" disabled={busy || !cart.length} onClick={holdOrder}>Hold order</button>
            <button className="primary-button" type="button" disabled={busy || !cart.length} onClick={() => saveOrder()}>
              {busy ? "Saving…" : "Complete sale"}
            </button>
          </div>
        </aside>
      </div>

      {heldOrders.length > 0 && (
        <div className="content-card held-orders">
          <h2>Held orders</h2>
          <div className="held-list">
            {heldOrders.map((order) => (
              <button type="button" className="secondary-button" key={order._id} onClick={() => recallOrder(order)}>
                Recall {order.customerName} · {order.items.length} items
              </button>
            ))}
          </div>
        </div>
      )}
      <CashClosing />

      {invoice && (
        <div className="content-card receipt-actions">
          <div>
            <h2>Sale saved</h2>
            <p>Invoice {invoice._id} · Total {money(invoice.total)} · {invoice.status}</p>
          </div>
          <button className="primary-button" type="button" onClick={() => window.print()}>Print / Save PDF</button>
          <article className="print-receipt">
            {settings.receiptLogoUrl && <img className="receipt-logo" src={settings.receiptLogoUrl} alt="" />}
            <h2>{settings.businessName}</h2>
            {settings.receiptHeader && <p>{settings.receiptHeader}</p>}
            <p>{new Date(invoice.createdAt).toLocaleString()}</p>
            <p>Invoice: {invoice._id}</p>
            <hr />
            {invoice.items.map((item, index) => (
              <p key={`${item.productName}-${index}`}>
                {item.productName} × {item.quantity} — {money(item.lineTotal || item.unitPrice * item.quantity)}
              </p>
            ))}
            <hr />
            <p>Subtotal {money(invoice.subTotal)}</p>
            <p>Discount −{money(invoice.discountAmount)}</p>
            <p>Tax {money(invoice.taxTotal)}</p>
            <h3>Total {money(invoice.total)}</h3>
            {invoice.payments.map((payment, index) => <p key={index}>{payment.method}: {money(payment.amount)}</p>)}
            {invoice.balanceDue > 0 && <p>Balance due: {money(invoice.balanceDue)}</p>}
            <p>{settings.receiptFooter}</p>
          </article>
        </div>
      )}
    </section>
  );
}

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";

const emptyLine = { productId: "", quantity: 1, unitCost: "" };

export default function Purchase() {
  const { user } = useAuth();
  const canManage = ["admin", "manager"].includes(user?.role);
  const [products, setProducts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [supplierId, setSupplierId] = useState("");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState([{ ...emptyLine }]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [productResponse, supplierResponse, purchaseResponse] = await Promise.all([
        api.get("/inventory"),
        api.get("/parties?type=supplier"),
        api.get("/purchases")
      ]);
      setProducts(productResponse.data);
      setSuppliers(supplierResponse.data);
      setPurchases(purchaseResponse.data);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Could not load purchasing data.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function updateLine(index, key, value) {
    setItems((current) => current.map((item, lineIndex) => {
      if (lineIndex !== index) return item;
      if (key === "productId") {
        const product = products.find((entry) => entry._id === value);
        return { ...item, productId: value, unitCost: product?.costPrice ?? product?.price ?? "" };
      }
      return { ...item, [key]: value };
    }));
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);
    try {
      await api.post("/purchases", {
        supplierId: supplierId || undefined,
        reference,
        notes,
        items: items.map((item) => ({
          productId: item.productId,
          quantity: Number(item.quantity),
          unitCost: Number(item.unitCost)
        }))
      });
      setMessage("Purchase saved and stock has been received.");
      setSupplierId("");
      setReference("");
      setNotes("");
      setItems([{ ...emptyLine }]);
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Could not save this purchase.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <header className="page-heading">
        <div>
          <h1>Purchases</h1>
          <p>Record supplier restocking and automatically update on-hand quantities.</p>
        </div>
      </header>
      {error && <p className="notice error-notice" role="alert">{error}</p>}
      {message && <p className="notice success-notice">{message}</p>}

      {canManage && (
        <form className="content-card module-form" onSubmit={submit}>
          <h2>Receive purchase</h2>
          <div className="form-grid">
            <label><span>Supplier</span>
              <select value={supplierId} onChange={(event) => setSupplierId(event.target.value)}>
                <option value="">Unspecified supplier</option>
                {suppliers.map((supplier) => <option key={supplier._id} value={supplier._id}>{supplier.name}</option>)}
              </select>
            </label>
            <label><span>Reference / bill number</span>
              <input value={reference} onChange={(event) => setReference(event.target.value)} />
            </label>
            <label className="wide-field"><span>Notes</span>
              <textarea rows="2" value={notes} onChange={(event) => setNotes(event.target.value)} />
            </label>
          </div>

          <div className="purchase-lines">
            <div className="section-title-row"><h3>Items</h3>
              <button type="button" className="text-button" onClick={() => setItems([...items, { ...emptyLine }])}>+ Add item</button>
            </div>
            {items.map((item, index) => (
              <div className="purchase-line" key={index}>
                <select required value={item.productId} onChange={(event) => updateLine(index, "productId", event.target.value)}>
                  <option value="">Select product</option>
                  {products.map((product) => <option key={product._id} value={product._id}>{product.name} · stock {product.quantity}</option>)}
                </select>
                <input required aria-label="Quantity" type="number" min="1" step="1" value={item.quantity}
                  onChange={(event) => updateLine(index, "quantity", event.target.value)} />
                <input required aria-label="Unit cost" type="number" min="0" step="0.01" placeholder="Unit cost"
                  value={item.unitCost} onChange={(event) => updateLine(index, "unitCost", event.target.value)} />
                {items.length > 1 && <button type="button" className="icon-button" aria-label="Remove item"
                  onClick={() => setItems(items.filter((_, lineIndex) => index !== lineIndex))}>×</button>}
              </div>
            ))}
          </div>
          <button className="primary-button" disabled={busy || products.length === 0}>
            {busy ? "Saving…" : "Save purchase and receive stock"}
          </button>
        </form>
      )}

      <div className="content-card">
        <h2>Purchase ledger</h2>
        {purchases.length === 0 ? <p className="muted-copy">No purchases recorded yet.</p> : (
          <table>
            <thead><tr><th>Date</th><th>Reference</th><th>Supplier</th><th>Lines</th><th>Total</th><th>Recorded by</th></tr></thead>
            <tbody>{purchases.map((purchase) => (
              <tr key={purchase._id}>
                <td>{new Date(purchase.createdAt).toLocaleString()}</td>
                <td>{purchase.reference || "—"}</td>
                <td>{purchase.supplierName}</td>
                <td>{purchase.items.length}</td>
                <td>{Number(purchase.total).toFixed(2)}</td>
                <td>{purchase.createdBy}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
    </section>
  );
}

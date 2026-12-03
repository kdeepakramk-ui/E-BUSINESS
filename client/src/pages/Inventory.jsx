import { useCallback, useEffect, useState } from "react";
import ApiTable from "../components/ApiTable";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";
import { parseCsv, toCsv } from "../utils/csv";

const productFields = [
  { name: "name", label: "Product name", required: true },
  { name: "sku", label: "SKU", required: true },
  { name: "quantity", label: "Opening stock", type: "number", min: 0, step: 1, defaultValue: 0, onlyCreate: true },
  { name: "price", label: "Selling price", type: "number", min: 0, step: "0.01", required: true },
  { name: "costPrice", label: "Cost price", type: "number", min: 0, step: "0.01", defaultValue: 0 },
  { name: "category", label: "Category", defaultValue: "Uncategorized" },
  { name: "parentCategory", label: "Parent category" },
  { name: "barcodes", label: "Barcodes (comma separated)", type: "list" },
  { name: "unit", label: "Unit of measure", defaultValue: "each" },
  { name: "imageUrl", label: "Image URL", type: "url", wide: true }
];

function ProductCsvTools({ canManage, onImported }) {
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [labels, setLabels] = useState([]);

  useEffect(() => {
    if (labels.length) {
      const timer = window.setTimeout(() => window.print(), 50);
      return () => window.clearTimeout(timer);
    }
  }, [labels]);

  async function exportProducts() {
    setError("");
    try {
      const { data } = await api.get("/inventory");
      const columns = ["name", "sku", "quantity", "price", "costPrice", "category", "parentCategory", "barcodes", "unit", "imageUrl"];
      const rows = data.map((product) => ({
        ...product,
        barcodes: (product.barcodes || []).join("|")
      }));
      const url = URL.createObjectURL(new Blob([toCsv(rows, columns)], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "products.csv";
      link.click();
      URL.revokeObjectURL(url);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Could not export products.");
    }
  }

  async function importProducts(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError("");
    setNotice("");
    let imported = 0;
    try {
      const rows = parseCsv(await file.text());
      for (let index = 0; index < rows.length; index += 1) {
        const row = rows[index];
        const quantity = Number(row.quantity);
        const price = Number(row.price);
        const costPrice = row.costprice ? Number(row.costprice) : price;
        if (!row.name || !row.sku || !Number.isInteger(quantity) || quantity < 0 ||
            !Number.isFinite(price) || price < 0 || !Number.isFinite(costPrice) || costPrice < 0) {
          throw new Error(`CSV row ${index + 2} has invalid name, SKU, quantity, or price.`);
        }
        await api.post("/inventory", {
          name: row.name,
          sku: row.sku,
          quantity,
          price,
          costPrice,
          category: row.category || "Uncategorized",
          parentCategory: row.parentcategory || "",
          barcodes: (row.barcodes || "").split("|").map((value) => value.trim()).filter(Boolean),
          unit: row.unit || "each",
          imageUrl: row.imageurl || ""
        });
        imported += 1;
      }
      setNotice(`Imported ${imported} product${imported === 1 ? "" : "s"}.`);
    } catch (requestError) {
      const details = requestError.response?.data?.error || requestError.message;
      setError(`Import stopped after ${imported} row(s): ${details}`);
    } finally {
      if (imported > 0) onImported();
      event.target.value = "";
    }
  }

  async function prepareLabels() {
    setError("");
    try {
      const { data } = await api.get("/inventory");
      setLabels(data);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Could not load product labels.");
    }
  }

  return (
    <>
      <div className="inventory-csv-tools">
        <div>
          <button type="button" className="secondary-button" onClick={exportProducts}>Export CSV</button>
          {canManage && (
            <label className="secondary-button file-button">
              Import CSV
              <input type="file" accept=".csv,text/csv" onChange={importProducts} />
            </label>
          )}
          <button type="button" className="secondary-button" onClick={prepareLabels}>Print price labels</button>
        </div>
        <p className="muted-copy">CSV columns: name, sku, quantity, price, costPrice, category, parentCategory, barcodes (separate with |), unit, imageUrl.</p>
        {error && <p className="notice error-notice" role="alert">{error}</p>}
        {notice && <p className="notice success-notice">{notice}</p>}
      </div>
      {labels.length > 0 && (
        <div className="print-labels">
          {labels.map((product) => (
            <article key={product._id} className="product-label">
              <strong>{product.name}</strong>
              <span>{product.sku}</span>
              <b>{Number(product.price).toFixed(2)}</b>
              {(product.barcodes || []).map((barcode) => <small key={barcode}>{barcode}</small>)}
            </article>
          ))}
        </div>
      )}
    </>
  );
}

function StockTools({ canManage }) {
  const [products, setProducts] = useState([]);
  const [movements, setMovements] = useState([]);
  const [adjustment, setAdjustment] = useState({ productId: "", type: "adjustment", quantityChange: "", reason: "" });
  const [counts, setCounts] = useState({});
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    try {
      const [productResponse, movementResponse] = await Promise.all([
        api.get("/inventory"),
        api.get("/inventory/movements")
      ]);
      setProducts(productResponse.data);
      setMovements(movementResponse.data);
      setCounts((current) => Object.fromEntries(productResponse.data.map((product) => [
        product._id,
        current[product._id] ?? product.quantity
      ])));
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Could not load stock history.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function submitAdjustment(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    try {
      await api.post("/inventory/adjustments", {
        ...adjustment,
        quantityChange: Number(adjustment.quantityChange)
      });
      setMessage("Stock adjustment saved.");
      setAdjustment({ productId: "", type: "adjustment", quantityChange: "", reason: "" });
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Could not save this adjustment.");
    }
  }

  async function submitCount(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (products.some((product) =>
      counts[product._id] === "" ||
      !Number.isInteger(Number(counts[product._id])) ||
      Number(counts[product._id]) < 0
    )) {
      setError("Enter a non-negative whole-number count for every product.");
      return;
    }
    try {
      await api.post("/inventory/counts", {
        items: products.map((product) => ({
          productId: product._id,
          countedQuantity: Number(counts[product._id])
        }))
      });
      setMessage("Inventory count reconciled and saved.");
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Could not save the inventory count.");
    }
  }

  const productNames = Object.fromEntries(products.map((product) => [product._id, product.name]));

  return (
    <>
      {error && <p className="notice error-notice" role="alert">{error}</p>}
      {message && <p className="notice success-notice">{message}</p>}
      {canManage && (
        <div className="inventory-tools">
          <form className="content-card module-form" onSubmit={submitAdjustment}>
            <h2>Stock adjustment</h2>
            <div className="form-grid">
              <label><span>Product</span>
                <select required value={adjustment.productId} onChange={(event) => setAdjustment({ ...adjustment, productId: event.target.value })}>
                  <option value="">Select product</option>
                  {products.map((product) => <option key={product._id} value={product._id}>{product.name}</option>)}
                </select>
              </label>
              <label><span>Reason type</span>
                <select value={adjustment.type} onChange={(event) => setAdjustment({ ...adjustment, type: event.target.value })}>
                  <option value="adjustment">Adjustment</option>
                  <option value="loss">Loss</option>
                  <option value="damage">Damage</option>
                </select>
              </label>
              <label><span>Quantity change (+/-)</span>
                <input required type="number" step="1" value={adjustment.quantityChange}
                  onChange={(event) => setAdjustment({ ...adjustment, quantityChange: event.target.value })} />
              </label>
              <label><span>Notes</span>
                <input value={adjustment.reason} onChange={(event) => setAdjustment({ ...adjustment, reason: event.target.value })} />
              </label>
            </div>
            <button className="primary-button">Save adjustment</button>
          </form>

          <form className="content-card module-form" onSubmit={submitCount}>
            <h2>Inventory count</h2>
            {products.length === 0 ? <p>Add products before counting stock.</p> : (
              <>
                <p className="muted-copy">Enter physical quantities. Differences are timestamped in stock history.</p>
                <div className="count-list">
                  {products.map((product) => (
                    <label key={product._id}>
                      <span>{product.name} <small>Expected {product.quantity}</small></span>
                      <input type="number" min="0" step="1" value={counts[product._id] ?? ""}
                        onChange={(event) => setCounts({ ...counts, [product._id]: event.target.value })} />
                    </label>
                  ))}
                </div>
                <button className="primary-button">Reconcile count</button>
              </>
            )}
          </form>
        </div>
      )}

      <div className="content-card">
        <h2>Stock movement history</h2>
        {movements.length === 0 ? <p className="muted-copy">No stock movements recorded yet.</p> : (
          <table>
            <thead><tr><th>Date/time</th><th>Product</th><th>Type</th><th>Change</th><th>Reason</th><th>User</th></tr></thead>
            <tbody>
              {movements.map((movement) => (
                <tr key={movement._id}>
                  <td>{new Date(movement.createdAt).toLocaleString()}</td>
                  <td>{productNames[movement.productId] || "Product"}</td>
                  <td>{movement.type}</td>
                  <td>{movement.quantityChange > 0 ? "+" : ""}{movement.quantityChange}</td>
                  <td>{movement.reason}</td>
                  <td>{movement.createdBy}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

export default function Inventory() {
  const { user } = useAuth();
  const canManage = ["admin", "manager"].includes(user?.role);
  const [refreshKey, setRefreshKey] = useState(0);
  return (
    <section>
      <ProductCsvTools canManage={canManage} onImported={() => setRefreshKey((key) => key + 1)} />
      <ApiTable
        key={refreshKey}
        title="Products & inventory"
        description="Manage SKUs, barcodes, categories, units, product images, prices, and opening stock."
        endpoint="/inventory"
        fields={productFields}
        onSaved={() => setRefreshKey((key) => key + 1)}
        canCreate={canManage}
        canEdit={canManage}
        allowDelete={user?.role === "admin"}
        columns={[
          { label: "Product", field: "name" },
          { label: "SKU", field: "sku" },
          { label: "Category", field: "category" },
          { label: "Stock", field: "quantity" },
          { label: "Unit", field: "unit" },
          { label: "Cost", render: (product) => Number(product.costPrice || 0).toFixed(2) },
          { label: "Price", render: (product) => Number(product.price || 0).toFixed(2) },
          { label: "Barcodes", render: (product) => (product.barcodes || []).join(", ") || "—" }
        ]}
      />
      <StockTools key={refreshKey} canManage={canManage} />
    </section>
  );
}

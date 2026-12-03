import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";

const money = (value) => Number(value || 0).toFixed(2);

function returnedQuantity(invoice, productId) {
  return (invoice.refundedItems || [])
    .filter((item) => item.productId === productId)
    .reduce((sum, item) => sum + item.quantity, 0);
}

export default function Sales() {
  const { user } = useAuth();
  const canRefund = ["admin", "manager"].includes(user?.role);
  const [invoices, setInvoices] = useState([]);
  const [selected, setSelected] = useState(null);
  const [returnQuantities, setReturnQuantities] = useState({});
  const [refundMethod, setRefundMethod] = useState("Cash");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/billing");
      setInvoices(data);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Could not load sales.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function startReturn(invoice) {
    setSelected(invoice);
    setReturnQuantities({});
    setError("");
    setMessage("");
  }

  async function submitReturn(event) {
    event.preventDefault();
    if (!selected) return;
    const items = Object.entries(returnQuantities)
      .filter(([, quantity]) => Number(quantity) > 0)
      .map(([productId, quantity]) => ({ productId, quantity: Number(quantity) }));
    if (items.length === 0) {
      setError("Enter a quantity to return.");
      return;
    }
    try {
      const { data } = await api.post(`/billing/${selected._id}/refunds`, {
        items,
        method: refundMethod,
        reason: "Customer return"
      });
      setMessage(`Return recorded. Refund: ${money(data.amount)}.`);
      setSelected(null);
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Could not record this return.");
    }
  }

  return (
    <section>
      <header className="page-heading">
        <div>
          <h1>Sales ledger</h1>
          <p>Review completed invoices, tender records, and authorized returns.</p>
        </div>
      </header>
      {error && <p className="notice error-notice" role="alert">{error}</p>}
      {message && <p className="notice success-notice">{message}</p>}

      {selected && !selected.printOnly && (
        <form className="content-card module-form" onSubmit={submitReturn}>
          <div className="section-title-row">
            <h2>Return from invoice {selected._id}</h2>
            <button type="button" className="text-button" onClick={() => setSelected(null)}>Cancel</button>
          </div>
          <div className="return-list">
            {selected.items.filter((item) => item.productId).map((item) => {
              const returned = returnedQuantity(selected, item.productId);
              const remaining = item.quantity - returned;
              return (
                <label key={item.productId}>
                  <span>{item.productName} · {remaining} remaining · {money(item.unitPrice)} each</span>
                  <input
                    type="number"
                    min="0"
                    max={remaining}
                    step="1"
                    value={returnQuantities[item.productId] || ""}
                    onChange={(event) => setReturnQuantities({
                      ...returnQuantities,
                      [item.productId]: event.target.value
                    })}
                  />
                </label>
              );
            })}
          </div>
          <label className="field-label">Refund method
            <select value={refundMethod} onChange={(event) => setRefundMethod(event.target.value)}>
              <option>Cash</option><option>Card</option><option>Store credit</option>
            </select>
          </label>
          <button className="primary-button">Record return and refund</button>
        </form>
      )}

      <div className="content-card">
        {invoices.length === 0 ? <p className="muted-copy">No sales recorded yet.</p> : (
          <table>
            <thead>
              <tr><th>Date</th><th>Invoice</th><th>Customer</th><th>Items</th><th>Total</th><th>Paid</th><th>Status</th><th>Action</th></tr>
            </thead>
            <tbody>{invoices.map((invoice) => (
              <tr key={invoice._id}>
                <td>{new Date(invoice.createdAt).toLocaleString()}</td>
                <td title={invoice._id}>{invoice._id.slice(-8)}</td>
                <td>{invoice.customerName}</td>
                <td>{invoice.items.length}</td>
                <td>{money(invoice.total)}</td>
                <td>{money(invoice.paidAmount)}</td>
                <td><span className="status">{invoice.status}</span></td>
                <td>
                    {canRefund && (
                    <button className="text-button" type="button" onClick={() => startReturn(invoice)}>Return</button>
                    )}
                    <button className="text-button" type="button" onClick={() => {
                      setSelected({ ...invoice, printOnly: true });
                      window.setTimeout(() => {
                        window.print();
                        setSelected(null);
                      }, 0);
                    }}>Print</button>
                </td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>

      {selected?.printOnly && (
        <article className="print-receipt">
          <h2>{selected.customerName}</h2>
          <p>Invoice {selected._id} · {new Date(selected.createdAt).toLocaleString()}</p>
          {selected.items.map((item, index) => <p key={index}>{item.productName} × {item.quantity} — {money(item.lineTotal ?? item.unitPrice * item.quantity)}</p>)}
          <h3>Total: {money(selected.total)}</h3>
          <p>Paid: {money(selected.paidAmount)} · Due: {money(selected.balanceDue)}</p>
        </article>
      )}
    </section>
  );
}

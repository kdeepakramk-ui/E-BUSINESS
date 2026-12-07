import { useCallback, useEffect, useState } from "react";
import api from "../services/api";

const money = (value) => Number(value || 0).toFixed(2);
const emptyLine = { productId: "", quantity: 1 };

export default function Documents() {
  const [documents, setDocuments] = useState([]);
  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [customerId, setCustomerId] = useState("");
  const [quoteLines, setQuoteLines] = useState([{ ...emptyLine }]);
  const [payment, setPayment] = useState({ customerId: "", amount: "", method: "Cash" });
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    try {
      const [documentResponse, productResponse, customerResponse] = await Promise.all([
        api.get("/documents"),
        api.get("/inventory"),
        api.get("/parties?type=customer")
      ]);
      setDocuments(documentResponse.data);
      setProducts(productResponse.data);
      setCustomers(customerResponse.data);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Could not load business documents.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function updateQuoteLine(index, key, value) {
    setQuoteLines((current) => current.map((line, lineIndex) =>
      lineIndex === index ? { ...line, [key]: value } : line
    ));
  }

  async function createQuote(event) {
    event.preventDefault();
    const customer = customers.find((entry) => entry._id === customerId);
    if (!customer) return setError("Select a customer for the quotation.");
    try {
      await api.post("/billing/quotations", {
        customerName: customer.name,
        items: quoteLines.map((line) => {
          const product = products.find((entry) => entry._id === line.productId);
          return {
            productId: line.productId,
            productName: product?.name || "",
            quantity: Number(line.quantity),
            unitPrice: product?.price ?? 0,
            costPrice: product?.costPrice ?? 0
          };
        })
      });
      setMessage("Quotation created.");
      setCustomerId("");
      setQuoteLines([{ ...emptyLine }]);
      setError("");
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Could not create the quotation.");
    }
  }

  async function recordCreditPayment(event) {
    event.preventDefault();
    try {
      await api.post("/billing/credit-payments", {
        ...payment,
        amount: Number(payment.amount)
      });
      setMessage("Credit payment recorded and customer balance updated.");
      setPayment({ customerId: "", amount: "", method: "Cash" });
      setError("");
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Could not record this payment.");
    }
  }

  return (
    <section>
      <header className="page-heading">
        <div>
          <h1>Documents & ledger</h1>
          <p>Review invoices, supplier purchases, returns, quotations, and credit payments.</p>
        </div>
      </header>
      {error && <p className="notice error-notice" role="alert">{error}</p>}
      {message && <p className="notice success-notice">{message}</p>}

      <div className="inventory-tools">
        <form className="content-card module-form" onSubmit={createQuote}>
          <h2>New quotation / proforma</h2>
          <label className="field-label">Customer
            <select required value={customerId} onChange={(event) => setCustomerId(event.target.value)}>
              <option value="">Select customer</option>
              {customers.map((customer) => <option key={customer._id} value={customer._id}>{customer.name}</option>)}
            </select>
          </label>
          <div className="purchase-lines">
            {quoteLines.map((line, index) => (
              <div className="purchase-line" key={index}>
                <select required value={line.productId} onChange={(event) => updateQuoteLine(index, "productId", event.target.value)}>
                  <option value="">Select product</option>
                  {products.map((product) => <option key={product._id} value={product._id}>{product.name} · {money(product.price)}</option>)}
                </select>
                <input type="number" min="1" step="1" required value={line.quantity} aria-label="Quantity"
                  onChange={(event) => updateQuoteLine(index, "quantity", event.target.value)} />
                {quoteLines.length > 1 && <button className="icon-button" type="button" aria-label="Remove item"
                  onClick={() => setQuoteLines(quoteLines.filter((_, lineIndex) => index !== lineIndex))}>×</button>}
              </div>
            ))}
            <button type="button" className="text-button" onClick={() => setQuoteLines([...quoteLines, { ...emptyLine }])}>+ Add line</button>
          </div>
          <button className="primary-button">Create quotation</button>
        </form>

        <form className="content-card module-form" onSubmit={recordCreditPayment}>
          <h2>Record customer credit payment</h2>
          <label className="field-label">Customer
            <select required value={payment.customerId} onChange={(event) => setPayment({ ...payment, customerId: event.target.value })}>
              <option value="">Select customer</option>
              {customers.filter((customer) => customer.balance > 0).map((customer) => (
                <option key={customer._id} value={customer._id}>{customer.name} · due {money(customer.balance)}</option>
              ))}
            </select>
          </label>
          <label className="field-label">Amount
            <input required type="number" min="0.01" step="0.01" value={payment.amount}
              onChange={(event) => setPayment({ ...payment, amount: event.target.value })} />
          </label>
          <label className="field-label">Payment type
            <select value={payment.method} onChange={(event) => setPayment({ ...payment, method: event.target.value })}>
              <option>Cash</option><option>Card</option><option>Bank transfer</option>
            </select>
          </label>
          <button className="primary-button">Record payment</button>
        </form>
      </div>

      <div className="content-card">
        <h2>Business documents</h2>
        {documents.length === 0 ? <p className="muted-copy">No documents recorded yet.</p> : (
          <table>
            <thead><tr><th>Date</th><th>Type</th><th>Reference</th><th>Party</th><th>Amount</th><th>Status</th></tr></thead>
            <tbody>{documents.map((document) => (
              <tr key={`${document.type}-${document._id}`}>
                <td>{new Date(document.createdAt).toLocaleString()}</td>
                <td>{document.type}</td>
                <td>{document.reference || document._id.slice(-8)}</td>
                <td>{document.customerName || document.supplierName || document.customerId || "—"}</td>
                <td>{money(document.total ?? document.amount)}</td>
                <td>{document.status || "Recorded"}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
    </section>
  );
}

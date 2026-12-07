import { useCallback, useEffect, useState } from "react";
import api from "../services/api";

function Breakdown({ title, values }) {
  const rows = Object.entries(values || {}).sort((left, right) => right[1] - left[1]);
  return (
    <div className="content-card">
      <h2>{title}</h2>
      {rows.length === 0 ? <p className="muted-copy">No data for this period.</p> : (
        <table>
          <thead><tr><th>Name</th><th>Amount</th></tr></thead>
          <tbody>{rows.map(([name, amount]) => (
            <tr key={name}><td>{name}</td><td>{Number(amount).toFixed(2)}</td></tr>
          ))}</tbody>
        </table>
      )}
    </div>
  );
}

function dateInputValue(date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export default function Reports() {
  const today = new Date();
  const [from, setFrom] = useState(dateInputValue(new Date(today.getFullYear(), today.getMonth(), 1)));
  const [to, setTo] = useState(dateInputValue(today));
  const [report, setReport] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/reports", { params: { from, to } });
      setReport(data);
      setError("");
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Could not load reports.");
    }
  }, [from, to]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <section>
      <header className="page-heading">
        <div><h1>Reports & analytics</h1><p>Sales, tax, gross margin, and inventory valuation for a selected period.</p></div>
      </header>
      <div className="content-card report-filters">
        <label>From <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
        <label>To <input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
        <button type="button" className="primary-button" onClick={load}>Run report</button>
      </div>
      {error && <p className="notice error-notice" role="alert">{error}</p>}
      {report && (
        <>
          <section className="stats-grid report-stats">
            {[
              ["Sales", report.sales],
              ["Invoices", report.invoiceCount],
              ["Tax collected", report.tax],
              ["Gross profit", report.grossProfit],
              ["Gross margin", `${Number(report.grossMarginPercent).toFixed(2)}%`],
              ["Inventory valuation", report.inventoryValue],
              ["Customers", report.customerCount]
            ].map(([label, value]) => (
              <article className="stat-card" key={label}><p>{label}</p><h2>{label === "Invoices" || label === "Customers" || label === "Gross margin" ? value : Number(value).toFixed(2)}</h2></article>
            ))}
          </section>
          <div className="report-grid">
            <Breakdown title="Sales by product" values={report.salesByProduct} />
            <Breakdown title="Sales by product group" values={report.salesByCategory} />
            <Breakdown title="Sales by user" values={report.salesByUser} />
            <Breakdown title="Sales by customer" values={report.salesByCustomer} />
            <Breakdown title="Sales by payment type" values={report.salesByPayment} />
            <Breakdown title="Tax by rate (%)" values={report.taxByRate} />
          </div>
        </>
      )}
    </section>
  );
}

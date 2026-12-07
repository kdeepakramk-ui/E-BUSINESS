import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { IndianRupee, ShoppingBag, Users, Package } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";

const modules = [
  ["Point of Sale", "Record checkout orders and tender payments.", "/billing", ["admin", "manager", "cashier"]],
  ["Sales ledger", "Review invoices and customer returns.", "/sales", ["admin", "manager", "cashier"]],
  ["Products & inventory", "Manage products, stock counts, and adjustments.", "/inventory", ["admin", "manager"]],
  ["Purchases", "Record supplier orders and received stock.", "/purchase", ["admin", "manager"]],
  ["Customers & suppliers", "Manage contact records, credit, and loyalty.", "/customers", ["admin", "manager"]],
  ["Documents", "Review business documents and customer balances.", "/documents", ["admin", "manager"]],
  ["Reports", "Review sales, tax, profit, and stock valuation.", "/reports", ["admin", "manager"]],
  ["Promotions", "Schedule product category discounts.", "/market", ["admin", "manager"]],
  ["Settings", "Configure your store and team.", "/settings", ["admin", "manager", "cashier"]]
];

export default function Dashboard() {
  const { user } = useAuth();
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get("/dashboard")
      .then(({ data }) => setSummary(data))
      .catch((requestError) => setError(requestError.response?.data?.error || "Could not load dashboard metrics."));
  }, []);

  const stats = [
    { title: "Today's Revenue", value: summary ? `₹${Number(summary.todaySales).toLocaleString("en-IN")}` : "—", icon: IndianRupee },
    { title: "Invoices Today", value: summary?.todayInvoices ?? "—", icon: ShoppingBag },
    { title: "Customers", value: summary?.customers ?? "—", icon: Users },
    { title: "Products", value: summary?.products ?? "—", icon: Package }
  ];

  return (
    <>
      <section className="hero">
        <div className="hero-content">
          <small>BUSINESS MANAGEMENT SYSTEM</small>
          <h1>Welcome to your<br /><span>Business Dashboard.</span></h1>
          <p>Manage checkout, customers, purchases, inventory, and reporting from one place.</p>
        </div>
        <img
          src="https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=900&q=80"
          alt="Modern business office"
        />
      </section>

      {error && <p className="notice error-notice" role="alert">{error}</p>}
      <h2 className="section-title">Business overview</h2>
      <section className="stats-grid">
        {stats.map((item) => {
          const Icon = item.icon;
          return (
            <div className="stat-card" key={item.title}>
              <p>{item.title}</p>
              <Icon color="#3696e5" size={22} />
              <h2>{item.value}</h2>
            </div>
          );
        })}
      </section>
      <h2 className="section-title">Business modules</h2>
      <section className="card-grid">
        {modules.filter((module) => module[3].includes(user?.role)).map((module) => (
          <Link to={module[2]} key={module[0]} className="card module-card">
            <div className="card-icon">✦</div>
            <h3>{module[0]}</h3>
            <p>{module[1]}</p>
            <p className="open-module">Open module →</p>
          </Link>
        ))}
      </section>
    </>
  );
}

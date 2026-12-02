
import { Link } from "react-router-dom";
import {
  IndianRupee,
  ShoppingBag,
  Users,
  Package
} from "lucide-react";

const stats = [
  { title: "Total Revenue", value: "₹2,48,560", icon: IndianRupee },
  { title: "Total Sales", value: "1,284", icon: ShoppingBag },
  { title: "Customers", value: "846", icon: Users },
  { title: "Products", value: "2,430", icon: Package }
];

const modules = [
  ["Billing", "Create invoices and manage payments.", "/billing"],
  ["Sales", "Monitor your sales performance.", "/sales"],
  ["Inventory", "Manage products and stock.", "/inventory"],
  ["Purchase", "Track purchases and suppliers.", "/purchase"],
  ["Customers", "Manage your customer database.", "/customers"],
  ["Market", "Explore business opportunities.", "/market"]
];

export default function Dashboard() {
  return (
    <>
      <section className="hero">
        <div className="hero-content">
          <small>BUSINESS MANAGEMENT SYSTEM</small>

          <h1>
            Welcome to your
            <br />
            <span>Business Dashboard.</span>
          </h1>

          <p>
            Manage your entire business from one place.
            Track sales, inventory, billing and purchases
            with ease.
          </p>
        </div>

        <img
          src="https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=900&q=80"
          alt="Modern business office"
        />
      </section>

      <h2 className="section-title">Business Overview</h2>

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

      <h2 className="section-title">Business Modules</h2>

      <section className="card-grid">
        {modules.map((item) => (
          <Link
            to={item[2]}
            key={item[0]}
            className="card"
            style={{ textDecoration: "none", color: "inherit" }}
          >
            <div className="card-icon">✦</div>
            <h3>{item[0]}</h3>
            <p>{item[1]}</p>
            <p style={{ color: "#3696e5", marginTop: 12 }}>
              Open Module →
            </p>
          </Link>
        ))}
      </section>
    </>
  );
}

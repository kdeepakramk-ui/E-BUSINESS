import { useState } from "react";
import { BrowserRouter, Navigate, NavLink, Outlet, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import Billing from "./pages/Billing";
import Customers from "./pages/Customers";
import Dashboard from "./pages/Dashboard";
import Documents from "./pages/Documents";
import Inventory from "./pages/Inventory";
import Login from "./pages/Login";
import Market from "./pages/Market";
import Purchase from "./pages/purchase";
import Reports from "./pages/Reports";
import Sales from "./pages/sales";
import Setting from "./pages/setting";

const navigation = [
  { label: "Dashboard", to: "/", roles: ["admin", "manager", "cashier"] },
  { label: "Point of Sale", to: "/billing", roles: ["admin", "manager", "cashier"] },
  { label: "Sales ledger", to: "/sales", roles: ["admin", "manager", "cashier"] },
  { label: "Inventory", to: "/inventory", roles: ["admin", "manager"] },
  { label: "Purchases", to: "/purchase", roles: ["admin", "manager"] },
  { label: "Customers & suppliers", to: "/customers", roles: ["admin", "manager"] },
  { label: "Documents", to: "/documents", roles: ["admin", "manager"] },
  { label: "Reports", to: "/reports", roles: ["admin", "manager"] },
  { label: "Promotions", to: "/market", roles: ["admin", "manager"] },
  { label: "Settings", to: "/settings", roles: ["admin", "manager", "cashier"] }
];

function Access({ roles, children }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

function LoginRoute() {
  const { user } = useAuth();
  return user ? <Navigate to="/" replace /> : <Login />;
}

function AppLayout() {
  const { user, logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="app-container">
      <aside className={`sidebar${sidebarOpen ? " show" : ""}`}>
        <NavLink to="/" className="logo" style={{ textDecoration: "none", color: "inherit" }}>
          <div className="logo-icon">B</div>
          <div>
            <h2>BlueLedger.</h2>
            <small>BUSINESS MANAGEMENT</small>
          </div>
        </NavLink>

        <div className="business-profile">
          <div className="business-avatar">B</div>
          <div>
            <strong>My Business</strong>
            <small>Business account</small>
          </div>
        </div>

        <p className="nav-label">WORKSPACE</p>
        <nav aria-label="Main navigation">
          {navigation.filter(({ roles }) => roles.includes(user?.role)).map(({ label, to }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}
              onClick={() => setSidebarOpen(false)}
            >
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <button className="logout" type="button" onClick={logout}>
            Log out
          </button>
          <small>Business Management System</small>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <button className="menu-toggle" type="button" aria-label="Open navigation"
              onClick={() => setSidebarOpen((open) => !open)}>☰</button>
            <span>BUSINESS MANAGEMENT SYSTEM</span>
            <h3>Business Dashboard</h3>
          </div>
          <div className="profile">
            <div className="profile-avatar">
              {(user?.name || user?.email || "U").charAt(0).toUpperCase()}
            </div>
            <div>
              <strong>{user?.name || user?.email || "Guest"}</strong>
              <small>{user ? "Signed in" : "Guest account"}</small>
            </div>
          </div>
        </header>

        <div className="page-area">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginRoute />} />
          <Route element={<Access><AppLayout /></Access>}>
            <Route index element={<Dashboard />} />
            <Route path="billing" element={<Access roles={["admin", "manager", "cashier"]}><Billing /></Access>} />
            <Route path="sales" element={<Access roles={["admin", "manager", "cashier"]}><Sales /></Access>} />
            <Route path="inventory" element={<Access roles={["admin", "manager"]}><Inventory /></Access>} />
            <Route path="purchase" element={<Access roles={["admin", "manager"]}><Purchase /></Access>} />
            <Route path="customers" element={<Access roles={["admin", "manager"]}><Customers /></Access>} />
            <Route path="documents" element={<Access roles={["admin", "manager"]}><Documents /></Access>} />
            <Route path="reports" element={<Access roles={["admin", "manager"]}><Reports /></Access>} />
            <Route path="market" element={<Access roles={["admin", "manager"]}><Market /></Access>} />
            <Route path="settings" element={<Setting />} />
            <Route path="setting" element={<Navigate to="/settings" replace />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;

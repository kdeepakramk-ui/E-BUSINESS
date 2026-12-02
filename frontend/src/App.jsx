import { BrowserRouter, Navigate, NavLink, Outlet, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import Billing from "./pages/Billing";
import Customers from "./pages/Customers";
import Dashboard from "./pages/Dashboard";
import Inventory from "./pages/Inventory";
import Login from "./pages/Login";
import Market from "./pages/Market";
import Purchase from "./pages/purchase";
import Sales from "./pages/sales";
import Setting from "./pages/setting";

const navigation = [
  { label: "Dashboard", to: "/" },
  { label: "Billing", to: "/billing" },
  { label: "Sales", to: "/sales" },
  { label: "Inventory", to: "/inventory" },
  { label: "Purchase", to: "/purchase" },
  { label: "Customers", to: "/customers" },
  { label: "Market", to: "/market" },
  { label: "Settings", to: "/settings" }
];

function AppLayout() {
  const { user, logout } = useAuth();

  return (
    <div className="app-container">
      <aside className="sidebar">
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
          {navigation.map(({ label, to }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}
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
          <Route path="/login" element={<Login />} />
          <Route element={<AppLayout />}>
            <Route index element={<Dashboard />} />
            <Route path="billing" element={<Billing />} />
            <Route path="sales" element={<Sales />} />
            <Route path="inventory" element={<Inventory />} />
            <Route path="purchase" element={<Purchase />} />
            <Route path="customers" element={<Customers />} />
            <Route path="market" element={<Market />} />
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

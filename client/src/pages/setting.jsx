import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";

const initialSettings = {
  businessName: "",
  address: "",
  phone: "",
  email: "",
  timeZone: "Asia/Kolkata",
  vatRate: 0,
  paymentMethods: [],
  voidReasons: [],
  terminalName: "",
  receiptHeader: "",
  receiptFooter: "",
  receiptLogoUrl: ""
};

export default function Setting() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [settings, setSettings] = useState(initialSettings);
  const [team, setTeam] = useState([]);
  const [newMember, setNewMember] = useState({ email: "", name: "", password: "", role: "cashier" });
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/settings");
      setSettings({
        ...data,
        paymentMethods: (data.paymentMethods || []).join(", "),
        voidReasons: (data.voidReasons || []).join(", ")
      });
      if (isAdmin) {
        const usersResponse = await api.get("/team");
        setTeam(usersResponse.data);
      }
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Could not load store settings.");
    }
  }, [isAdmin]);

  useEffect(() => {
    load();
  }, [load]);

  async function saveSettings(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    try {
      const payload = {
        ...settings,
        vatRate: Number(settings.vatRate),
        paymentMethods: settings.paymentMethods.split(",").map((value) => value.trim()).filter(Boolean),
        voidReasons: settings.voidReasons.split(",").map((value) => value.trim()).filter(Boolean)
      };
      const { data } = await api.put("/settings", payload);
      setSettings({
        ...data,
        paymentMethods: data.paymentMethods.join(", "),
        voidReasons: data.voidReasons.join(", ")
      });
      setMessage("Store settings saved.");
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Could not save settings.");
    }
  }

  async function addMember(event) {
    event.preventDefault();
    setError("");
    try {
      await api.post("/team", newMember);
      setNewMember({ email: "", name: "", password: "", role: "cashier" });
      setMessage("Team member created.");
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Could not create team member.");
    }
  }

  async function removeMember(member) {
    if (!window.confirm(`Remove ${member.name} from the team?`)) return;
    try {
      await api.delete(`/team/${member._id}`);
      setMessage("Team member removed.");
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Could not remove team member.");
    }
  }

  async function downloadBackup() {
    setError("");
    try {
      const response = await api.get("/backup", { responseType: "blob" });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = `e-business-backup-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      setMessage("Backup downloaded.");
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Could not download backup.");
    }
  }

  return (
    <section>
      <header className="page-heading">
        <div>
          <h1>Store settings</h1>
          <p>Configure company details, VAT, tender types, receipt text, and team access.</p>
        </div>
      </header>
      {error && <p className="notice error-notice" role="alert">{error}</p>}
      {message && <p className="notice success-notice">{message}</p>}

      <form className="content-card module-form" onSubmit={saveSettings}>
        <h2>Store configuration</h2>
        <div className="form-grid">
          {[
            ["businessName", "Business name", "text"],
            ["email", "Business email", "email"],
            ["phone", "Phone", "tel"],
            ["timeZone", "Business timezone (IANA)", "text"],
            ["terminalName", "Register / terminal", "text"]
          ].map(([name, label, type]) => (
            <label key={name}><span>{label}</span>
              <input type={type} value={settings[name] || ""} readOnly={!isAdmin}
                onChange={(event) => setSettings({ ...settings, [name]: event.target.value })} />
            </label>
          ))}
          <label><span>VAT / tax rate (%)</span>
            <input type="number" min="0" max="100" step="0.01" value={settings.vatRate}
              readOnly={!isAdmin} onChange={(event) => setSettings({ ...settings, vatRate: event.target.value })} />
          </label>
          <label><span>Payment types (comma separated)</span>
            <input value={settings.paymentMethods} readOnly={!isAdmin}
              onChange={(event) => setSettings({ ...settings, paymentMethods: event.target.value })} />
          </label>
          <label><span>Void reasons (comma separated)</span>
            <input value={settings.voidReasons} readOnly={!isAdmin}
              onChange={(event) => setSettings({ ...settings, voidReasons: event.target.value })} />
          </label>
          <label className="wide-field"><span>Business address</span>
            <textarea rows="2" value={settings.address || ""} readOnly={!isAdmin}
              onChange={(event) => setSettings({ ...settings, address: event.target.value })} />
          </label>
          <label className="wide-field"><span>Receipt header</span>
            <textarea rows="2" value={settings.receiptHeader || ""} readOnly={!isAdmin}
              onChange={(event) => setSettings({ ...settings, receiptHeader: event.target.value })} />
          </label>
          <label className="wide-field"><span>Receipt footer</span>
            <textarea rows="2" value={settings.receiptFooter || ""} readOnly={!isAdmin}
              onChange={(event) => setSettings({ ...settings, receiptFooter: event.target.value })} />
          </label>
          <label className="wide-field"><span>Receipt logo URL</span>
            <input type="url" value={settings.receiptLogoUrl || ""} readOnly={!isAdmin}
              onChange={(event) => setSettings({ ...settings, receiptLogoUrl: event.target.value })} />
          </label>
        </div>
        {isAdmin && <button className="primary-button">Save settings</button>}
      </form>

      {isAdmin && (
        <>
          <div className="content-card">
            <div className="section-title-row">
              <div><h2>Users & access</h2><p className="muted-copy">Roles: admin, manager, cashier. New accounts require a 12-character password.</p></div>
            </div>
            <form className="team-form" onSubmit={addMember}>
              <input required placeholder="Full name" value={newMember.name}
                onChange={(event) => setNewMember({ ...newMember, name: event.target.value })} />
              <input required type="email" placeholder="Email" value={newMember.email}
                onChange={(event) => setNewMember({ ...newMember, email: event.target.value })} />
              <input required type="password" minLength="12" placeholder="Temporary password"
                value={newMember.password} onChange={(event) => setNewMember({ ...newMember, password: event.target.value })} />
              <select value={newMember.role} onChange={(event) => setNewMember({ ...newMember, role: event.target.value })}>
                <option value="cashier">Cashier</option><option value="manager">Manager</option>
              </select>
              <button className="primary-button">Add user</button>
            </form>
            <div className="team-list">
              {team.map((member) => (
                <div key={member._id}>
                  <span><strong>{member.name}</strong><small>{member.email}</small></span>
                  <span className="role-pill">{member.role}</span>
                  {member.configured
                    ? <span className="muted-copy">From environment</span>
                    : <button type="button" className="text-button danger-text" onClick={() => removeMember(member)}>Remove</button>}
                </div>
              ))}
            </div>
          </div>
          <div className="content-card backup-card">
            <div><h2>Database backup</h2><p className="muted-copy">Download a JSON export of business records. User passwords are excluded.</p></div>
            <button type="button" className="secondary-button" onClick={downloadBackup}>Download backup</button>
          </div>
        </>
      )}
    </section>
  );
}

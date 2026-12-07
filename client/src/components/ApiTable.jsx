import { useCallback, useEffect, useState } from "react";
import api from "../services/api";

function emptyForm(fields) {
  return Object.fromEntries(fields.map((field) => [field.name, field.defaultValue ?? ""]));
}

function displayValue(value) {
  if (value === undefined || value === null || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export default function ApiTable({
  title,
  description,
  endpoint,
  fields,
  columns,
  onSaved,
  canCreate = true,
  canEdit = true,
  allowDelete = false
}) {
  const [records, setRecords] = useState([]);
  const [form, setForm] = useState(() => emptyForm(fields));
  const [editingId, setEditingId] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get(endpoint);
      setRecords(Array.isArray(data) ? data : []);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Could not load records.");
    } finally {
      setLoading(false);
    }
  }, [endpoint]);

  useEffect(() => {
    load();
  }, [load]);

  function beginCreate() {
    setEditingId("");
    setForm(emptyForm(fields));
    setFormOpen(true);
    setError("");
  }

  function beginEdit(record) {
    setEditingId(record._id);
    setForm(Object.fromEntries(fields.filter((field) => !field.onlyCreate).map((field) => {
      const value = record[field.name];
      return [field.name, Array.isArray(value) ? value.join(", ") : (value ?? field.defaultValue ?? "")];
    })));
    setFormOpen(true);
    setError("");
  }

  function updateField(name, value, type) {
    setForm((current) => ({
      ...current,
      [name]: type === "checkbox" ? value.target.checked : value.target.value
    }));
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const payload = {};
    for (const field of fields.filter((item) => !editingId || !item.onlyCreate)) {
      let value = form[field.name];
      if (field.type === "number") value = value === "" ? 0 : Number(value);
      if (field.type === "checkbox") value = Boolean(value);
      if (field.type === "list") {
        value = String(value || "").split(",").map((item) => item.trim()).filter(Boolean);
      }
      if (value !== "" || field.includeEmpty) payload[field.name] = value;
    }
    try {
      if (editingId) await api.put(`${endpoint}/${editingId}`, payload);
      else await api.post(endpoint, payload);
      setFormOpen(false);
      setEditingId("");
      await load();
      onSaved?.();
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Could not save this record.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(record) {
    if (!window.confirm(`Delete "${record.name || record.title || "this record"}"?`)) return;
    setError("");
    try {
      await api.delete(`${endpoint}/${record._id}`);
      await load();
      onSaved?.();
    } catch (requestError) {
      setError(requestError.response?.data?.error || "Could not delete this record.");
    }
  }

  return (
    <section>
      <header className="page-heading">
        <div>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        {canCreate && <button className="primary-button" type="button" onClick={beginCreate}>Add new</button>}
      </header>

      {error && <p className="notice error-notice" role="alert">{error}</p>}

      {formOpen && (
        <form className="content-card module-form" onSubmit={submit}>
          <h2>{editingId ? "Edit record" : "New record"}</h2>
          <div className="form-grid">
            {fields.filter((item) => !editingId || !item.onlyCreate).map((field) => (
              <label className={field.wide ? "wide-field" : ""} key={field.name}>
                <span>{field.label}</span>
                {field.type === "checkbox" ? (
                  <input
                    type="checkbox"
                    checked={Boolean(form[field.name])}
                    onChange={(event) => updateField(field.name, event, field.type)}
                  />
                ) : field.type === "select" ? (
                  <select
                    required={field.required}
                    value={form[field.name]}
                    onChange={(event) => updateField(field.name, event, field.type)}
                  >
                    <option value="">Select…</option>
                    {field.options.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                ) : field.type === "textarea" ? (
                  <textarea
                    required={field.required}
                    value={form[field.name]}
                    onChange={(event) => updateField(field.name, event, field.type)}
                    rows={3}
                  />
                ) : (
                  <input
                    type={field.type || "text"}
                    min={field.type === "number" ? field.min ?? 0 : undefined}
                    step={field.type === "number" ? field.step ?? "any" : undefined}
                    required={field.required}
                    value={form[field.name]}
                    placeholder={field.placeholder}
                    onChange={(event) => updateField(field.name, event, field.type)}
                  />
                )}
              </label>
            ))}
          </div>
          <div className="form-actions">
            <button className="primary-button" disabled={saving}>{saving ? "Saving…" : "Save record"}</button>
            <button type="button" className="secondary-button" onClick={() => setFormOpen(false)}>Cancel</button>
          </div>
        </form>
      )}

      <div className="content-card">
        {loading ? <p>Loading…</p> : records.length === 0 ? <p>No records yet.</p> : (
          <table>
            <thead>
              <tr>
                {columns.map((column) => <th key={column.label}>{column.label}</th>)}
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {records.map((record) => (
                <tr key={record._id}>
                  {columns.map((column) => (
                    <td key={column.label}>
                      {column.render ? column.render(record) : displayValue(record[column.field])}
                    </td>
                  ))}
                  <td className="row-actions">
                    {canEdit && <button className="text-button" type="button" onClick={() => beginEdit(record)}>Edit</button>}
                    {allowDelete && (
                      <button className="text-button danger-text" type="button" onClick={() => remove(record)}>Delete</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

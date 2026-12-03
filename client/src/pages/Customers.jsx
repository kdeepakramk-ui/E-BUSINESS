import ApiTable from "../components/ApiTable";
import { useAuth } from "../context/AuthContext";

const fields = [
  { name: "name", label: "Name", required: true },
  { name: "isCustomer", label: "Customer", type: "checkbox", defaultValue: true },
  { name: "isSupplier", label: "Supplier", type: "checkbox" },
  { name: "email", label: "Email", type: "email" },
  { name: "phone", label: "Phone" },
  { name: "loyaltyCardNumber", label: "Loyalty card number" },
  { name: "address", label: "Address", type: "textarea", wide: true },
  { name: "discountRate", label: "Customer discount (%)", type: "number", step: "0.01", defaultValue: 0 }
];

export default function Customers() {
  const { user } = useAuth();
  return (
    <ApiTable
      title="Customers & suppliers"
      description="Maintain one directory for customers, vendors, or businesses that are both."
      endpoint="/parties"
      fields={fields}
      canCreate={["admin", "manager"].includes(user?.role)}
      canEdit={["admin", "manager"].includes(user?.role)}
      allowDelete={user?.role === "admin"}
      columns={[
        { label: "Name", field: "name" },
        { label: "Type", render: (record) => [record.isCustomer && "Customer", record.isSupplier && "Supplier"].filter(Boolean).join(" / ") },
        { label: "Email", field: "email" },
        { label: "Phone", field: "phone" },
        { label: "Balance", render: (record) => Number(record.balance || 0).toFixed(2) },
        { label: "Loyalty points", field: "loyaltyPoints" },
        { label: "Loyalty card", field: "loyaltyCardNumber" },
        { label: "Discount", render: (record) => `${record.discountRate || 0}%` }
      ]}
    />
  );
}

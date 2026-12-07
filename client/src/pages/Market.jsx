import ApiTable from "../components/ApiTable";
import { useAuth } from "../context/AuthContext";

const fields = [
  { name: "name", label: "Promotion name", required: true },
  { name: "discountRate", label: "Discount (%)", type: "number", min: 0.01, max: 100, step: "0.01", required: true },
  { name: "category", label: "Category (optional)" },
  { name: "startsAt", label: "Starts at", type: "datetime-local" },
  { name: "endsAt", label: "Ends at", type: "datetime-local" },
  { name: "active", label: "Active", type: "checkbox", defaultValue: true }
];

export default function Market() {
  const { user } = useAuth();
  const canManage = ["admin", "manager"].includes(user?.role);
  return (
    <ApiTable
      title="Promotions & happy hours"
      description="Schedule category discounts. Promotions are stored for management; automatic price application can be configured later."
      endpoint="/promotions"
      fields={fields}
      canCreate={canManage}
      canEdit={canManage}
      allowDelete={canManage}
      columns={[
        { label: "Promotion", field: "name" },
        { label: "Category", field: "category" },
        { label: "Discount", render: (promotion) => `${promotion.discountRate}%` },
        { label: "Starts", render: (promotion) => promotion.startsAt ? new Date(promotion.startsAt).toLocaleString() : "—" },
        { label: "Ends", render: (promotion) => promotion.endsAt ? new Date(promotion.endsAt).toLocaleString() : "No end date" },
        { label: "Active", render: (promotion) => promotion.active ? "Yes" : "No" }
      ]}
    />
  );
}

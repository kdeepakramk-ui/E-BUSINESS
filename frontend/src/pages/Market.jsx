import ModulePage from "./ModulePage";

export default function Market() {
  return <ModulePage
    title="Market"
    description="Manage your marketplace and business opportunities."
    columns={["PRODUCT", "CATEGORY", "PRICE", "AVAILABILITY"]}
  />;
}
import ModulePage from "./ModulePage";

export default function Sales() {
  return <ModulePage
    title="Sales Management"
    description="Monitor your sales and revenue."
    columns={["SALE ID", "CUSTOMER", "DATE", "AMOUNT", "STATUS"]}
  />;
}
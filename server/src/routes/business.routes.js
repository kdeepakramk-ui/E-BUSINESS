const express = require("express");
const { ObjectId } = require("mongodb");
const { requireAuth, requireRole } = require("../middleware/auth");
const { getCollection } = require("../database/mongodb");
const billing = require("../services/billing.service");
const operations = require("../services/operations.service");
const users = require("../services/users.service");

const router = express.Router();
const manager = requireRole("admin", "manager");
const admin = requireRole("admin");
const asyncRoute = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};
const serializeBackupValue = (value) => {
  if (value instanceof ObjectId) return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(serializeBackupValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, serializeBackupValue(item)]));
  }
  return value;
};

router.use(requireAuth);

router.get("/parties", asyncRoute(async (req, res) => {
  const type = req.query.type || "all";
  if (req.user.role === "cashier" && type !== "customer") {
    return res.status(403).json({ error: "Cashiers can only access customer records." });
  }
  return res.json(await operations.listParties(type));
}));
router.post("/parties", manager, asyncRoute(async (req, res) => {
  res.status(201).json(await operations.saveParty(req.body));
}));
router.put("/parties/:id", manager, asyncRoute(async (req, res) => {
  res.json(await operations.saveParty(req.body, req.params.id));
}));
router.delete("/parties/:id", admin, asyncRoute(async (req, res) => {
  if (!await operations.deleteParty(req.params.id)) return res.status(404).json({ error: "Record not found." });
  return res.json({ message: "Record deleted." });
}));

router.get("/purchases", manager, asyncRoute(async (_req, res) => {
  res.json(await operations.listPurchases());
}));
router.post("/purchases", manager, asyncRoute(async (req, res) => {
  res.status(201).json(await operations.createPurchase(req.body, req.user));
}));

router.get("/inventory/movements", manager, asyncRoute(async (req, res) => {
  res.json(await operations.listMovements(req.query.productId));
}));
router.post("/inventory/adjustments", manager, asyncRoute(async (req, res) => {
  res.status(201).json(await operations.adjustStock(req.body, req.user));
}));
router.post("/inventory/counts", manager, asyncRoute(async (req, res) => {
  res.status(201).json(await operations.createInventoryCount(req.body, req.user));
}));

router.get("/billing/held", asyncRoute(async (req, res) => {
  res.json(await billing.listHeldOrders(req.user));
}));
router.post("/billing/held", asyncRoute(async (req, res) => {
  res.status(201).json(await billing.createHeldOrder(req.body, req.user));
}));
router.delete("/billing/held/:id", asyncRoute(async (req, res) => {
  if (!await billing.deleteHeldOrder(req.params.id, req.user)) return res.status(404).json({ error: "Held order not found." });
  return res.json({ message: "Held order deleted." });
}));
router.post("/billing/held/:id/checkout", asyncRoute(async (req, res) => {
  if (req.body?.taxExempt && req.user.role === "cashier") {
    return res.status(403).json({ error: "Only a manager can approve tax-exempt sales." });
  }
  if (req.body?.allowCredit && req.user.role === "cashier") {
    return res.status(403).json({ error: "Only a manager can approve credit sales." });
  }
  if (Number(req.body?.discountAmount || 0) > 0 && req.user.role === "cashier") {
    return res.status(403).json({ error: "Only a manager can apply a manual discount." });
  }
  return res.status(201).json(await billing.checkoutHeldOrder(req.params.id, req.body, req.user));
}));
router.post("/billing/:id/refunds", manager, asyncRoute(async (req, res) => {
  res.status(201).json(await billing.refundInvoice(req.params.id, req.body, req.user));
}));
router.post("/billing/credit-payments", asyncRoute(async (req, res) => {
  res.status(201).json(await billing.createCreditPayment(req.body, req.user));
}));
router.post("/billing/quotations", manager, asyncRoute(async (req, res) => {
  res.status(201).json(await billing.createQuotation(req.body, req.user));
}));
router.get("/documents", manager, asyncRoute(async (_req, res) => {
  res.json(await billing.listDocuments());
}));

router.get("/promotions", asyncRoute(async (_req, res) => {
  res.json(await operations.listPromotions());
}));
router.post("/promotions", manager, asyncRoute(async (req, res) => {
  res.status(201).json(await operations.createPromotion(req.body));
}));
router.put("/promotions/:id", manager, asyncRoute(async (req, res) => {
  res.json(await operations.createPromotion(req.body, req.params.id));
}));
router.delete("/promotions/:id", manager, asyncRoute(async (req, res) => {
  if (!await operations.deletePromotion(req.params.id)) return res.status(404).json({ error: "Promotion not found." });
  return res.json({ message: "Promotion deleted." });
}));

router.get("/reports", manager, asyncRoute(async (req, res) => {
  res.json(await operations.getReports(req.query.from, req.query.to));
}));
router.get("/dashboard", asyncRoute(async (_req, res) => {
  res.json(await operations.getDashboardSummary());
}));
router.get("/cash-close", asyncRoute(async (req, res) => {
  res.json(await operations.getCashSummary(req.query.date, req.user));
}));
router.post("/cash-close", asyncRoute(async (req, res) => {
  res.status(201).json(await operations.closeCashRegister(req.body, req.user));
}));
router.get("/settings", asyncRoute(async (_req, res) => {
  res.json(await operations.getSettings());
}));
router.put("/settings", admin, asyncRoute(async (req, res) => {
  res.json(await operations.saveSettings(req.body));
}));

router.get("/team", admin, asyncRoute(async (_req, res) => {
  res.json(await users.listUsers());
}));
router.post("/team", admin, asyncRoute(async (req, res) => {
  res.status(201).json(await users.createUser(req.body));
}));
router.put("/team/:id", admin, asyncRoute(async (req, res) => {
  res.json(await users.updateUser(req.params.id, req.body));
}));
router.delete("/team/:id", admin, asyncRoute(async (req, res) => {
  if (!await users.deleteUser(req.params.id)) return res.status(404).json({ error: "User not found." });
  return res.json({ message: "User deleted." });
}));

router.get("/backup", admin, asyncRoute(async (_req, res) => {
  const collections = [
    "products", "invoices", "heldOrders", "parties", "purchases", "stockMovements",
    "inventoryCounts", "documents", "refunds", "creditPayments", "promotions", "settings", "cashClosings"
  ];
  const backup = {};
  for (const name of collections) {
    const records = await getCollection(name).find({}).toArray();
    backup[name] = records.map(serializeBackupValue);
  }
  res.setHeader("Content-Disposition", `attachment; filename="e-business-backup-${new Date().toISOString().slice(0, 10)}.json"`);
  res.type("application/json").send(JSON.stringify(backup, null, 2));
}));

module.exports = router;

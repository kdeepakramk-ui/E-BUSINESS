const { ObjectId } = require("mongodb");
const { getCollection, startSession } = require("../database/mongodb");
const HttpError = require("./http-error");

const money = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
const DEFAULT_SETTINGS = {
  businessName: "My Business",
  address: "",
  phone: "",
  email: "",
  timeZone: "Asia/Kolkata",
  vatRate: 0,
  paymentMethods: ["Cash", "Card", "Bank transfer"],
  voidReasons: ["Entry error", "Customer changed mind"],
  terminalName: "Register 1",
  receiptHeader: "",
  receiptFooter: "Thank you for your business",
  receiptLogoUrl: ""
};

function text(value, field, max = 150) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
    throw new HttpError(400, `${field} is required and must be at most ${max} characters.`);
  }
  if (settings.timeZone) {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: settings.timeZone });
    } catch {
      throw new HttpError(400, "timeZone must be a valid IANA timezone, such as Asia/Kolkata.");
    }
  }
  return value.trim();
}

function publicValue(value) {
  if (value instanceof ObjectId) return value.toString();
  if (Array.isArray(value)) return value.map(publicValue);
  if (value && typeof value === "object" && !(value instanceof Date)) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, publicValue(item)]));
  }
  return value;
}

function publicRecord(record) {
  if (!record) return record;
  return publicValue(record);
}

async function transaction(work) {
  const session = startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

async function listParties(kind) {
  if (!["customer", "supplier", "all"].includes(kind)) {
    throw new HttpError(400, "Party type must be customer, supplier, or all.");
  }
  const filter = kind === "all" ? {} : { [kind === "customer" ? "isCustomer" : "isSupplier"]: true };
  const parties = await getCollection("parties").find(filter).sort({ name: 1 }).toArray();
  return parties.map(publicRecord);
}

async function saveParty(body, partyId) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError(400, "A customer or supplier record is required.");
  }
  const name = text(body.name, "name");
  const isCustomer = body.isCustomer === true;
  const isSupplier = body.isSupplier === true;
  if (!isCustomer && !isSupplier) {
    throw new HttpError(400, "Select customer, supplier, or both.");
  }
  const record = {
    name,
    isCustomer,
    isSupplier,
    email: typeof body.email === "string" ? body.email.trim().slice(0, 254) : "",
    phone: typeof body.phone === "string" ? body.phone.trim().slice(0, 40) : "",
    address: typeof body.address === "string" ? body.address.trim().slice(0, 500) : "",
    loyaltyCardNumber: typeof body.loyaltyCardNumber === "string"
      ? body.loyaltyCardNumber.trim().slice(0, 60)
      : "",
    discountRate: Number.isFinite(body.discountRate) && body.discountRate >= 0 && body.discountRate <= 100
      ? body.discountRate
      : 0,
    balance: 0,
    loyaltyPoints: 0
  };
  if (partyId) {
    if (!ObjectId.isValid(partyId)) throw new HttpError(404, "Customer or supplier not found.");
    const existing = await getCollection("parties").findOne({ _id: new ObjectId(partyId) });
    if (!existing) throw new HttpError(404, "Customer or supplier not found.");
    if (Number(existing.balance || 0) > 0 && !isCustomer) {
      throw new HttpError(409, "Settle the customer balance before removing the customer flag.");
    }
    record.balance = existing.balance || 0;
    record.loyaltyPoints = existing.loyaltyPoints || 0;
    const result = await getCollection("parties").updateOne(
      { _id: existing._id },
      { $set: { ...record, updatedAt: new Date() } }
    );
    if (!result.matchedCount) throw new HttpError(404, "Customer or supplier not found.");
    return publicRecord(await getCollection("parties").findOne({ _id: existing._id }));
  }
  record.createdAt = new Date();
  const result = await getCollection("parties").insertOne(record);
  return publicRecord({ ...record, _id: result.insertedId });
}

async function deleteParty(partyId) {
  if (!ObjectId.isValid(partyId)) return false;
  const id = new ObjectId(partyId);
  const [linkedInvoice, linkedPurchase] = await Promise.all([
    getCollection("invoices").findOne({ customerId: id }),
    getCollection("purchases").findOne({ supplierId: id })
  ]);
  if (linkedInvoice || linkedPurchase) {
    throw new HttpError(409, "This record has business history and cannot be deleted.");
  }
  const result = await getCollection("parties").deleteOne({ _id: new ObjectId(partyId) });
  return result.deletedCount > 0;
}

function normalizePurchaseItems(items) {
  if (!Array.isArray(items) || items.length === 0 || items.length > 200) {
    throw new HttpError(400, "A purchase must contain between 1 and 200 items.");
  }
  return items.map((item) => {
    if (!ObjectId.isValid(item.productId) ||
        !Number.isInteger(item.quantity) || item.quantity <= 0 ||
        !Number.isFinite(item.unitCost) || item.unitCost < 0) {
      throw new HttpError(400, "Each purchase item needs a product, positive quantity, and valid cost.");
    }
    return {
      productId: new ObjectId(item.productId),
      quantity: item.quantity,
      unitCost: money(item.unitCost)
    };
  });
}

async function createPurchase(body, user) {
  if (!body || typeof body !== "object") throw new HttpError(400, "A purchase is required.");
  const items = normalizePurchaseItems(body.items);
  return publicRecord(await transaction(async (session) => {
    let supplierName = typeof body.supplierName === "string" ? body.supplierName.trim() : "";
    let supplierId;
    if (body.supplierId) {
      if (!ObjectId.isValid(body.supplierId)) throw new HttpError(400, "supplierId is invalid.");
      supplierId = new ObjectId(body.supplierId);
      const supplier = await getCollection("parties").findOne(
        { _id: supplierId, isSupplier: true },
        { session }
      );
      if (!supplier) throw new HttpError(404, "Supplier not found.");
      supplierName = supplier.name;
    }
    const purchaseItems = [];
    for (const item of items) {
      const product = await getCollection("products").findOne({ _id: item.productId }, { session });
      if (!product) throw new HttpError(404, "A purchase product was not found.");
      await getCollection("products").updateOne(
        { _id: item.productId },
        { $inc: { quantity: item.quantity }, $set: { costPrice: item.unitCost, updatedAt: new Date() } },
        { session }
      );
      await getCollection("stockMovements").insertOne({
        productId: item.productId,
        type: "purchase",
        quantityChange: item.quantity,
        reason: "Supplier purchase",
        createdBy: user.email,
        createdAt: new Date()
      }, { session });
      purchaseItems.push({ ...item, productName: product.name });
    }
    const purchase = {
      supplierId,
      supplierName: supplierName || "Unspecified supplier",
      reference: typeof body.reference === "string" ? body.reference.trim().slice(0, 80) : "",
      items: purchaseItems,
      total: money(purchaseItems.reduce((sum, item) => sum + item.quantity * item.unitCost, 0)),
      notes: typeof body.notes === "string" ? body.notes.trim().slice(0, 500) : "",
      createdBy: user.email,
      createdAt: new Date()
    };
    const result = await getCollection("purchases").insertOne(purchase, { session });
    return { ...purchase, _id: result.insertedId };
  }));
}

async function listPurchases() {
  return (await getCollection("purchases").find({}).sort({ createdAt: -1 }).toArray())
    .map(publicRecord);
}

async function listMovements(productId) {
  const filter = {};
  if (productId) {
    if (!ObjectId.isValid(productId)) throw new HttpError(400, "productId is invalid.");
    filter.productId = new ObjectId(productId);
  }
  return (await getCollection("stockMovements").find(filter).sort({ createdAt: -1 }).limit(500).toArray())
    .map(publicRecord);
}

async function adjustStock(body, user) {
  if (!body || !ObjectId.isValid(body.productId) ||
      !Number.isInteger(body.quantityChange) || body.quantityChange === 0) {
    throw new HttpError(400, "A product and non-zero whole-number quantity change are required.");
  }
  const type = body.type;
  if (!["adjustment", "loss", "damage"].includes(type)) {
    throw new HttpError(400, "Adjustment type must be adjustment, loss, or damage.");
  }
  if (["loss", "damage"].includes(type) && body.quantityChange > 0) {
    throw new HttpError(400, "Loss and damage adjustments must reduce stock.");
  }
  return publicRecord(await transaction(async (session) => {
    const productId = new ObjectId(body.productId);
    const filter = { _id: productId };
    if (body.quantityChange < 0) filter.quantity = { $gte: -body.quantityChange };
    const updated = await getCollection("products").updateOne(
      filter,
      { $inc: { quantity: body.quantityChange }, $set: { updatedAt: new Date() } },
      { session }
    );
    if (!updated.matchedCount) throw new HttpError(409, "Product not found or stock would become negative.");
    const movement = {
      productId,
      type,
      quantityChange: body.quantityChange,
      reason: text(body.reason || type, "reason", 120),
      notes: typeof body.notes === "string" ? body.notes.trim().slice(0, 500) : "",
      createdBy: user.email,
      createdAt: new Date()
    };
    const result = await getCollection("stockMovements").insertOne(movement, { session });
    return { ...movement, _id: result.insertedId };
  }));
}

async function createInventoryCount(body, user) {
  if (!body || !Array.isArray(body.items) || body.items.length === 0) {
    throw new HttpError(400, "A count must include at least one product.");
  }
  const seen = new Set();
  for (const item of body.items) {
    if (!item || typeof item !== "object" || !ObjectId.isValid(item.productId) ||
        !Number.isInteger(item.countedQuantity) || item.countedQuantity < 0) {
      throw new HttpError(400, "Each count needs a product and non-negative whole-number quantity.");
    }
    if (seen.has(item.productId)) throw new HttpError(400, "A product may appear only once in a count.");
    seen.add(item.productId);
  }
  return publicRecord(await transaction(async (session) => {
    const countedItems = [];
    for (const item of body.items) {
      const productId = new ObjectId(item.productId);
      const product = await getCollection("products").findOne({ _id: productId }, { session });
      if (!product) throw new HttpError(404, "A counted product was not found.");
      const difference = item.countedQuantity - product.quantity;
      if (difference) {
        await getCollection("products").updateOne(
          { _id: productId },
          { $set: { quantity: item.countedQuantity, updatedAt: new Date() } },
          { session }
        );
        await getCollection("stockMovements").insertOne({
          productId,
          type: "count",
          quantityChange: difference,
          reason: "Physical inventory count",
          createdBy: user.email,
          createdAt: new Date()
        }, { session });
      }
      countedItems.push({
        productId,
        productName: product.name,
        expectedQuantity: product.quantity,
        countedQuantity: item.countedQuantity,
        difference
      });
    }
    const count = { items: countedItems, createdBy: user.email, createdAt: new Date() };
    const result = await getCollection("inventoryCounts").insertOne(count, { session });
    return { ...count, _id: result.insertedId };
  }));
}

async function getSettings() {
  const settings = await getCollection("settings").findOne({ _id: "store" });
  return { ...DEFAULT_SETTINGS, ...(settings || {}), _id: "store" };
}

async function saveSettings(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError(400, "Settings are required.");
  }
  const settings = {};
  for (const field of ["businessName", "address", "phone", "email", "timeZone", "terminalName", "receiptHeader", "receiptFooter", "receiptLogoUrl"]) {
    if (body[field] !== undefined) {
      if (typeof body[field] !== "string" || body[field].length > 500 ||
          (field === "timeZone" && !body[field].trim())) {
        throw new HttpError(400, `${field} must be a string of at most 500 characters.`);
      }
      settings[field] = body[field].trim();
    }
  }
  if (body.vatRate !== undefined) {
    if (!Number.isFinite(body.vatRate) || body.vatRate < 0 || body.vatRate > 100) {
      throw new HttpError(400, "vatRate must be between 0 and 100.");
    }
    settings.vatRate = body.vatRate;
  }
  for (const field of ["paymentMethods", "voidReasons"]) {
    if (body[field] !== undefined) {
      if (!Array.isArray(body[field]) || body[field].length === 0 || body[field].length > 30 ||
          body[field].some((item) => typeof item !== "string" || !item.trim() || item.length > 60)) {
        throw new HttpError(400, `${field} must be an array of 1 to 30 short text values.`);
      }
      settings[field] = [...new Set(body[field].map((item) => item.trim()))];
    }
  }
  await getCollection("settings").updateOne(
    { _id: "store" },
    { $set: { ...settings, updatedAt: new Date() }, $setOnInsert: { createdAt: new Date() } },
    { upsert: true }
  );
  return getSettings();
}

async function listPromotions() {
  return (await getCollection("promotions").find({}).sort({ startsAt: -1 }).toArray())
    .map(publicRecord);
}

async function createPromotion(body, promotionId) {
  if (!body || typeof body !== "object") throw new HttpError(400, "A promotion is required.");
  const name = text(body.name, "name");
  const discountRate = body.discountRate;
  if (!Number.isFinite(discountRate) || discountRate <= 0 || discountRate > 100) {
    throw new HttpError(400, "discountRate must be between 0 and 100.");
  }
  const promotion = {
    name,
    discountRate,
    category: typeof body.category === "string" ? body.category.trim() : "",
    startsAt: body.startsAt ? new Date(body.startsAt) : new Date(),
    endsAt: body.endsAt ? new Date(body.endsAt) : null,
    active: body.active !== false,
    updatedAt: new Date()
  };
  if (Number.isNaN(promotion.startsAt.getTime()) ||
      (promotion.endsAt && Number.isNaN(promotion.endsAt.getTime())) ||
      (promotion.endsAt && promotion.endsAt < promotion.startsAt)) {
    throw new HttpError(400, "Promotion dates are invalid.");
  }
  if (promotionId) {
    if (!ObjectId.isValid(promotionId)) throw new HttpError(404, "Promotion not found.");
    const result = await getCollection("promotions").updateOne(
      { _id: new ObjectId(promotionId) },
      { $set: promotion }
    );
    if (!result.matchedCount) throw new HttpError(404, "Promotion not found.");
    return publicRecord(await getCollection("promotions").findOne({ _id: new ObjectId(promotionId) }));
  }
  promotion.createdAt = new Date();
  const result = await getCollection("promotions").insertOne(promotion);
  return publicRecord({ ...promotion, _id: result.insertedId });
}

async function deletePromotion(promotionId) {
  if (!ObjectId.isValid(promotionId)) return false;
  const result = await getCollection("promotions").deleteOne({ _id: new ObjectId(promotionId) });
  return result.deletedCount > 0;
}

async function getReports(from, to) {
  const storeSettings = await getCollection("settings").findOne({ _id: "store" });
  const timeZone = storeSettings?.timeZone || DEFAULT_SETTINGS.timeZone;
  const filter = {};
  if (from || to) {
    filter.createdAt = {};
    if (from) {
      filter.createdAt.$gte = dateRange(from, timeZone).start;
    }
    if (to) {
      filter.createdAt.$lt = dateRange(to, timeZone).end;
    }
    if (filter.createdAt.$gte && filter.createdAt.$lt >= filter.createdAt.$gte) {
      throw new HttpError(400, "to must be on or after from.");
    }
  }
  const [invoices, refunds, products, parties] = await Promise.all([
    getCollection("invoices").find(filter).toArray(),
    getCollection("refunds").find(filter).toArray(),
    getCollection("products").find({}).toArray(),
    getCollection("parties").find({ isCustomer: true }).toArray()
  ]);
  const salesByPayment = {};
  const salesByProduct = {};
  const salesByCategory = {};
  const salesByUser = {};
  const salesByCustomer = {};
  const taxByRate = {};
  let sales = 0;
  let tax = 0;
  let profit = 0;
  for (const invoice of invoices) {
    const discountRate = invoice.subTotal > 0
      ? Number(invoice.discountAmount || 0) / invoice.subTotal
      : 0;
    sales += invoice.total || 0;
    tax += invoice.taxTotal || 0;
    const taxRate = String(invoice.taxRate || 0);
    taxByRate[taxRate] = (taxByRate[taxRate] || 0) + (invoice.taxTotal || 0);
    salesByUser[invoice.createdBy || "unknown"] =
      (salesByUser[invoice.createdBy || "unknown"] || 0) + (invoice.total || 0);
    salesByCustomer[invoice.customerName || "Walk-in customer"] =
      (salesByCustomer[invoice.customerName || "Walk-in customer"] || 0) + (invoice.total || 0);
    for (const payment of invoice.payments || []) {
      salesByPayment[payment.method] = (salesByPayment[payment.method] || 0) + payment.amount;
    }
    for (const item of invoice.items || []) {
      const lineSales = item.quantity * item.unitPrice * (1 - discountRate);
      salesByProduct[item.productName] =
        (salesByProduct[item.productName] || 0) + lineSales;
      const category = item.category || "Uncategorized";
      salesByCategory[category] =
        (salesByCategory[category] || 0) + lineSales;
      profit += lineSales - item.quantity * (item.costPrice || 0);
    }
  }
  for (const refund of refunds) {
    sales -= refund.amount || 0;
    tax -= refund.taxTotal || 0;
    taxByRate[String(refund.taxRate || 0)] =
      (taxByRate[String(refund.taxRate || 0)] || 0) - (refund.taxTotal || 0);
    salesByUser[refund.saleCreatedBy || "unknown"] =
      (salesByUser[refund.saleCreatedBy || "unknown"] || 0) - (refund.amount || 0);
    salesByCustomer[refund.customerName || "Walk-in customer"] =
      (salesByCustomer[refund.customerName || "Walk-in customer"] || 0) -
      (refund.amount || 0);
    salesByPayment[refund.method] =
      (salesByPayment[refund.method] || 0) - (refund.amount || 0);
    for (const item of refund.items || []) {
      const netRefund = item.refundUnitAmount * item.quantity -
        (item.refundUnitTax || 0) * item.quantity;
      salesByProduct[item.productName] = (salesByProduct[item.productName] || 0) - netRefund;
      const category = item.category || "Uncategorized";
      salesByCategory[category] = (salesByCategory[category] || 0) - netRefund;
      profit -= netRefund - item.quantity * (item.costPrice || 0);
    }
  }
  const inventoryValue = products.reduce(
    (sum, product) => sum + (product.quantity || 0) * (product.costPrice ?? product.price ?? 0),
    0
  );
  const netSales = sales - tax;
  return {
    sales: money(sales),
    invoiceCount: invoices.length,
    customerCount: parties.length,
    productCount: products.length,
    tax: money(tax),
    grossProfit: money(profit),
    grossMarginPercent: netSales > 0 ? money(profit / netSales * 100) : 0,
    inventoryValue: money(inventoryValue),
    salesByPayment,
    salesByProduct,
    salesByCategory,
    taxByRate,
    salesByUser,
    salesByCustomer
  };
}

async function getDashboardSummary() {
  const setting = await getCollection("settings").findOne({ _id: "store" });
  const today = dateRange(undefined, setting?.timeZone || DEFAULT_SETTINGS.timeZone);
  const [todayInvoices, customerCount, products] = await Promise.all([
    getCollection("invoices").find({ createdAt: { $gte: today.start, $lt: today.end } }).toArray(),
    getCollection("parties").countDocuments({ isCustomer: true }),
    getCollection("products").countDocuments({})
  ]);
  return {
    todaySales: money(todayInvoices.reduce((sum, invoice) => sum + (invoice.total || 0), 0)),
    todayInvoices: todayInvoices.length,
    customers: customerCount,
    products
  };
}

function partsInTimeZone(date, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  }).formatToParts(date);
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

function timeZoneOffset(date, timeZone) {
  const parts = partsInTimeZone(date, timeZone);
  const zoneAsUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second)
  );
  return zoneAsUtc - date.getTime();
}

function localDateToUtc(day, timeZone) {
  const [year, month, date] = day.split("-").map(Number);
  const target = Date.UTC(year, month - 1, date);
  let result = new Date(target);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    result = new Date(target - timeZoneOffset(result, timeZone));
  }
  return result;
}

function dateRange(day, timeZone) {
  let localDay = day;
  if (localDay === undefined || localDay === null || localDay === "") {
    const current = partsInTimeZone(new Date(), timeZone);
    localDay = `${current.year}-${current.month}-${current.day}`;
  } else if (typeof localDay !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(localDay)) {
    throw new HttpError(400, "A valid register date is required.");
  }
  const [year, month, date] = localDay.split("-").map(Number);
  const utcDate = new Date(Date.UTC(year, month - 1, date));
  if (utcDate.getUTCFullYear() !== year ||
      utcDate.getUTCMonth() !== month - 1 ||
      utcDate.getUTCDate() !== date) {
    throw new HttpError(400, "A valid register date is required.");
  }
  const start = localDateToUtc(localDay, timeZone);
  const nextDay = new Date(utcDate);
  nextDay.setUTCDate(nextDay.getUTCDate() + 1);
  const nextKey = nextDay.toISOString().slice(0, 10);
  const end = localDateToUtc(nextKey, timeZone);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw new HttpError(400, "A valid register date is required.");
  }
  return { start, end, key: localDay };
}

async function getCashSummary(day, user) {
  const setting = await getCollection("settings").findOne({ _id: "store" });
  const range = dateRange(day, setting?.timeZone || DEFAULT_SETTINGS.timeZone);
  const terminalName = setting?.terminalName || "Register 1";
  const [invoices, refunds, closure] = await Promise.all([
    getCollection("invoices").find({
      createdBy: user.email,
      createdAt: { $gte: range.start, $lt: range.end }
    }).toArray(),
    getCollection("refunds").find({
      createdBy: user.email,
      createdAt: { $gte: range.start, $lt: range.end },
      method: { $regex: /^cash$/i }
    }).toArray(),
    getCollection("settings").findOne({ _id: "store" }),
    getCollection("cashClosings").findOne({
      businessDate: range.key,
      createdBy: user.email,
      terminalName
    })
  ]);
  const cashReceived = invoices.reduce((sum, invoice) => sum + (invoice.payments || [])
    .filter((payment) => /^cash$/i.test(payment.method))
    .reduce((paymentSum, payment) => paymentSum + payment.amount, 0), 0);
  const cashRefunded = refunds.reduce((sum, refund) => sum + refund.amount, 0);
  return {
    businessDate: range.key,
    terminalName,
    cashReceived: money(cashReceived),
    cashRefunded: money(cashRefunded),
    expectedCash: money(cashReceived - cashRefunded),
    invoiceCount: invoices.length,
    closure: publicRecord(closure)
  };
}

async function closeCashRegister(body, user) {
  if (!body || !Number.isFinite(body.declaredCash) || body.declaredCash < 0) {
    throw new HttpError(400, "declaredCash must be a non-negative amount.");
  }
  const summary = await getCashSummary(body.businessDate, user);
  if (summary.closure) throw new HttpError(409, "This register has already been closed for the selected date.");
  const record = {
    businessDate: summary.businessDate,
    terminalName: summary.terminalName,
    createdBy: user.email,
    cashReceived: summary.cashReceived,
    cashRefunded: summary.cashRefunded,
    expectedCash: summary.expectedCash,
    declaredCash: money(body.declaredCash),
    variance: money(body.declaredCash - summary.expectedCash),
    invoiceCount: summary.invoiceCount,
    closedAt: new Date()
  };
  try {
    const result = await getCollection("cashClosings").insertOne(record);
    return publicRecord({ ...record, _id: result.insertedId });
  } catch (error) {
    if (error.code === 11000) throw new HttpError(409, "This register has already been closed for the selected date.");
    throw error;
  }
}

async function ensureIndexes() {
  await Promise.all([
    getCollection("stockMovements").createIndex({ productId: 1, createdAt: -1 }),
    getCollection("inventoryCounts").createIndex({ createdAt: -1 }),
    getCollection("promotions").createIndex({ active: 1, startsAt: 1, endsAt: 1 }),
    getCollection("documents").createIndex({ type: 1, createdAt: -1 }),
    getCollection("cashClosings").createIndex(
      { businessDate: 1, createdBy: 1, terminalName: 1 },
      { unique: true }
    )
  ]);
}

module.exports = {
  adjustStock,
  createInventoryCount,
  closeCashRegister,
  createPromotion,
  createPurchase,
  deleteParty,
  deletePromotion,
  getDashboardSummary,
  getCashSummary,
  ensureIndexes,
  getReports,
  getSettings,
  listMovements,
  listParties,
  listPromotions,
  listPurchases,
  saveParty,
  saveSettings
};

const { ObjectId } = require("mongodb");
const { getCollection, startSession } = require("../database/mongodb");
const HttpError = require("./http-error");

const money = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

function requiredText(value, field, maxLength) {
  if (typeof value !== "string") throw new HttpError(400, `${field} must be a string.`);
  const text = value.trim();
  if (!text || text.length > maxLength) {
    throw new HttpError(400, `${field} must be between 1 and ${maxLength} characters.`);
  }
  return text;
}

function validateItems(items) {
  if (!Array.isArray(items) || items.length === 0 || items.length > 200) {
    throw new HttpError(400, "A document must contain between 1 and 200 items.");
  }
  return items.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new HttpError(400, "A document item is invalid.");
    }
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      throw new HttpError(400, "Item quantity must be a positive whole number.");
    }
    if (!Number.isFinite(item.unitPrice) || item.unitPrice < 0) {
      throw new HttpError(400, "Item unitPrice must be a finite non-negative number.");
    }
    const line = {
      productName: requiredText(item.productName, "productName", 150),
      quantity: item.quantity,
      unitPrice: money(item.unitPrice),
      costPrice: Number.isFinite(item.costPrice) && item.costPrice >= 0
        ? money(item.costPrice)
        : 0
    };
    if (item.productId) {
      if (!ObjectId.isValid(item.productId)) throw new HttpError(400, "An item productId is invalid.");
      line.productId = new ObjectId(item.productId);
    }
    return line;
  });
}

function validateVoids(items) {
  if (items === undefined) return [];
  if (!Array.isArray(items) || items.length > 200) {
    throw new HttpError(400, "voidedItems must be an array of at most 200 items.");
  }
  return items.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item) ||
        !Number.isInteger(item.quantity) || item.quantity <= 0) {
      throw new HttpError(400, "Voided item quantity must be a positive whole number.");
    }
    return {
      productName: requiredText(item.productName, "voided productName", 150),
      quantity: item.quantity,
      reason: requiredText(item.reason, "void reason", 120),
      createdAt: new Date()
    };
  });
}

function toPublic(record) {
  if (!record) return record;
  return {
    ...record,
    ...(record._id ? { _id: record._id.toString() } : {}),
    items: record.items?.map((item) => ({
      ...item,
      productId: item.productId?.toString()
    }))
  };
}

async function saveInvoice(body, user, session) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError(400, "An invoice object is required.");
  }
  const items = validateItems(body.items);
  if (items.some((item) => !item.productId)) {
    throw new HttpError(400, "Every sale item must reference an inventory product.");
  }
  const now = new Date();
  const activePromotions = await getCollection("promotions").find({
    active: true,
    startsAt: { $lte: now },
    $or: [{ endsAt: null }, { endsAt: { $gte: now } }]
  }, { session }).toArray();
  for (const item of items) {
    if (!item.productId) continue;
    const product = await getCollection("products").findOne({ _id: item.productId }, { session });
    if (!product) throw new HttpError(404, "A sale product was not found.");
    const promotion = activePromotions
      .filter((entry) => !entry.category || entry.category === product.category)
      .sort((left, right) => right.discountRate - left.discountRate)[0];
    const discountRate = promotion?.discountRate || 0;
    item.productName = product.name;
    item.category = product.category || "Uncategorized";
    item.costPrice = product.costPrice ?? 0;
    item.baseUnitPrice = product.price;
    item.promotionName = promotion?.name;
    item.unitPrice = money(product.price * (1 - discountRate / 100));
  }
  const subTotal = money(items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0));
  const manualDiscount = body.discountAmount === undefined ? 0 : body.discountAmount;
  if (!Number.isFinite(manualDiscount) || manualDiscount < 0 || manualDiscount > subTotal) {
    throw new HttpError(400, "discountAmount must be between 0 and the subtotal.");
  }
  let customerId;
  let customer;
  if (body.customerId) {
    if (!ObjectId.isValid(body.customerId)) throw new HttpError(400, "customerId is invalid.");
    customerId = new ObjectId(body.customerId);
    customer = await getCollection("parties").findOne(
      { _id: customerId, isCustomer: true },
      { session }
    );
    if (!customer) throw new HttpError(404, "Customer not found.");
  }
  const customerDiscountAmount = money(subTotal * Number(customer?.discountRate || 0) / 100);
  const discountAmount = money(manualDiscount + customerDiscountAmount);
  if (discountAmount > subTotal) {
    throw new HttpError(400, "Combined discounts cannot exceed the subtotal.");
  }
  const storeSettings = await getCollection("settings").findOne({ _id: "store" }, { session });
  const taxRate = body.taxExempt ? 0 : Number(storeSettings?.vatRate || 0);
  const taxableAmount = money(subTotal - discountAmount);
  const taxTotal = money(taxableAmount * taxRate / 100);
  const total = money(taxableAmount + taxTotal);
  const payments = body.payments === undefined ? [] : body.payments;

  if (!Array.isArray(payments) || payments.length > 10) {
    throw new HttpError(400, "payments must contain at most 10 tenders.");
  }
  const normalizedPayments = payments.map((payment) => {
    if (!payment || typeof payment.method !== "string" ||
        !Number.isFinite(payment.amount) || payment.amount <= 0) {
      throw new HttpError(400, "Each payment must have a method and a positive amount.");
    }
    return {
      method: requiredText(payment.method, "payment method", 60),
      amount: money(payment.amount)
    };
  });
  const paidAmount = money(normalizedPayments.reduce((sum, payment) => sum + payment.amount, 0));
  if (paidAmount > total) throw new HttpError(400, "Payments cannot exceed the invoice total.");
  if (!body.allowCredit && paidAmount < total) {
    throw new HttpError(400, "The invoice must be paid in full or marked as a credit sale.");
  }

  const customerName = body.customerName
    ? requiredText(body.customerName, "customerName", 150)
    : "Walk-in customer";
  const customerPhone = typeof body.customerPhone === "string" ? body.customerPhone.trim() : "";
  if (customerPhone.length > 30) throw new HttpError(400, "customerPhone is too long.");
  const invoiceItems = items.map((item) => ({
    ...item,
    lineTotal: money(item.quantity * item.unitPrice)
  }));
  const stockTotals = new Map();
  for (const item of invoiceItems) {
    if (item.productId) {
      const key = item.productId.toString();
      stockTotals.set(key, (stockTotals.get(key) || 0) + item.quantity);
    }
  }
  for (const [productId, quantity] of stockTotals) {
    const result = await getCollection("products").updateOne(
      { _id: new ObjectId(productId), quantity: { $gte: quantity } },
      { $inc: { quantity: -quantity }, $set: { updatedAt: new Date() } },
      { session }
    );
    if (!result.matchedCount) {
      throw new HttpError(409, "A product is unavailable or has insufficient stock.");
    }
    await getCollection("stockMovements").insertOne({
      productId: new ObjectId(productId),
      type: "sale",
      quantityChange: -quantity,
      reason: "Sale",
      createdBy: user.email,
      createdAt: new Date()
    }, { session });
  }

  const invoice = {
    customerId,
    customerName,
    customerPhone,
    items: invoiceItems,
    subTotal,
    discountAmount: money(discountAmount),
    customerDiscountAmount,
    taxRate,
    taxTotal,
    total,
    payments: normalizedPayments,
    voidedItems: validateVoids(body.voidedItems),
    paidAmount,
    balanceDue: money(total - paidAmount),
    status: paidAmount >= total ? "paid" : paidAmount > 0 ? "partial" : "credit",
    taxExempt: Boolean(body.taxExempt),
    createdBy: user.email,
    createdAt: new Date(),
    refundedTotal: 0
  };
  const result = await getCollection("invoices").insertOne(invoice, { session });
  invoice._id = result.insertedId;

  if (customerId && invoice.balanceDue > 0) {
    await getCollection("parties").updateOne(
      { _id: customerId },
      { $inc: { balance: invoice.balanceDue }, $set: { updatedAt: new Date() } },
      { session }
    );
  }
  if (customerId && total > 0) {
    await getCollection("parties").updateOne(
      { _id: customerId },
      { $inc: { loyaltyPoints: Math.floor(total / 100) } },
      { session }
    );
  }
  return invoice;
}

async function inTransaction(work) {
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

async function createInvoice(body, user) {
  return toPublic(await inTransaction((session) => saveInvoice(body, user, session)));
}

async function listInvoices() {
  const invoices = await getCollection("invoices").find({}).sort({ createdAt: -1 }).toArray();
  return invoices.map(toPublic);
}

async function createHeldOrder(body, user) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError(400, "An order object is required.");
  }
  const items = validateItems(body.items);
  if (items.some((item) => !item.productId)) {
    throw new HttpError(400, "Every held order item must reference an inventory product.");
  }
  const subTotal = items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
  const discountAmount = body.discountAmount === undefined ? 0 : body.discountAmount;
  if (!Number.isFinite(discountAmount) || discountAmount < 0 || discountAmount > subTotal) {
    throw new HttpError(400, "discountAmount must be between 0 and the subtotal.");
  }
  if (discountAmount > 0 && user.role === "cashier") {
    throw new HttpError(403, "Only a manager can apply a manual discount.");
  }
  let customerId;
  if (body.customerId) {
    if (!ObjectId.isValid(body.customerId)) throw new HttpError(400, "customerId is invalid.");
    customerId = new ObjectId(body.customerId);
    const customer = await getCollection("parties").findOne({ _id: customerId, isCustomer: true });
    if (!customer) throw new HttpError(404, "Customer not found.");
  }
  const hold = {
    customerId,
    customerName: typeof body.customerName === "string" && body.customerName.trim()
      ? body.customerName.trim().slice(0, 150)
      : "Walk-in customer",
    items,
    voidedItems: validateVoids(body.voidedItems),
    discountAmount,
    status: "held",
    createdBy: user.email,
    createdAt: new Date()
  };
  const result = await getCollection("heldOrders").insertOne(hold);
  return toPublic({ ...hold, _id: result.insertedId });
}

async function updateHeldOrder(orderId, body, user) {
  if (!ObjectId.isValid(orderId)) throw new HttpError(404, "Held order not found.");
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError(400, "An order object is required.");
  }
  const items = validateItems(body.items);
  if (items.some((item) => !item.productId)) {
    throw new HttpError(400, "Every held order item must reference an inventory product.");
  }
  const subTotal = items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
  const discountAmount = body.discountAmount === undefined ? 0 : body.discountAmount;
  if (!Number.isFinite(discountAmount) || discountAmount < 0 || discountAmount > subTotal) {
    throw new HttpError(400, "discountAmount must be between 0 and the subtotal.");
  }
  if (discountAmount > 0 && user.role === "cashier") {
    throw new HttpError(403, "Only a manager can apply a manual discount.");
  }
  let customerId;
  if (body.customerId) {
    if (!ObjectId.isValid(body.customerId)) throw new HttpError(400, "customerId is invalid.");
    customerId = new ObjectId(body.customerId);
    const customer = await getCollection("parties").findOne({ _id: customerId, isCustomer: true });
    if (!customer) throw new HttpError(404, "Customer not found.");
  }
  const filter = { _id: new ObjectId(orderId), status: "held" };
  if (user.role === "cashier") filter.createdBy = user.email;
  const result = await getCollection("heldOrders").updateOne(
    filter,
    {
      $set: {
        customerId,
        customerName: typeof body.customerName === "string" && body.customerName.trim()
          ? body.customerName.trim().slice(0, 150)
          : "Walk-in customer",
        items,
        voidedItems: validateVoids(body.voidedItems),
        discountAmount,
        updatedAt: new Date()
      }
    }
  );
  if (!result.matchedCount) throw new HttpError(404, "Held order not found.");
  return toPublic(await getCollection("heldOrders").findOne({ _id: new ObjectId(orderId) }));
}

async function listHeldOrders(user) {
  const filter = { status: "held" };
  if (user.role === "cashier") filter.createdBy = user.email;
  const orders = await getCollection("heldOrders")
    .find(filter)
    .sort({ createdAt: -1 })
    .toArray();
  return orders.map(toPublic);
}

async function deleteHeldOrder(orderId, user) {
  if (!ObjectId.isValid(orderId)) return false;
  const filter = {
    _id: new ObjectId(orderId),
    status: "held"
  };
  if (user.role === "cashier") filter.createdBy = user.email;
  const result = await getCollection("heldOrders").deleteOne(filter);
  return result.deletedCount > 0;
}

async function checkoutHeldOrder(orderId, body, user) {
  if (!ObjectId.isValid(orderId)) throw new HttpError(404, "Held order not found.");
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError(400, "Checkout details are required.");
  }
  return toPublic(await inTransaction(async (session) => {
    const filter = { _id: new ObjectId(orderId), status: "held" };
    if (user.role === "cashier") filter.createdBy = user.email;
    const held = await getCollection("heldOrders").findOne(
      filter,
      { session }
    );
    if (!held) throw new HttpError(404, "Held order not found.");
    if (held.discountAmount > 0 && user.role === "cashier") {
      throw new HttpError(403, "Only a manager can check out an order with a manual discount.");
    }
    const invoice = await saveInvoice({
      ...body,
      customerId: body.customerId || held.customerId?.toString(),
      customerName: body.customerName || held.customerName,
      items: held.items.map((item) => ({
        ...item,
        productId: item.productId?.toString()
      })),
      voidedItems: held.voidedItems || [],
      discountAmount: body.discountAmount ?? held.discountAmount
    }, user, session);
    await getCollection("heldOrders").deleteOne({ _id: held._id }, { session });
    return invoice;
  }));
}

async function refundInvoice(invoiceId, body, user) {
  if (!ObjectId.isValid(invoiceId)) throw new HttpError(404, "Invoice not found.");
  if (!body || !Array.isArray(body.items) || body.items.length === 0) {
    throw new HttpError(400, "At least one returned item is required.");
  }
  return toPublic(await inTransaction(async (session) => {
    const invoice = await getCollection("invoices").findOne(
      { _id: new ObjectId(invoiceId) },
      { session }
    );
    if (!invoice) throw new HttpError(404, "Invoice not found.");
    const refunded = invoice.refundedItems || [];
    const returnedInRequest = new Map();
    let refundTotal = 0;
    let refundTaxTotal = 0;
    const refundItems = [];
    for (const request of body.items) {
      if (!ObjectId.isValid(request.productId) ||
          !Number.isInteger(request.quantity) || request.quantity <= 0) {
        throw new HttpError(400, "Each return needs a product and positive whole quantity.");
      }
      const productId = new ObjectId(request.productId);
      const sold = invoice.items.find((item) => item.productId?.equals(productId));
      const previouslyReturned = refunded
        .filter((item) => item.productId.equals(productId))
        .reduce((sum, item) => sum + item.quantity, 0);
      const requestedBefore = returnedInRequest.get(productId.toString()) || 0;
      if (!sold || sold.quantity - previouslyReturned - requestedBefore < request.quantity) {
        throw new HttpError(409, "Return quantity exceeds the unreturned quantity sold.");
      }
      returnedInRequest.set(productId.toString(), requestedBefore + request.quantity);
      const invoiceDiscountRate = invoice.subTotal > 0
        ? Number(invoice.discountAmount || 0) / invoice.subTotal
        : 0;
      const refundUnitAmount = money(
        sold.unitPrice *
        (1 - invoiceDiscountRate) *
        (1 + Number(invoice.taxRate || 0) / 100)
      );
      refundTotal += refundUnitAmount * request.quantity;
      const refundUnitTax = money(
        refundUnitAmount - sold.unitPrice * (1 - invoiceDiscountRate)
      );
      refundTaxTotal += refundUnitTax * request.quantity;
      refundItems.push({
        productId,
        quantity: request.quantity,
        productName: sold.productName,
        category: sold.category || "Uncategorized",
        costPrice: sold.costPrice || 0,
        refundUnitAmount,
        refundUnitTax
      });
      await getCollection("products").updateOne(
        { _id: productId },
        { $inc: { quantity: request.quantity }, $set: { updatedAt: new Date() } },
        { session }
      );
      await getCollection("stockMovements").insertOne({
        productId,
        type: "return",
        quantityChange: request.quantity,
        reason: `Return for invoice ${invoiceId}`,
        createdBy: user.email,
        createdAt: new Date()
      }, { session });
    }
    refundTotal = money(refundTotal);
    await getCollection("refunds").insertOne({
      invoiceId: invoice._id,
      items: refundItems,
      amount: refundTotal,
      taxTotal: money(refundTaxTotal),
      taxRate: invoice.taxRate || 0,
      customerName: invoice.customerName,
      saleCreatedBy: invoice.createdBy,
      method: requiredText(body.method || "cash", "refund method", 60),
      reason: typeof body.reason === "string" ? body.reason.trim().slice(0, 250) : "",
      createdBy: user.email,
      createdAt: new Date()
    }, { session });
    const creditReduction = Math.min(Number(invoice.balanceDue || 0), refundTotal);
    const refundedTotal = money(Number(invoice.refundedTotal || 0) + refundTotal);
    await getCollection("invoices").updateOne(
      { _id: invoice._id },
      {
        $push: { refundedItems: { $each: refundItems } },
        $inc: { refundedTotal: refundTotal, balanceDue: -creditReduction },
        $set: { status: refundedTotal >= invoice.total ? "refunded" : "partially-refunded" }
      },
      { session }
    );
    if (invoice.customerId && creditReduction > 0) {
      await getCollection("parties").updateOne(
        { _id: invoice.customerId },
        { $inc: { balance: -creditReduction } },
        { session }
      );
    }
    return { invoiceId, amount: refundTotal, items: refundItems };
  }));
}

async function createCreditPayment(body, user) {
  if (!body || !ObjectId.isValid(body.customerId) ||
      !Number.isFinite(body.amount) || body.amount <= 0) {
    throw new HttpError(400, "A customer and positive payment amount are required.");
  }
  return toPublic(await inTransaction(async (session) => {
    const customerId = new ObjectId(body.customerId);
    const customer = await getCollection("parties").findOne(
      { _id: customerId, isCustomer: true },
      { session }
    );
    if (!customer || body.amount > Number(customer.balance || 0)) {
      throw new HttpError(400, "Payment exceeds the customer's outstanding balance.");
    }
    const payment = {
      customerId,
      amount: money(body.amount),
      method: requiredText(body.method || "cash", "payment method", 60),
      createdBy: user.email,
      createdAt: new Date()
    };
    const result = await getCollection("creditPayments").insertOne(payment, { session });
    await getCollection("parties").updateOne(
      { _id: customerId },
      { $inc: { balance: -payment.amount }, $set: { updatedAt: new Date() } },
      { session }
    );
    let remaining = payment.amount;
    const openInvoices = await getCollection("invoices")
      .find({ customerId, balanceDue: { $gt: 0 } }, { session })
      .sort({ createdAt: 1 })
      .toArray();
    for (const invoice of openInvoices) {
      if (remaining <= 0) break;
      const applied = money(Math.min(remaining, invoice.balanceDue));
      const balanceDue = money(invoice.balanceDue - applied);
      await getCollection("invoices").updateOne(
        { _id: invoice._id },
        {
          $inc: { balanceDue: -applied, paidAmount: applied },
          $push: { payments: { method: payment.method, amount: applied, date: payment.createdAt } },
          $set: { status: balanceDue === 0 ? "paid" : "partial" }
        },
        { session }
      );
      remaining = money(remaining - applied);
    }
    return { ...payment, _id: result.insertedId };
  }));
}

async function createQuotation(body, user) {
  if (!body || typeof body !== "object") throw new HttpError(400, "A quotation is required.");
  const items = validateItems(body.items);
  const total = money(items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0));
  const document = {
    type: "quotation",
    customerName: requiredText(body.customerName, "customerName", 150),
    items,
    total,
    status: "open",
    createdBy: user.email,
    createdAt: new Date()
  };
  const result = await getCollection("documents").insertOne(document);
  return toPublic({ ...document, _id: result.insertedId });
}

async function listDocuments() {
  const [quotations, invoices, purchases, refunds, creditPayments] = await Promise.all([
    getCollection("documents").find({}).sort({ createdAt: -1 }).toArray(),
    getCollection("invoices").find({}).sort({ createdAt: -1 }).toArray(),
    getCollection("purchases").find({}).sort({ createdAt: -1 }).toArray(),
    getCollection("refunds").find({}).sort({ createdAt: -1 }).toArray(),
    getCollection("creditPayments").find({}).sort({ createdAt: -1 }).toArray()
  ]);
  return [
    ...quotations.map(toPublic),
    ...invoices.map((invoice) => ({ ...toPublic(invoice), type: "invoice" })),
    ...purchases.map((purchase) => ({ ...toPublic(purchase), type: "purchase" })),
    ...refunds.map((refund) => ({ ...toPublic(refund), type: "refund" })),
    ...creditPayments.map((payment) => ({ ...toPublic(payment), type: "credit-payment" }))
  ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

async function ensureIndexes() {
  await Promise.all([
    getCollection("invoices").createIndex({ createdAt: -1 }),
    getCollection("heldOrders").createIndex({ status: 1, createdAt: -1 }),
    getCollection("refunds").createIndex({ invoiceId: 1, createdAt: -1 }),
    getCollection("purchases").createIndex({ createdAt: -1 }),
    getCollection("parties").createIndex({ name: 1 })
  ]);
}

module.exports = {
  checkoutHeldOrder,
  createCreditPayment,
  createHeldOrder,
  createInvoice,
  createQuotation,
  deleteHeldOrder,
  ensureIndexes,
  listDocuments,
  listHeldOrders,
  listInvoices,
  refundInvoice,
  updateHeldOrder
};
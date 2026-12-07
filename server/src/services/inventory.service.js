const { ObjectId } = require("mongodb");
const { getCollection, startSession } = require("../database/mongodb");
const HttpError = require("./http-error");

const PRODUCT_FIELDS = new Set([
  "name",
  "sku",
  "quantity",
  "price",
  "costPrice",
  "category",
  "parentCategory",
  "barcodes",
  "unit",
  "imageUrl"
]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function requiredText(value, field, maxLength) {
  if (typeof value !== "string") throw new HttpError(400, `${field} must be a string.`);
  const text = value.trim();
  if (!text || text.length > maxLength) {
    throw new HttpError(400, `${field} must be between 1 and ${maxLength} characters.`);
  }
  return text;
}

function nonNegativeNumber(value, field, integer = false) {
  if (!Number.isFinite(value) || value < 0 || (integer && !Number.isInteger(value))) {
    const type = integer ? "non-negative whole number" : "finite non-negative number";
    throw new HttpError(400, `${field} must be a ${type}.`);
  }
  return value;
}

function toPublicProduct(product) {
  return { ...product, _id: product._id.toString() };
}

function normalizeProduct(body, partial = false) {
  if (!isRecord(body)) throw new HttpError(400, "A product object is required.");
  for (const field of Object.keys(body)) {
    if (!PRODUCT_FIELDS.has(field)) {
      throw new HttpError(400, `Unknown product field: ${field}.`);
    }
  }

  const fields = partial
    ? Object.keys(body)
    : [...new Set(["name", "sku", "quantity", "price", ...Object.keys(body)])];
  const product = {};
  for (const field of fields) {
    if (body[field] === undefined) {
      if (!partial) throw new HttpError(400, `${field} is required.`);
      continue;
    }
    if (field === "name") product.name = requiredText(body.name, "name", 150);
    if (field === "sku") product.sku = requiredText(body.sku, "sku", 80);
    if (field === "quantity") product.quantity = nonNegativeNumber(body.quantity, "quantity", true);
    if (field === "price") product.price = nonNegativeNumber(body.price, "price");
    if (field === "costPrice") product.costPrice = nonNegativeNumber(body.costPrice, "costPrice");
    if (field === "category" || field === "parentCategory") {
      product[field] = body[field] === "" ? "" : requiredText(body[field], field, 100);
    }
    if (field === "unit") product.unit = body.unit === "" ? "each" : requiredText(body.unit, "unit", 30);
    if (field === "imageUrl") {
      if (typeof body.imageUrl !== "string" || body.imageUrl.length > 2000) {
        throw new HttpError(400, "imageUrl must be a URL string of at most 2000 characters.");
      }
      product.imageUrl = body.imageUrl.trim();
    }
    if (field === "barcodes") {
      if (!Array.isArray(body.barcodes) || body.barcodes.length > 20) {
        throw new HttpError(400, "barcodes must be an array containing at most 20 values.");
      }
      const barcodes = body.barcodes.map((barcode) => requiredText(barcode, "barcode", 80));
      if (new Set(barcodes).size !== barcodes.length) {
        throw new HttpError(400, "A product cannot contain duplicate barcodes.");
      }
      product.barcodes = barcodes;
    }
  }
  if (!partial) {
    product.category = product.category || "Uncategorized";
    product.parentCategory = product.parentCategory || "";
    product.barcodes = product.barcodes || [];
    product.unit = product.unit || "each";
    product.imageUrl = product.imageUrl || "";
    product.costPrice = product.costPrice ?? product.price;
  }
  return product;
}

function mapDuplicateSku(error) {
  if (error.code === 11000) {
    if (error.keyPattern?.barcodes) {
      throw new HttpError(409, "A product with one of these barcodes already exists.");
    }
    throw new HttpError(409, "A product with this SKU already exists.");
  }
  throw error;
}

async function listProducts() {
  const products = await getCollection("products")
    .find({})
    .sort({ createdAt: -1 })
    .toArray();
  return products.map(toPublicProduct);
}

async function getProduct(productId) {
  if (!ObjectId.isValid(productId)) throw new HttpError(404, "Product not found.");
  const product = await getCollection("products").findOne({ _id: new ObjectId(productId) });
  if (!product) throw new HttpError(404, "Product not found.");
  return toPublicProduct(product);
}

async function createProduct(body, user) {
  const product = {
    ...normalizeProduct(body),
    createdAt: new Date()
  };
  const session = startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await getCollection("products").insertOne(product, { session });
      if (product.quantity > 0) {
        await getCollection("stockMovements").insertOne({
          productId: result.insertedId,
          type: "opening",
          quantityChange: product.quantity,
          reason: "Opening stock",
          createdBy: user.email,
          createdAt: new Date()
        }, { session });
      }
    });
    return toPublicProduct({ ...product, _id: result.insertedId });
  } catch (error) {
    mapDuplicateSku(error);
  } finally {
    await session.endSession();
  }
}

async function updateProduct(productId, body) {
  if (!ObjectId.isValid(productId)) throw new HttpError(404, "Product not found.");
  if (Object.prototype.hasOwnProperty.call(body || {}, "quantity")) {
    throw new HttpError(400, "Use inventory adjustments or counts to change stock.");
  }
  const changes = normalizeProduct(body, true);
  if (Object.keys(changes).length === 0) return getProduct(productId);

  try {
    const result = await getCollection("products").updateOne(
      { _id: new ObjectId(productId) },
      { $set: { ...changes, updatedAt: new Date() } }
    );
    if (result.matchedCount === 0) throw new HttpError(404, "Product not found.");
    return getProduct(productId);
  } catch (error) {
    mapDuplicateSku(error);
  }
}

async function deleteProduct(productId) {
  if (!ObjectId.isValid(productId)) return false;
  const id = new ObjectId(productId);
  const [product, linkedInvoice, linkedPurchase, linkedMovement] = await Promise.all([
    getCollection("products").findOne({ _id: id }),
    getCollection("invoices").findOne({ "items.productId": id }),
    getCollection("purchases").findOne({ "items.productId": id }),
    getCollection("stockMovements").findOne({ productId: id })
  ]);
  if (!product) return false;
  if (product.quantity > 0 || linkedInvoice || linkedPurchase || linkedMovement) {
    throw new HttpError(409, "This product has business history and cannot be deleted.");
  }
  const result = await getCollection("products").deleteOne({ _id: id });
  return result.deletedCount > 0;
}

async function ensureIndexes() {
  await getCollection("products").createIndex("sku", { unique: true });
  await getCollection("products").createIndex("barcodes", { unique: true, sparse: true });
}

module.exports = {
  createProduct,
  deleteProduct,
  ensureIndexes,
  getProduct,
  listProducts,
  updateProduct
};

const crypto = require("node:crypto");
const { ObjectId } = require("mongodb");
const { adminEmail, adminPassword } = require("../config/env");
const { getCollection } = require("../database/mongodb");
const HttpError = require("./http-error");

const ROLES = new Set(["admin", "manager", "cashier"]);

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { passwordSalt: salt, passwordHash: hash };
}

function publicUser(user) {
  return {
    _id: user._id.toString(),
    email: user.email,
    name: user.name,
    role: user.role
  };
}

function validateUser(body, creating = true) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError(400, "A user object is required.");
  }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const role = body.role;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new HttpError(400, "A valid email address is required.");
  }
  if (!name || name.length > 120) throw new HttpError(400, "Name is required (max 120 characters).");
  if (!ROLES.has(role) || role === "admin") {
    throw new HttpError(400, "New team members must have the manager or cashier role.");
  }
  if (creating && (typeof body.password !== "string" || body.password.length < 12)) {
    throw new HttpError(400, "Password must contain at least 12 characters.");
  }
  return { email, name, role };
}

async function authenticate(email, password) {
  if (email === adminEmail.toLowerCase() && password === adminPassword) {
    return { email: adminEmail, name: "Administrator", role: "admin" };
  }
  const user = await getCollection("users").findOne({ email: email.toLowerCase() });
  if (!user || typeof password !== "string") return null;
  const actual = Buffer.from(hashPassword(password, user.passwordSalt).passwordHash, "hex");
  const expected = Buffer.from(user.passwordHash, "hex");
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
  return publicUser(user);
}

async function listUsers() {
  const users = await getCollection("users").find({}).sort({ name: 1 }).toArray();
  return [
    { _id: "configured-admin", email: adminEmail, name: "Configured administrator", role: "admin", configured: true },
    ...users.map(publicUser)
  ];
}

async function createUser(body) {
  const { email, name, role } = validateUser(body);
  if (email === adminEmail.toLowerCase()) {
    throw new HttpError(409, "That email is reserved for the configured administrator.");
  }
  const user = {
    email,
    name,
    role,
    ...hashPassword(body.password),
    createdAt: new Date()
  };
  try {
    const result = await getCollection("users").insertOne(user);
    return publicUser({ ...user, _id: result.insertedId });
  } catch (error) {
    if (error.code === 11000) throw new HttpError(409, "A user with this email already exists.");
    throw error;
  }
}

async function updateUser(userId, body) {
  if (!ObjectId.isValid(userId)) throw new HttpError(404, "User not found.");
  const { name, role } = validateUser({ ...body, email: "member@example.com" }, false);
  const result = await getCollection("users").updateOne(
    { _id: new ObjectId(userId) },
    { $set: { name, role, updatedAt: new Date() } }
  );
  if (!result.matchedCount) throw new HttpError(404, "User not found.");
  return publicUser(await getCollection("users").findOne({ _id: new ObjectId(userId) }));
}

async function deleteUser(userId) {
  if (!ObjectId.isValid(userId)) return false;
  const result = await getCollection("users").deleteOne({ _id: new ObjectId(userId) });
  return result.deletedCount > 0;
}

async function ensureIndexes() {
  await getCollection("users").createIndex({ email: 1 }, { unique: true });
}

module.exports = { authenticate, createUser, deleteUser, ensureIndexes, listUsers, updateUser };

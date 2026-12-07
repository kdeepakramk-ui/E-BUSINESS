const { MongoClient } = require("mongodb");
const { mongoDatabase, mongoUri } = require("../config/env");

const client = new MongoClient(mongoUri, { serverSelectionTimeoutMS: 5000 });
let database;
let connectionPromise;

async function connectToDatabase() {
  if (database) return database;
  if (!connectionPromise) {
    connectionPromise = (async () => {
      await client.connect();
      database = client.db(mongoDatabase);
      await database.command({ ping: 1 });
      return database;
    })().catch((error) => {
      connectionPromise = undefined;
      throw error;
    });
  }
  return connectionPromise;
}

function getCollection(name) {
  if (!database) {
    throw new Error("The MongoDB connection has not been initialized.");
  }
  return database.collection(name);
}

async function checkDatabase() {
  if (!database) {
    throw new Error("The MongoDB connection has not been initialized.");
  }
  await database.command({ ping: 1 });
}

async function closeDatabase() {
  database = undefined;
  connectionPromise = undefined;
  await client.close();
}

module.exports = {
  checkDatabase,
  closeDatabase,
  connectToDatabase,
  getCollection,
  startSession: () => client.startSession()
};

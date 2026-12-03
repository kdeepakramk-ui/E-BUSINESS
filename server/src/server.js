const app = require("./app");
const {port} = require("./config/env");
const {closeDatabase, connectToDatabase} = require("./database/mongodb");
const inventoryService = require("./services/inventory.service");
const billingService = require("./services/billing.service");
const operationsService = require("./services/operations.service");
const usersService = require("./services/users.service");

async function startServer() {
  await connectToDatabase();
  await Promise.all([
    inventoryService.ensureIndexes(),
    billingService.ensureIndexes(),
    operationsService.ensureIndexes(),
    usersService.ensureIndexes()
  ]);

  const server = app.listen(port, () => {
    console.log(`Node.js API listening at http://localhost:${port}`);
  });

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
      server.close(async () => {
        await closeDatabase();
        process.exit(0);
      });
    });
  }
}

startServer().catch(async (error) => {
  console.error("Could not start the Node.js API.", error);
  await closeDatabase();
  process.exitCode = 1;
});

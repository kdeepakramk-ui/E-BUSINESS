const express = require("express");
const cors = require("cors");
const { checkDatabase } = require("./database/mongodb");
const { corsOrigins } = require("./config/env");
const app = express();
app.use(cors({
  origin(origin, callback) {
    if (!origin || corsOrigins.includes(origin)) return callback(null, true);
    const error = new Error("This origin is not allowed by CORS.");
    error.status = 403;
    return callback(error);
  }
}));
app.use(express.json({limit:"1mb"}));
app.get("/health", async (_req, res) => {
  try {
    await checkDatabase();
    return res.json({ status: "ok", service: "server", database: "connected" });
  } catch (error) {
    console.error("Database health check failed.", error);
    return res.status(503).json({ status: "unavailable", service: "server", database: "unavailable" });
  }
});
app.use("/api/auth",require("./routes/auth.routes"));
app.use("/api",require("./routes/business.routes"));
app.use("/api/inventory",require("./routes/inventory.routes"));
app.use("/api/billing",require("./routes/billing.routes"));
app.use("/api/whatsapp",require("./routes/whatsapp.routes"));
app.use((err,_req,res,_next)=>{
  if (err.name && err.name.startsWith("Mongo")) {
    return res.status(503).json({error:"Database unavailable."});
  }
  return res.status(err.status||500).json({
    error:err.status ? err.message : "Internal server error."
  });
});
module.exports = app;

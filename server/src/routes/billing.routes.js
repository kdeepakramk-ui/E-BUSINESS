const express = require("express");
const { requireAuth } = require("../middleware/auth");
const billing = require("../services/billing.service");

const router = express.Router();
router.use(requireAuth);

router.get("/", async (req, res, next) => {
  try {
    res.json(await billing.listInvoices());
  } catch (error) {
    next(error);
  }
});

router.post("/", async (req, res, next) => {
  try {
    if (req.body?.taxExempt && req.user.role === "cashier") {
      return res.status(403).json({ error: "Only a manager can approve tax-exempt sales." });
    }
    if (req.body?.allowCredit && req.user.role === "cashier") {
      return res.status(403).json({ error: "Only a manager can approve credit sales." });
    }
    if (Number(req.body?.discountAmount || 0) > 0 && req.user.role === "cashier") {
      return res.status(403).json({ error: "Only a manager can apply a manual discount." });
    }
    return res.status(201).json(await billing.createInvoice(req.body, req.user));
  } catch (error) {
    return next(error);
  }
});

module.exports = router;

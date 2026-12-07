const express = require("express");
const { requireAuth, requireRole } = require("../middleware/auth");
const inventory = require("../services/inventory.service");

const router = express.Router();
router.use(requireAuth);
const manager = requireRole("admin", "manager");

router.get("/", async (req, res, next) => {
  try {
    res.json(await inventory.listProducts());
  } catch (error) {
    next(error);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    res.json(await inventory.getProduct(req.params.id));
  } catch (error) {
    next(error);
  }
});

router.post("/", manager, async (req, res, next) => {
  try {
    res.status(201).json(await inventory.createProduct(req.body, req.user));
  } catch (error) {
    next(error);
  }
});

router.put("/:id", manager, async (req, res, next) => {
  try {
    res.json(await inventory.updateProduct(req.params.id, req.body));
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", manager, async (req, res, next) => {
  try {
    if (!await inventory.deleteProduct(req.params.id)) {
      return res.status(404).json({ error: "Product not found." });
    }
    return res.json({ message: "Product deleted." });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;

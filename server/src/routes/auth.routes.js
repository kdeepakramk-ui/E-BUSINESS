const express = require("express");
const jwt = require("jsonwebtoken");
const { jwtSecret } = require("../config/env");
const { requireAuth } = require("../middleware/auth");
const users = require("../services/users.service");
const router = express.Router();

router.post("/login", async (req, res, next) => {
  try {
    const email = typeof req.body?.email === "string" ? req.body.email.trim() : "";
    const password = req.body?.password;
    const user = await users.authenticate(email, password);
    if (!user) return res.status(401).json({ error: "Invalid email or password." });
    const token = jwt.sign(
      { email: user.email, name: user.name, role: user.role },
      jwtSecret,
      { expiresIn: "8h" }
    );
    return res.json({ message: "Login successful.", token, user, expiresIn: "8h" });
  } catch (error) {
    return next(error);
  }
});
router.get("/me", requireAuth, (req, res) => res.json({ user: req.user }));
module.exports = router;

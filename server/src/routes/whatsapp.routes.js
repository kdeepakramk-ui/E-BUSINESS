const express = require("express");
const {requireAuth} = require("../middleware/auth");
const {createWhatsAppLink} = require("../services/whatsapp.service");
const router = express.Router();
router.post("/link",requireAuth,(req,res,next)=>{
  try { res.json({url:createWhatsAppLink(req.body?.message),note:"Open WhatsApp and press Send."}); }
  catch(error){next(error);}
});
module.exports = router;

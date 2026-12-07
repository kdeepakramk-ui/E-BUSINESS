const { whatsappNumber } = require("../config/env");

function createWhatsAppLink(message) {
  const number = whatsappNumber.replace(/\\D/g, "");
  if (!number || number.length < 8 || number.length > 15) {
    const error = new Error("Configure a valid WHATSAPP_NUMBER in server/.env.");
    error.status = 500;
    throw error;
  }
  const text = String(message || "").trim();
  if (!text || text.length > 2000) {
    const error = new Error("Message is required and must be 2,000 characters or fewer.");
    error.status = 400;
    throw error;
  }
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}
module.exports = { createWhatsAppLink };

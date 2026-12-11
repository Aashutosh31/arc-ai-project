const mongoose = require('mongoose');
const GuestUsageCounterSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  count: { type: Number, required: true, min: 0 },
  expiresAt: { type: Date, required: true, expires: 0 },
}, { versionKey: false });
module.exports = mongoose.models.GuestUsageCounter || mongoose.model('GuestUsageCounter', GuestUsageCounterSchema);

const User = require('../models/User');
const GuestSession = require('../models/GuestSession');

const isGuestActorId = (actorId) => String(actorId || '').startsWith('guest_');

const getActorRecord = async (actorId) => {
    if (!actorId) return null;

    if (isGuestActorId(actorId)) {
        return GuestSession.findOne({ sessionId: String(actorId) });
    }

    return User.findById(actorId);
};

const getCreditsRemaining = async (actorId) => {
    const record = await getActorRecord(actorId);
    if (!record) return null;

    const fallback = isGuestActorId(actorId) ? 12 : 1000;
    return Number(record.creditsRemaining ?? fallback);
};

const consumeCredits = async (actorId, amount = 1, reason = 'usage') => {
    const normalizedAmount = Math.max(1, Math.floor(Number(amount || 1)));
    if (!actorId) return { success: false, error: 'Account not found for credit check.' };
    const guest = isGuestActorId(actorId);
    const Model = guest ? GuestSession : User;
    const filter = guest ? { sessionId: String(actorId), creditsRemaining: { $gte: normalizedAmount } }
        : { _id: actorId, creditsRemaining: { $gte: normalizedAmount } };
    const update = { $inc: { creditsRemaining: -normalizedAmount } };
    if (!guest) update.$set = { lastActiveAt: new Date() };
    const record = await Model.findOneAndUpdate(filter, update, { new: true });
    if (record) return { success: true, creditsRemaining: record.creditsRemaining, consumed: normalizedAmount };
    const exists = guest ? await GuestSession.exists({ sessionId: String(actorId) }) : await User.exists({ _id: actorId });
    if (!exists) return { success: false, error: 'Account not found for credit check.' };
    const remaining = guest ? Number((await GuestSession.findOne({ sessionId: String(actorId) }).select('creditsRemaining').lean())?.creditsRemaining || 0)
        : Number((await User.findById(actorId).select('creditsRemaining').lean())?.creditsRemaining || 0);
    return { success: false, blocked: true, status: 'BLOCKED', reason: 'insufficient_credits',
        error: `You are out of credits. ${reason ? `This action requires ${normalizedAmount} credit(s) for ${reason}. ` : ''}Please sign in or upgrade your account to continue.`, creditsRemaining: remaining };
};

const refundGuestCredit = async (actorId, amount = 1) => {
    if (!isGuestActorId(actorId)) return false;
    const result = await GuestSession.updateOne({ sessionId: String(actorId) }, { $inc: { creditsRemaining: Math.max(1, Math.floor(Number(amount || 1))) } });
    return Boolean(result.modifiedCount);
};

module.exports = {
    consumeCredits,
    refundGuestCredit,
    getCreditsRemaining,
    getActorRecord,
    isGuestActorId
};
// Ownership of the shared transcript, including a first turn awaiting a server id.
export class TranscriptScope {
  conversationId = null;
  generation = 0;
  streamGeneration = null;
  pendingTurnId = null;

  activate(id, adopt = false) {
    if (id === this.conversationId) return false;
    const preserve = adopt && this.conversationId === null && this.pendingTurnId;
    this.conversationId = id;
    if (!preserve) {
      this.generation += 1;
      this.pendingTurnId = null;
    }
    return !preserve;
  }

  beginTurn(clientTurnId) {
    this.streamGeneration = this.generation;
    this.pendingTurnId = clientTurnId;
  }

  acceptsStream() {
    return this.streamGeneration === this.generation;
  }

  ownsTurn(clientTurnId) {
    return Boolean(clientTurnId && clientTurnId === this.pendingTurnId);
  }
}

// Keep local optimistic turns until their canonical ids arrive in history.
export function reconcileLatest(history, current) {
  const terminal = new Set(['completed', 'failed', 'cancelled']);
  const byId = new Map();
  const unkeyed = [];
  for (const message of Array.isArray(history) ? history : []) {
    if (!message) continue;
    if (message.id == null) { unkeyed.push(message); continue; }
    const key = String(message.id);
    const existing = byId.get(key);
    if (!existing) byId.set(key, { ...message, id: key });
    else {
      const status = terminal.has(existing.turnStatus) ? existing.turnStatus : message.turnStatus || existing.turnStatus;
      byId.set(key, { ...existing, ...message, id: key, ...(status ? { turnStatus: status } : {}) });
    }
  }
  const result = [...byId.values(), ...unkeyed];
  for (const message of Array.isArray(current) ? current : []) {
    if (!message) continue;
    if (message.id != null) {
      const key = String(message.id);
      const persisted = byId.get(key);
      if (persisted) {
        const status = terminal.has(persisted.turnStatus) ? persisted.turnStatus : message.turnStatus || persisted.turnStatus;
        const merged = { ...persisted, ...(status ? { turnStatus: status } : {}) };
        const index = result.findIndex(item => item.id != null && String(item.id) === key);
        if (index >= 0) result[index] = merged;
        byId.set(key, merged);
      } else if (message.clientTurnId) result.push(message);
      continue;
    }
    if (message.clientTurnId) result.push(message);
  }
  return result;
}

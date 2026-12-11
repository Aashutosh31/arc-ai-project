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
  const known = new Set(history.filter(m => m.id != null).map(m => String(m.id)));
  return [...history, ...current.filter(m =>
    (m.clientTurnId || m.id == null) && (m.id == null || !known.has(String(m.id)))
  )];
}

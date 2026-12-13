// Abort slow SDK calls even when an SDK ignores its AbortSignal. The
// underlying promise still has a rejection handler and cannot emit a reply.
function waitForSignal(operation, signal) {
  if (!signal) return Promise.resolve().then(operation);
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    Promise.resolve().then(() => {
      signal.throwIfAborted();
      return operation();
    }).then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

async function* boundedStream(stream, signal) {
  const iterator = stream[Symbol.asyncIterator]?.() || stream[Symbol.iterator]();
  let done = false;
  try {
    for (;;) {
      const next = await waitForSignal(() => iterator.next(), signal);
      if (next.done) { done = true; return; }
      yield next.value;
    }
  } finally {
    if (!done && iterator.return) void Promise.resolve().then(() => iterator.return()).catch(() => {});
  }
}

module.exports = { waitForSignal, boundedStream };

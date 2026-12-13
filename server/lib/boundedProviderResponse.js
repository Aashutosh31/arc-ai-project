// Provider URLs are constructed by each adapter. Bound decoded bytes as
// well as Content-Length, which may describe only the compressed response.
async function readText(response, maxBytes = 256 * 1024) {
  const length = response.headers?.get?.('content-length');
  if (length != null && (!/^\d+$/.test(length) || Number(length) > maxBytes)) {
    void response.body?.cancel().catch(() => {});
    throw new RangeError('Provider response exceeded its size limit.');
  }
  // Test doubles can provide text() or json() without a Fetch body stream.
  if (!response.body?.getReader) {
    const value = await response.text();
    if (Buffer.byteLength(value) > maxBytes) throw new RangeError('Provider response exceeded its size limit.');
    return value;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        void reader.cancel().catch(() => {});
        throw new RangeError('Provider response exceeded its size limit.');
      }
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks, size).toString('utf8');
  } finally {
    reader.releaseLock();
  }
}

async function readJson(response, maxBytes = 256 * 1024) {
  if (!response.body?.getReader && typeof response.json === 'function') {
    const value = await response.json();
    if (Buffer.byteLength(JSON.stringify(value)) > maxBytes) throw new RangeError('Provider response exceeded its size limit.');
    return value;
  }
  return JSON.parse(await readText(response, maxBytes));
}

module.exports = { readText, readJson };

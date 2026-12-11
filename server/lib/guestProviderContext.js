const { AsyncLocalStorage } = require('node:async_hooks');
const storage = new AsyncLocalStorage();
module.exports = { run: (context, callback) => storage.run(context, callback), getStore: () => storage.getStore() };

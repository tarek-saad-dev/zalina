// Preload into QA server processes only: refuse non-loopback TCP.
if (process.env.NEXT_PUBLIC_API_BASE_URL !== 'http://127.0.0.1:4188' ||
    process.env.NEXT_PUBLIC_PAYMENT_GATEWAY !== 'mock' ||
    !/^[a-f0-9]{64}$/.test(process.env.OBSERVATORY_QA_NONCE || '')) {
  throw new Error('Invalid isolated Observatory QA environment');
}
const net = require('node:net');
const original = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const arg = args[0];
  const options = Array.isArray(arg) ? arg[0] : arg;
  if (typeof options === 'string') throw new Error('Unix socket connections are disabled in browser QA');
  const host = typeof options === 'object' && options ? options.host : args[1];
  if (host !== '127.0.0.1' && host !== '::1') throw new Error('Non-loopback connection blocked by browser QA');
  return original.apply(this, args);
};

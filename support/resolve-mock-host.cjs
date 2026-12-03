/**
 * Loaded into the storefront's Node process with NODE_OPTIONS=--require (scripts/storefront.ts). Makes the
 * fake WordPress's host name (MOCK_WP_HOST, for example mock-wp.local) resolve to 127.0.0.1 inside that
 * process only, so no hosts-file entry is needed. Every other name goes to the real resolver.
 *
 * Both lookups are covered: dns.lookup (used by every socket, so the BFF's fetch and next/image's image
 * fetcher) and dns.promises.lookup.
 */
'use strict';

const dns = require('node:dns');

const host = (process.env.MOCK_WP_HOST || '').trim().toLowerCase();
const ADDRESS = '127.0.0.1';
const isMock = (hostname) => host !== '' && String(hostname).toLowerCase() === host;

if (host) {
  const lookup = dns.lookup;
  dns.lookup = function mockAwareLookup(hostname, options, callback) {
    if (!isMock(hostname)) return lookup.call(dns, hostname, options, callback);
    const done = typeof options === 'function' ? options : callback;
    const all = typeof options === 'object' && options !== null && options.all === true;
    process.nextTick(() => {
      if (all) done(null, [{ address: ADDRESS, family: 4 }]);
      else done(null, ADDRESS, 4);
    });
    return {};
  };

  const promises = dns.promises;
  const lookupAsync = promises.lookup;
  promises.lookup = async function mockAwareLookupAsync(hostname, options) {
    if (!isMock(hostname)) return lookupAsync.call(promises, hostname, options);
    const all = typeof options === 'object' && options !== null && options.all === true;
    return all ? [{ address: ADDRESS, family: 4 }] : { address: ADDRESS, family: 4 };
  };
}

import { isIP } from 'node:net';
export function trustedProxy(value = '') {
  if (!value || value === 'false' || value === '0') return false;
  const parts = value.split(',').map((part) => part.trim());
  for (const part of parts) {
    if (['loopback', 'linklocal', 'uniquelocal'].includes(part)) continue;
    const [address, prefix, extra] = part.split('/');
    const version = isIP(address);
    if (!version || extra !== undefined || (prefix !== undefined && (!/^\d+$/.test(prefix) || Number(prefix) < 1 || Number(prefix) > (version === 4 ? 32 : 128)))) {
      throw new Error('TRUST_PROXY must name trusted proxy addresses/subnets, such as loopback. Broad boolean or hop-count trust is not supported.');
    }
  }
  return parts;
}

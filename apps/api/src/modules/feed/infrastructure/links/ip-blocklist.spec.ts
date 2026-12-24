import { describe, expect, it } from 'vitest';
import { isBlockedIp } from './ip-blocklist';

describe('SSRF IP Blocklist', () => {
  it('blocks loopback, RFC1918, CGNAT, link-local metadata, multicast, ULA and IPv4-mapped IPv6', () => {
    const blocked = [
      '127.0.0.1',
      '127.255.255.254',
      '0.0.0.0',
      '10.0.0.1',
      '100.64.0.1',
      '169.254.169.254',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.1',
      '192.0.2.1',
      '198.18.0.1',
      '224.0.0.1',
      '240.0.0.1',
      '::',
      '::1',
      'fc00::1',
      'fd12:3456:789a::1',
      'fe80::1',
      'ff02::1',
      '::ffff:127.0.0.1',
      '::ffff:169.254.169.254',
      '::ffff:10.0.0.5',
      '::ffff:7f00:0001',
    ];
    for (const ip of blocked) {
      expect(isBlockedIp(ip), `expected ${ip} to be blocked`).toBe(true);
    }
  });

  it('allows public IPv4, public IPv6 and public IPv4-mapped IPv6', () => {
    const allowed = [
      '1.1.1.1',
      '8.8.8.8',
      '93.184.216.34',
      '172.32.0.1',
      '2606:4700:4700::1111',
      '::ffff:93.184.216.34',
    ];
    for (const ip of allowed) {
      expect(isBlockedIp(ip), `expected ${ip} to be allowed`).toBe(false);
    }
  });
});

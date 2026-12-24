import { isIP } from 'node:net';

function parseIpv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const num = Number(part);
    if (num < 0 || num > 255) return null;
    value = (value << 8) | num;
  }
  return value >>> 0;
}

const BLOCKED_IPV4_CIDRS: ReadonlyArray<readonly [number, number]> = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
].map(([addr, prefix]) => {
  const base = parseIpv4ToInt(addr as string)!;
  const mask = prefix === 0 ? 0 : (~0 << (32 - (prefix as number))) >>> 0;
  return [(base & mask) >>> 0, mask] as const;
});

function isBlockedIpv4(ip: string): boolean {
  const num = parseIpv4ToInt(ip);
  if (num === null) return true;
  for (const [network, mask] of BLOCKED_IPV4_CIDRS) {
    if ((num & mask) >>> 0 === network) {
      return true;
    }
  }
  return false;
}

function expandIpv6ToWords(raw: string): number[] | null {
  const clean = raw.toLowerCase().split('%')[0] ?? '';
  if (!clean) return null;

  // Handle dotted IPv4 tail (e.g. ::ffff:127.0.0.1)
  let normalized = clean;
  const lastColon = normalized.lastIndexOf(':');
  if (lastColon !== -1 && normalized.includes('.')) {
    const ipv4Tail = normalized.slice(lastColon + 1);
    const v4 = parseIpv4ToInt(ipv4Tail);
    if (v4 === null) return null;
    const hi = ((v4 >>> 16) & 0xffff).toString(16);
    const lo = (v4 & 0xffff).toString(16);
    normalized = `${normalized.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const halves = normalized.split('::');
  if (halves.length > 2) return null;

  const left = halves[0] ? halves[0].split(':').filter(Boolean) : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':').filter(Boolean) : [];

  if (halves.length === 1 && left.length !== 8) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 0) return null;

  const groups = [
    ...left,
    ...Array.from({ length: missing }, () => '0'),
    ...right,
  ];
  if (groups.length !== 8) return null;

  const words: number[] = [];
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    words.push(parseInt(g, 16));
  }
  return words;
}

function isBlockedIpv6(ip: string): boolean {
  const words = expandIpv6ToWords(ip);
  if (!words) return true;

  const [w0, w1, w2, w3, w4, w5, w6, w7] = words as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];

  // ::/128 (unspecified) and ::1/128 (loopback)
  const firstSevenZero =
    w0 === 0 && w1 === 0 && w2 === 0 && w3 === 0 && w4 === 0 && w5 === 0 && w6 === 0;
  if (firstSevenZero && (w7 === 0 || w7 === 1)) {
    return true;
  }

  // ::/96 (deprecated IPv4-compatible IPv6, e.g. ::127.0.0.1)
  if (w0 === 0 && w1 === 0 && w2 === 0 && w3 === 0 && w4 === 0 && w5 === 0) {
    return true;
  }

  // ::ffff:0:0/96 (IPv4-mapped IPv6) -> check embedded IPv4 against IPv4 blocklist
  if (w0 === 0 && w1 === 0 && w2 === 0 && w3 === 0 && w4 === 0 && w5 === 0xffff) {
    const embeddedIpv4 = `${(w6 >>> 8) & 0xff}.${w6 & 0xff}.${(w7 >>> 8) & 0xff}.${w7 & 0xff}`;
    return isBlockedIpv4(embeddedIpv4);
  }

  // 64:ff9b::/96 and 64:ff9b:1::/48 (NAT64 well-known / local-use translation prefixes)
  if (w0 === 0x0064 && w1 === 0xff9b && (w2 === 0x0001 || (w2 === 0 && w3 === 0 && w4 === 0 && w5 === 0))) {
    return true;
  }

  // 100::/64 (Discard-Only Address Block)
  if (w0 === 0x0100 && w1 === 0 && w2 === 0 && w3 === 0) {
    return true;
  }

  // 2001:0::/32 (Teredo tunneling)
  if (w0 === 0x2001 && w1 === 0x0000) {
    return true;
  }

  // 2001:db8::/32 (Documentation)
  if (w0 === 0x2001 && w1 === 0x0db8) {
    return true;
  }

  // 2002::/16 (6to4 tunneling)
  if (w0 === 0x2002) {
    return true;
  }

  // fc00::/7 (Unique Local Address)
  if ((w0 & 0xfe00) === 0xfc00) {
    return true;
  }

  // fe80::/10 (Link-Local)
  if ((w0 & 0xffc0) === 0xfe80) {
    return true;
  }

  // fec0::/10 (Deprecated Site-Local)
  if ((w0 & 0xffc0) === 0xfec0) {
    return true;
  }

  // ff00::/8 (Multicast)
  if ((w0 & 0xff00) === 0xff00) {
    return true;
  }

  return false;
}

export function isBlockedIp(address: string): boolean {
  const trimmed = address.trim().replace(/^\[|\]$/g, '');
  const family = isIP(trimmed);
  if (family === 4) {
    return isBlockedIpv4(trimmed);
  }
  if (family === 6) {
    return isBlockedIpv6(trimmed);
  }
  return true;
}

function u16(value) {
  return new Uint8Array([value & 255, (value >>> 8) & 255]);
}

function u32(value) {
  return new Uint8Array([value & 255, (value >>> 8) & 255, (value >>> 16) & 255, (value >>> 24) & 255]);
}

function concat(parts) {
  const output = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

const crcTable = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = (value & 1) ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

export function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export function buildStoredZip(entries) {
  if (!Array.isArray(entries) || entries.length === 0 || entries.length > 65_535) throw new Error("ZIP requires a bounded, non-empty entry list");
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    if (typeof entry.name !== "string" || entry.name.length === 0 || entry.name.startsWith("/") || /[\\:\x00-\x1f\x7f]/u.test(entry.name) || entry.name.split("/").some(part => part === ".." || part === "." || part === "")) throw new Error("ZIP entry name is unsafe");
    const name = encoder.encode(entry.name);
    const data = entry.bytes instanceof Uint8Array ? entry.bytes : encoder.encode(entry.bytes);
    if (name.length > 65_535 || data.length > 0xffffffff) throw new Error("ZIP entry exceeds the classic ZIP limits");
    const checksum = crc32(data);
    const local = concat([u32(0x04034b50), u16(20), u16(0), u16(0), u16(0), u16(0), u32(checksum), u32(data.length), u32(data.length), u16(name.length), u16(0), name, data]);
    const central = concat([u32(0x02014b50), u16(20), u16(20), u16(0), u16(0), u16(0), u16(0), u32(checksum), u32(data.length), u32(data.length), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), name]);
    localParts.push(local);
    centralParts.push(central);
    offset += local.length;
    if (offset > 0xffffffff) throw new Error("ZIP archive exceeds the classic ZIP limit");
  }

  const central = concat(centralParts);
  if (central.length > 0xffffffff || offset + central.length + 22 > 0xffffffff) throw new Error("ZIP archive exceeds the classic ZIP limit");
  return concat([...localParts, central, u32(0x06054b50), u16(0), u16(0), u16(entries.length), u16(entries.length), u32(central.length), u32(offset), u16(0)]);
}

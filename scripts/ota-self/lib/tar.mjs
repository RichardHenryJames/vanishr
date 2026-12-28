// A minimal ustar writer (PAX records for long names), so publishing needs no dependency and no system tar.

function header(name, size, type) {
  const block = Buffer.alloc(512);
  block.write(name, 0, 100, 'utf8');
  block.write('0000644\0', 100);
  block.write('0000000\0', 108);
  block.write('0000000\0', 116);
  block.write(`${size.toString(8).padStart(11, '0')}\0`, 124);
  block.write('00000000000\0', 136);
  block.write('        ', 148);
  block.write(type, 156);
  block.write('ustar\0', 257);
  block.write('00', 263);
  const sum = block.reduce((total, byte) => total + byte, 0);
  block.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
  return block;
}

const padding = (size) => Buffer.alloc((512 - (size % 512)) % 512);

/** A PAX record is "<length> path=<name>\n" where the length counts itself. */
function paxPath(name) {
  const record = ` path=${name}\n`;
  let length = Buffer.byteLength(record);
  while (String(length).length + Buffer.byteLength(record) !== length) length = String(length).length + Buffer.byteLength(record);
  return Buffer.from(`${length}${record}`, 'utf8');
}

/** entries: iterable of [name, Buffer]. */
export function createTar(entries) {
  const blocks = [];
  for (const [name, data] of entries) {
    let shortName = name;
    if (Buffer.byteLength(name) > 100) {
      const pax = paxPath(name);
      blocks.push(header('PaxHeader', pax.length, 'x'), pax, padding(pax.length));
      shortName = name.slice(-60);
    }
    blocks.push(header(shortName, data.length, '0'), data, padding(data.length));
  }
  blocks.push(Buffer.alloc(1024));
  return Buffer.concat(blocks);
}

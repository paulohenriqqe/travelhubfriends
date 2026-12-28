/* Puts the frames that the browser has already compressed (H.264) in an MP4 file, with the index at the start, the way every app
   opens it. Only what a silent video with a steady pace needs. */
const Mp4 = (() => {
  const text = value => [...value].map(letter => letter.charCodeAt(0)), n32 = value => [value >>> 24 & 255, value >>> 16 & 255, value >>> 8 & 255, value & 255], n16 = value => [value >> 8 & 255, value & 255];
  function box(name, ...parts) { const size = 8 + parts.reduce((sum, part) => sum + part.length, 0), out = new Uint8Array(size); out.set(n32(size)); out.set(text(name), 4); let at = 8; parts.forEach(part => { out.set(part, at); at += part.length; }); return out; }
  const table = (name, rows, width = 1) => { const list = new Uint8Array(8 + rows.length * 4); list.set(n32(rows.length / width), 4); rows.forEach((value, i) => list.set(n32(value), 8 + i * 4)); return box(name, list); };
  const MATRIX = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].flatMap(n32), SCALE = 90000;
  /* frames: [{ data: Uint8Array, key: boolean }], in order; config: the "avcC" that the encoder gives. */
  function join({ width, height, fps, config, colour = null, frames }) {
    const step = SCALE / fps, long = frames.length * step, sizes = frames.map(frame => frame.data.length), keys = frames.flatMap((frame, i) => frame.key ? [i + 1] : []);
    const codes = colour && { bt709: 1, smpte170m: 6, bt470bg: 5, 'iec61966-2-1': 13, rgb: 0 }, colr = colour ? [box('colr', text('nclx'), n16(codes[colour.primaries] ?? 1), n16(codes[colour.transfer] ?? 1), n16(codes[colour.matrix] ?? 1), [colour.fullRange ? 128 : 0])] : [];
    const entry = box('avc1', Array(6).fill(0), n16(1), Array(16).fill(0), n16(width), n16(height), n32(0x480000), n32(0x480000), n32(0), n16(1), Array(32).fill(0), n16(24), [255, 255], box('avcC', config), ...colr);
    const head = box('ftyp', text('isom'), n32(512), text('isomiso2avc1mp41')), moov = first => box('moov',
      box('mvhd', n32(0), n32(0), n32(0), n32(SCALE), n32(long), n32(0x10000), n16(0x100), Array(10).fill(0), MATRIX, Array(24).fill(0), n32(2)),
      box('trak', box('tkhd', n32(3), n32(0), n32(0), n32(1), n32(0), n32(long), Array(16).fill(0), MATRIX, n32(width * 65536), n32(height * 65536)),
        box('mdia', box('mdhd', n32(0), n32(0), n32(0), n32(SCALE), n32(long), n16(0x55c4), n16(0)), box('hdlr', n32(0), n32(0), text('vide'), Array(12).fill(0), text('Video'), [0]),
          box('minf', box('vmhd', n32(1), Array(8).fill(0)), box('dinf', box('dref', n32(0), n32(1), box('url ', n32(1)))),
            box('stbl', box('stsd', n32(0), n32(1), entry), table('stts', [frames.length, step], 2), table('stss', keys), table('stsc', [1, frames.length, 1], 3), box('stsz', n32(0), n32(0), n32(frames.length), new Uint8Array(sizes.flatMap(n32))), table('stco', [first]))))));
    const index = moov(head.length + moov(0).length + 8), total = 8 + sizes.reduce((sum, size) => sum + size, 0);
    return new Blob([head, index, new Uint8Array([...n32(total), ...text('mdat')]), ...frames.map(frame => frame.data)], { type: 'video/mp4' });
  }
  return { join };
})();
if (typeof module !== 'undefined') module.exports = { Mp4 };

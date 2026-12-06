/*
 * HEIC files for tests, made here from pixel values, so that every test knows
 * exactly what each pixel must decode to.
 *
 * The site has no HEVC encoder (the usual one, x265, is GPL), and none is
 * needed: HEVC can carry a block's samples as they are ("PCM" coding units),
 * with nothing to predict or transform. Each 16 x 16 block here is one such
 * unit, so the only arithmetic coding is two decisions per block, and the
 * decoder reproduces the samples exactly. What remains is the bitstream
 * syntax of ITU-T H.265 (parameter sets, slice header, the CABAC encoder for
 * those two decisions) and the HEIF boxes of ISO/IEC 23008-12 around it.
 *
 * Test code only: no tool imports it.
 */

/** The value of one pixel: luma and the two chroma samples, 0 to 255 each. */
export type YCbCr = readonly [number, number, number];

export type FixtureImage = {
  /** A multiple of 16. */
  width: number;
  /** A multiple of 16. */
  height: number;
  /** The colour at (x, y). Chroma is taken at even x and y (4:2:0). */
  pixel: (x: number, y: number) => YCbCr;
  /** An `irot` property: degrees anticlockwise. */
  rotation?: 0 | 90 | 180 | 270;
  /** Another coding, to make a file the decoder cannot read: 'av01' is AV1. */
  coding?: 'hvc1' | 'av01';
};

/** The colour matrix every fixture declares: BT.601, full range (`colr` nclx 1/13/6, full). */
export function expectedRgb([y, cb, cr]: YCbCr): [number, number, number] {
  const clamp = (value: number) => Math.min(255, Math.max(0, Math.round(value)));
  return [
    clamp(y + 1.402 * (cr - 128)),
    clamp(y - 0.344136 * (cb - 128) - 0.714136 * (cr - 128)),
    clamp(y + 1.772 * (cb - 128)),
  ];
}

const CTB = 16;

class BitWriter {
  private readonly bytes: number[] = [];
  private current = 0;
  private count = 0;

  bit(value: number): void {
    this.current = (this.current << 1) | (value & 1);
    this.count += 1;
    if (this.count === 8) {
      this.bytes.push(this.current);
      this.current = 0;
      this.count = 0;
    }
  }

  bits(value: number, count: number): void {
    for (let index = count - 1; index >= 0; index -= 1)
      this.bit(Math.floor(value / 2 ** index) & 1);
  }

  /** Unsigned Exp-Golomb, ue(v). */
  ue(value: number): void {
    const coded = value + 1;
    const length = 32 - Math.clz32(coded);
    this.bits(0, length - 1);
    this.bits(coded, length);
  }

  /** Signed Exp-Golomb, se(v). */
  se(value: number): void {
    this.ue(value <= 0 ? -2 * value : 2 * value - 1);
  }

  alignWithZeros(): void {
    while (this.count !== 0) this.bit(0);
  }

  /** rbsp_trailing_bits(): a one, then zeros to the byte boundary. */
  trailing(): void {
    this.bit(1);
    this.alignWithZeros();
  }

  done(): Uint8Array {
    if (this.count !== 0) throw new Error('not byte aligned');
    return Uint8Array.from(this.bytes);
  }
}

/** A NAL unit: its two-byte header, then the payload with emulation prevention bytes. */
function nalUnit(type: number, payload: Uint8Array): Uint8Array {
  const out = [type << 1, 1];
  let zeros = 0;
  for (const byte of payload) {
    if (zeros >= 2 && byte <= 3) {
      out.push(3);
      zeros = 0;
    }
    out.push(byte);
    zeros = byte === 0 ? zeros + 1 : 0;
  }
  return Uint8Array.from(out);
}

/** profile_tier_level(): Main profile, level 1, progressive frames. */
function profileTierLevel(out: BitWriter): void {
  out.bits(0, 2); // profile space
  out.bit(0); // tier
  out.bits(1, 5); // Main
  out.bits(0x60000000, 32); // compatible with Main and Main 10
  out.bit(1); // progressive
  out.bit(0); // interlaced
  out.bit(0); // non-packed
  out.bit(1); // frame only
  out.bits(0, 44); // reserved, and the in-band flag
  out.bits(30, 8); // level 1
}

function subLayerOrdering(out: BitWriter): void {
  out.bit(1); // sub_layer_ordering_info_present_flag
  out.ue(0); // max_dec_pic_buffering_minus1
  out.ue(0); // max_num_reorder_pics
  out.ue(0); // max_latency_increase_plus1
}

function videoParameterSet(): Uint8Array {
  const out = new BitWriter();
  out.bits(0, 4); // vps id
  out.bit(1); // base layer internal
  out.bit(1); // base layer available
  out.bits(0, 6); // max layers - 1
  out.bits(0, 3); // max sub layers - 1
  out.bit(1); // temporal id nesting
  out.bits(0xffff, 16);
  profileTierLevel(out);
  subLayerOrdering(out);
  out.bits(0, 6); // max layer id
  out.ue(0); // num layer sets - 1
  out.bit(0); // timing info
  out.bit(0); // extension
  out.trailing();
  return nalUnit(32, out.done());
}

function sequenceParameterSet(width: number, height: number): Uint8Array {
  const out = new BitWriter();
  out.bits(0, 4); // vps id
  out.bits(0, 3); // max sub layers - 1
  out.bit(1); // temporal id nesting
  profileTierLevel(out);
  out.ue(0); // sps id
  out.ue(1); // 4:2:0
  out.ue(width);
  out.ue(height);
  out.bit(0); // conformance window
  out.ue(0); // luma bit depth - 8
  out.ue(0); // chroma bit depth - 8
  out.ue(4); // log2 max picture order count lsb - 4
  subLayerOrdering(out);
  out.ue(0); // smallest coding block: 8
  out.ue(1); // largest: 16, the coding tree block
  out.ue(0); // smallest transform block: 4
  out.ue(2); // largest: 16
  out.ue(0); // transform hierarchy depth, inter
  out.ue(0); // and intra
  out.bit(0); // scaling lists
  out.bit(0); // asymmetric motion partitions
  out.bit(0); // sample adaptive offset
  out.bit(1); // PCM
  out.bits(7, 4); // PCM luma bit depth - 1
  out.bits(7, 4); // PCM chroma bit depth - 1
  out.ue(1); // smallest PCM block: 16
  out.ue(0); // largest: 16
  out.bit(1); // no loop filter across PCM samples
  out.ue(0); // short-term reference picture sets
  out.bit(0); // long-term reference pictures
  out.bit(0); // temporal motion vector prediction
  out.bit(0); // strong intra smoothing
  out.bit(0); // VUI
  out.bit(0); // extension
  out.trailing();
  return nalUnit(33, out.done());
}

function pictureParameterSet(): Uint8Array {
  const out = new BitWriter();
  out.ue(0); // pps id
  out.ue(0); // sps id
  out.bit(0); // dependent slice segments
  out.bit(0); // output flag present
  out.bits(0, 3); // extra slice header bits
  out.bit(0); // sign data hiding
  out.bit(0); // cabac init present
  out.ue(0); // reference indices, list 0
  out.ue(0); // list 1
  out.se(0); // initial QP - 26
  out.bit(0); // constrained intra prediction
  out.bit(0); // transform skip
  out.bit(0); // QP deltas
  out.se(0); // Cb QP offset
  out.se(0); // Cr QP offset
  out.bit(0); // slice chroma QP offsets
  out.bit(0); // weighted prediction
  out.bit(0); // weighted bi-prediction
  out.bit(0); // transquant bypass
  out.bit(0); // tiles
  out.bit(0); // wavefronts
  out.bit(0); // loop filter across slices
  out.bit(1); // deblocking control present
  out.bit(0); // deblocking override
  out.bit(1); // deblocking off
  out.bit(0); // scaling list data
  out.bit(0); // list modification
  out.ue(0); // parallel merge level - 2
  out.bit(0); // slice header extension
  out.bit(0); // extension
  out.trailing();
  return nalUnit(34, out.done());
}

/**
 * The few rows of the CABAC range table (ITU-T H.265 table 9-52) that the
 * split flag's context passes through, one block per coding tree block.
 */
const RANGE_LPS = [
  [128, 176, 208, 240],
  [128, 167, 197, 227],
  [128, 158, 187, 216],
  [123, 150, 178, 205],
  [116, 142, 169, 195],
  [111, 135, 160, 185],
  [105, 128, 152, 175],
  [100, 122, 144, 166],
  [95, 116, 137, 158],
  [90, 110, 130, 150],
  [85, 104, 123, 142],
  [81, 99, 117, 135],
  [77, 94, 111, 128],
  [73, 89, 105, 122],
  [69, 85, 100, 116],
  [66, 80, 95, 110],
];

/** The CABAC encoder of H.265 clause 9.3.4.3, for the two kinds of bin used here. */
class Cabac {
  private low = 0;
  private range = 510;
  private first = true;
  private outstanding = 0;

  constructor(private readonly out: BitWriter) {}

  restart(): void {
    this.low = 0;
    this.range = 510;
    this.first = true;
    this.outstanding = 0;
  }

  private put(bit: number): void {
    if (this.first) this.first = false;
    else this.out.bit(bit);
    for (; this.outstanding > 0; this.outstanding -= 1) this.out.bit(1 - bit);
  }

  private renormalise(): void {
    while (this.range < 256) {
      if (this.low < 256) this.put(0);
      else if (this.low >= 512) {
        this.low -= 512;
        this.put(1);
      } else {
        this.low -= 256;
        this.outstanding += 1;
      }
      this.range <<= 1;
      this.low <<= 1;
    }
  }

  /** A context-coded bin whose value is the context's most probable symbol. */
  mostProbable(context: { state: number }): void {
    const row = RANGE_LPS[context.state];
    if (!row) throw new Error('more blocks than this fixture writer supports');
    this.range -= row[(this.range >> 6) & 3]!;
    context.state += 1;
    this.renormalise();
  }

  /** A terminating bin; a 1 also flushes the encoder (EncodeFlush). */
  terminate(value: 0 | 1): void {
    this.range -= 2;
    if (!value) {
      this.renormalise();
      return;
    }
    this.low += this.range;
    this.range = 2;
    this.renormalise();
    this.put((this.low >> 9) & 1);
    this.out.bits(((this.low >> 7) & 3) | 1, 2);
  }
}

/** One IDR slice: every 16 x 16 block a single PCM coding unit. */
function slice(image: FixtureImage): Uint8Array {
  const out = new BitWriter();
  out.bit(1); // first slice segment in the picture
  out.bit(0); // no output of prior pictures
  out.ue(0); // pps id
  out.ue(2); // I slice
  out.se(0); // QP delta
  out.bit(1); // byte_alignment()
  out.alignWithZeros();
  const cabac = new Cabac(out);
  // split_cu_flag, I slice at QP 26: its context starts at state 0 with 0 most probable.
  const split = { state: 0 };
  const columns = image.width / CTB;
  const rows = image.height / CTB;
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      cabac.mostProbable(split); // split_cu_flag = 0
      cabac.terminate(1); // pcm_flag = 1
      out.alignWithZeros(); // pcm_alignment_zero_bit
      const x0 = column * CTB;
      const y0 = row * CTB;
      for (let y = 0; y < CTB; y += 1) {
        for (let x = 0; x < CTB; x += 1) out.bits(image.pixel(x0 + x, y0 + y)[0], 8);
      }
      for (const plane of [1, 2] as const) {
        for (let y = 0; y < CTB / 2; y += 1) {
          for (let x = 0; x < CTB / 2; x += 1) {
            out.bits(image.pixel(x0 + 2 * x, y0 + 2 * y)[plane], 8);
          }
        }
      }
      cabac.restart();
      cabac.terminate(row === rows - 1 && column === columns - 1 ? 1 : 0); // end of slice
    }
  }
  out.alignWithZeros();
  return nalUnit(19, out.done());
}

/* ISO base media file format boxes. */

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
const u8 = (...values: number[]) => Uint8Array.from(values);
const u16 = (value: number) => u8(value >> 8, value & 255);
const u32 = (value: number) =>
  u8(value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255);
const fourcc = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0));
const box = (type: string, ...body: Uint8Array[]) => {
  const content = concat(...body);
  return concat(u32(content.length + 8), fourcc(type), content);
};
const fullBox = (type: string, version: number, ...body: Uint8Array[]) =>
  box(type, u8(version, 0, 0, 0), ...body);

function hevcConfiguration(units: Uint8Array[]): Uint8Array {
  return box(
    'hvcC',
    u8(1, 0x01), // version; profile space, tier, Main
    u32(0x60000000),
    u8(0x90, 0, 0, 0, 0, 0), // progressive, frame only
    u8(30), // level 1
    u16(0xf000),
    u8(0xfc),
    u8(0xfd), // 4:2:0
    u8(0xf8), // 8 bits
    u8(0xf8),
    u16(0),
    u8(0x0f), // one temporal layer, nested; 4-byte lengths
    u8(units.length),
    ...units.map((unit) => concat(u8(0x80 | (unit[0]! >> 1)), u16(1), u16(unit.length), unit)),
  );
}

/**
 * A HEIF file with these images as its top-level items, item `primary` the
 * primary one. Every image gets an `hvcC` (or `av1C`), an `ispe` and the
 * shared `colr`; a rotation adds an `irot`.
 */
export function makeHeic(images: FixtureImage[], primary = 0): Uint8Array {
  for (const image of images) {
    if (image.width % CTB || image.height % CTB || !image.width || !image.height) {
      throw new Error('fixture images are a whole number of 16 x 16 blocks');
    }
  }
  const vps = videoParameterSet();
  const pps = pictureParameterSet();
  const items = images.map((image, index) => {
    const unit = slice(image);
    return {
      id: index + 1,
      image,
      config:
        image.coding === 'av01'
          ? box('av1C', u8(0x81, 0x00, 0x0c, 0x00))
          : hevcConfiguration([vps, sequenceParameterSet(image.width, image.height), pps]),
      data: concat(u32(unit.length), unit),
    };
  });

  const properties: Uint8Array[] = [box('colr', fourcc('nclx'), u16(1), u16(13), u16(6), u8(0x80))];
  const associations = items.map((item) => {
    properties.push(item.config);
    const list: [number, boolean][] = [
      [properties.length, true],
      [properties.length + 1, false],
      [1, false],
    ];
    properties.push(fullBox('ispe', 0, u32(item.image.width), u32(item.image.height)));
    if (item.image.rotation) {
      properties.push(box('irot', u8(item.image.rotation / 90)));
      list.push([properties.length, true]);
    }
    return { id: item.id, list };
  });
  const iprp = box(
    'iprp',
    box('ipco', ...properties),
    fullBox(
      'ipma',
      0,
      u32(associations.length),
      ...associations.map(({ id, list }) =>
        concat(
          u16(id),
          u8(list.length),
          ...list.map(([index, essential]) => u8((essential ? 0x80 : 0) | index)),
        ),
      ),
    ),
  );
  const iinf = fullBox(
    'iinf',
    0,
    u16(items.length),
    ...items.map((item) =>
      fullBox('infe', 2, u16(item.id), u16(0), fourcc(item.image.coding ?? 'hvc1'), u8(0)),
    ),
  );
  const head = (offsets: number[]) =>
    concat(
      box('ftyp', fourcc('heic'), u32(0), fourcc('mif1'), fourcc('heic')),
      fullBox(
        'meta',
        0,
        fullBox('hdlr', 0, u32(0), fourcc('pict'), u32(0), u32(0), u32(0), u8(0)),
        fullBox('pitm', 0, u16(items[primary]!.id)),
        fullBox(
          'iloc',
          0,
          u8(0x44, 0x00), // 4-byte offsets and lengths
          u16(items.length),
          ...items.map((item, index) =>
            concat(u16(item.id), u16(0), u16(1), u32(offsets[index]!), u32(item.data.length)),
          ),
        ),
        iinf,
        iprp,
      ),
    );
  let at = head(items.map(() => 0)).length + 8;
  const offsets = items.map((item) => {
    const offset = at;
    at += item.data.length;
    return offset;
  });
  return concat(head(offsets), box('mdat', ...items.map((item) => item.data)));
}

/**
 * A small EXI encoder for tests (EXI 1.0, schema-less, built-in grammars with their learned
 * productions, string tables): bit-packed or byte-aligned, with or without the EXI Options in the
 * header. Comments, PIs, prefixes and compression are not written.
 */

const XML_NS = 'http://www.w3.org/XML/1998/namespace';
const XSI_NS = 'http://www.w3.org/2001/XMLSchema-instance';

const bitsFor = (m) => (m <= 1 ? 0 : 32 - Math.clz32(m - 1));

/** Bit writer. */
class Writer {
  constructor(aligned) {
    this.aligned = aligned;
    this.bitList = [];
  }

  bits(n, v) {
    for (let i = n - 1; i >= 0; i--) this.bitList.push(Math.floor(v / 2 ** i) % 2);
  }

  nbit(n, v) {
    if (n === 0) return;
    if (!this.aligned) { this.bits(n, v); return; }
    for (let i = 0; i < Math.ceil(n / 8); i++) this.bits(8, Math.floor(v / 256 ** i) % 256);
  }

  uint(v) {
    do {
      const low = v % 128;
      v = Math.floor(v / 128);
      this.bits(8, low + (v > 0 ? 128 : 0));
    } while (v > 0);
  }

  chars(s) {
    for (const c of s) this.uint(c.codePointAt(0));
  }

  align() {
    while (this.bitList.length % 8) this.bitList.push(0);
  }

  bytes() {
    this.align();
    const out = new Uint8Array(this.bitList.length / 8);
    for (let i = 0; i < this.bitList.length; i++) out[i >> 3] |= this.bitList[i] << (7 - (i & 7));
    return out;
  }
}

/**
 * Encodes an element tree as an EXI stream.
 * @param {object} root Element: {uri, local, attrs: [[uri, local, value]], children: (element|string)[]}.
 * @param {{aligned?: boolean, options?: boolean, cookie?: boolean}} [opts] Byte-alignment; EXI
 *   Options in the header (alignment byte when aligned, else an empty header document); "$EXI".
 * @returns {Uint8Array} EXI stream.
 */
export function encodeExi(root, opts = {}) {
  const w = new Writer(false);
  if (opts.cookie) w.bits(32, 0x24455849);
  w.bits(2, 2);
  w.bits(1, opts.options ? 1 : 0);
  w.bits(5, 0);
  if (opts.options) {
    w.bits(1, 0); // SE (header)
    if (opts.aligned) {
      w.bits(2, 0); // lesscommon
      w.bits(2, 0); // uncommon
      w.bits(3, 0); // alignment
      w.bits(1, 0); // byte
      w.bits(3, 4); // EE of uncommon
      w.bits(2, 2); // EE of lesscommon
      w.bits(2, 2); // EE of header
    } else {
      w.bits(2, 3); // EE of header
    }
  }
  if (opts.aligned) w.align();
  w.aligned = !!opts.aligned;

  const uris = ['', XML_NS, XSI_NS];
  const names = [[], ['base', 'id', 'lang', 'space'], ['nil', 'type']];
  const local = new Map();
  const global = [];
  const grammars = new Map();
  // A String literal (7.1.10): its length first.
  const literal = (s, extra) => { w.uint([...s].length + extra); w.chars(s); };
  const uriLiteral = (u) => {
    const i = uris.indexOf(u);
    w.nbit(bitsFor(uris.length + 1), i + 1);
    if (i >= 0) return i;
    literal(u, 0);
    uris.push(u);
    names.push([]);
    return uris.length - 1;
  };
  const qname = (u, l) => {
    const ui = uriLiteral(u);
    const list = names[ui];
    const i = list.indexOf(l);
    if (i >= 0) { w.uint(0); w.nbit(bitsFor(list.length), i); } else { literal(l, 1); list.push(l); }
    return ui;
  };
  const value = (key, v) => {
    const list = local.get(key) ?? [];
    const li = list.indexOf(v);
    if (li >= 0) { w.uint(0); w.nbit(bitsFor(list.length), li); return; }
    const gi = global.indexOf(v);
    if (gi >= 0) { w.uint(1); w.nbit(bitsFor(global.length), gi); return; }
    literal(v, 2);
    if (v.length) { list.push(v); local.set(key, list); global.push(v); }
  };
  const grammar = (key) => {
    if (!grammars.has(key)) grammars.set(key, { start: [], content: [] });
    return grammars.get(key);
  };
  const same = (a, b) => a.t === b.t && a.u === b.u && a.local === b.local;
  /**
   * Writes an event: a learned production if there is one, else the generic one (and learns).
   * @param {object} g Grammar.
   * @param {boolean} start In StartTagContent.
   * @param {object} ev Event {t, u?, local?}.
   * @returns {boolean} True if a learned production was used.
   */
  const event = (g, start, ev) => {
    const list = start ? g.start : g.content;
    const i = list.findIndex((p) => same(p, ev));
    const fixed = start ? 1 : 2; // StartTagContent: the group; ElementContent: EE, the group
    const first = list.length + fixed;
    if (i >= 0) { w.nbit(bitsFor(first), i); return true; }
    if (!start && ev.t === 'EE') { w.nbit(bitsFor(first), list.length); return true; }
    w.nbit(bitsFor(first), first - 1);
    const group = start ? ['EE', 'AT*', 'SE*', 'CH'] : ['SE*', 'CH'];
    const kind = ev.t === 'AT' ? 'AT*' : ev.t === 'SE' ? 'SE*' : ev.t;
    w.nbit(bitsFor(group.length), group.indexOf(kind));
    if (ev.t !== 'EE' || start) list.unshift({ ...ev });
    return false;
  };
  const element = (el) => {
    const g = grammar(`${el.uri}:${el.local}`);
    let start = true;
    for (const [au, al, av] of el.attrs ?? []) {
      const known = event(g, true, { t: 'AT', u: au, local: al });
      if (!known) qname(au, al);
      value(`${au}:${al}`, av);
    }
    for (const c of el.children ?? []) {
      if (typeof c === 'string') {
        event(g, start, { t: 'CH' });
        value(`${el.uri}:${el.local}`, c);
      } else {
        const known = event(g, start, { t: 'SE', u: c.uri, local: c.local });
        if (!known) qname(c.uri, c.local);
        element(c);
      }
      start = false;
    }
    event(g, start, { t: 'EE' });
  };
  qname(root.uri, root.local); // DocContent: SE (*) has a zero-bit event code
  element(root);
  return w.bytes();
}

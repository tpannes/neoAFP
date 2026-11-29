/**
 * XMP metadata as shown in the Details panels (FR-038): the structure view's Details for a
 * Metadata Object or an image or PDF object carrying XMP, and the File tab for all packets of the
 * file. One packet shows where it comes from (Metadata Object or embedded in JPEG, PNG, TIFF or
 * PDF), its format and compression, what it belongs to, its properties as a table ("prefix:name",
 * the namespace in the tooltip; arrays one value per line, language alternatives with their
 * language) and, folded, the XML text: colored, and indented on request.
 */

import { t } from '../i18n/i18n.js';
import { tokenizeXml, formatXml } from '../xml-tokens.js';

/** Longest XML text shown (the rest is cut, the properties are complete). */
const RAW_LIMIT = 20000;

/**
 * Creates an element with text.
 * @param {string} tag Tag name.
 * @param {string} [text] Text.
 * @param {string} [className] Class.
 * @returns {HTMLElement} Element.
 */
function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined && text !== null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

/**
 * Names where a packet comes from.
 * @param {{source: string}} packet XMP packet.
 * @returns {string} E.g. "Metadata Object" or "Embedded in JPEG".
 */
function sourceText(packet) {
  return packet.source === 'metadataObject' ? t('xmp.source.metadataObject') : t('xmp.source.embedded', { format: packet.source.toUpperCase() });
}

/**
 * Names what a packet belongs to.
 * @param {{ownerType: string, ownerName: string|null, pageNumber: number|null}} packet XMP packet.
 * @returns {string} E.g. "Page 3 (PAGE0003)".
 */
export function xmpOwnerText(packet) {
  const name = packet.ownerName?.trim() || null;
  if (packet.ownerType === 'file') return t('xmp.owner.file');
  if (packet.ownerType === 'page' && packet.pageNumber) return t('xmp.owner.page', { page: packet.pageNumber }) + (name ? ` (${name})` : '');
  const kind = t(`xmp.owner.${['document', 'pageGroup', 'printFile', 'overlay', 'resource', 'formMap', 'mediumMap', 'image', 'graphics', 'barCode', 'text', 'objectContainer'].includes(packet.ownerType) ? packet.ownerType : 'object'}`);
  return name ? `${kind} ${name}` : kind;
}

/**
 * Fills a pre with colored XML: one span per part, set as text (never as HTML).
 * @param {HTMLElement} pre Target.
 * @param {string} xml XML text.
 */
function fillXml(pre, xml) {
  const text = xml.length > RAW_LIMIT ? `${xml.slice(0, RAW_LIMIT)}\n…` : xml;
  const frag = document.createDocumentFragment();
  for (const part of tokenizeXml(text)) {
    frag.append(part.type === 'text' ? part.text : el('span', part.text, `xml-${part.type}`));
  }
  pre.replaceChildren(frag);
}

/**
 * Builds the folded XML text with its "Format" switch (shown only when indenting changes it).
 * @param {string} rawText XML text of the packet.
 * @returns {HTMLElement} Details element.
 */
function rawBlock(rawText) {
  const raw = el('details', undefined, 'xmp-raw');
  raw.append(el('summary', t('xmp.raw')));
  const pre = el('pre', undefined, 'mono xml-text');
  let formatted = null;
  raw.addEventListener('toggle', () => {
    if (!raw.open || pre.firstChild) return;
    fillXml(pre, rawText);
    formatted = formatXml(rawText);
    if (formatted === rawText.trim()) return;
    const label = el('label', undefined, 'xmp-pretty');
    const box = el('input');
    box.type = 'checkbox';
    box.addEventListener('change', () => fillXml(pre, box.checked ? formatted : rawText));
    label.append(box, ` ${t('xmp.pretty')}`);
    pre.before(label);
  });
  raw.append(pre);
  return raw;
}

/**
 * Builds the value cell of a property.
 * @param {{value?: string, values?: string[], languages?: (string|null)[]}} p Property.
 * @returns {HTMLElement} Cell.
 */
function valueCell(p) {
  const td = el('td', undefined, 'mono');
  if (!p.values) {
    td.textContent = p.value ?? '';
    return td;
  }
  const lines = el('div', undefined, 'detail-lines');
  p.values.forEach((v, i) => {
    const line = el('div');
    const lang = p.languages?.[i];
    if (lang) line.append(el('span', lang, 'xmp-lang'), ' ');
    line.append(v);
    lines.append(line);
  });
  td.append(lines);
  return td;
}

/**
 * Shows one XMP packet.
 * @param {object} packet Data-model XmpPacket (getXmp, getFieldXmp).
 * @param {{owner?: boolean}} [options] `owner`: name what the packet belongs to (File tab).
 * @returns {HTMLElement} The packet's facts, properties and XML text.
 */
export function xmpBlock(packet, { owner = false } = {}) {
  const box = el('div', undefined, 'xmp-block');
  const dl = el('dl', undefined, 'detail-facts');
  const rows = [
    ['xmp.name', packet.name?.trim() || null],
    ['xmp.owner', owner ? xmpOwnerText(packet) : null],
    ['xmp.source', sourceText(packet)],
    ['xmp.format', packet.format],
    ['xmp.compression', packet.compression && packet.compression !== 'NONE' ? packet.compression : null],
  ];
  for (const [key, value] of rows) if (value) dl.append(el('dt', t(key)), el('dd', value));
  box.append(dl);
  if (packet.encrypted) {
    box.append(el('p', t('xmp.encrypted'), 'detail-note'));
    if (packet.alternateText) box.append(el('p', packet.alternateText));
    return box;
  }
  if (packet.properties.length) {
    const table = el('table', undefined, 'param-table xmp-properties');
    for (const p of packet.properties) {
      const tr = el('tr');
      const th = el('th', p.prefix ? `${p.prefix}:${p.name}` : p.name);
      th.title = p.namespace;
      tr.append(th, valueCell(p));
      table.append(tr);
    }
    box.append(table);
  } else {
    box.append(el('p', t(packet.format === 'XMP' ? 'xmp.noProperties' : 'xmp.otherFormat', { format: packet.format ?? '?' }), 'detail-note'));
  }
  if (packet.rawText) box.append(rawBlock(packet.rawText));
  return box;
}

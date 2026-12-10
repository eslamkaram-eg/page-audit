#!/usr/bin/env node
/**
 * Page audit — checks the things that are cheap to check and expensive to miss.
 *
 *   node audit.mjs https://example.com
 *   node audit.mjs ./fixtures/good.html ./fixtures/bad.html
 *
 * No dependencies: it fetches the page, reads the HTML, and applies a fixed set
 * of rules. Exit code is 1 when a critical rule fails, so it can run in CI.
 */
import { readFileSync } from 'node:fs';

export const RULES = [
  { id: 'title', level: 'critical', test: (p) => p.title && p.title.trim().length >= 10 && p.title.trim().length <= 65, why: 'A page needs a title between 10 and 65 characters; search results cut longer ones.' },
  { id: 'lang', level: 'critical', test: (p) => !!p.lang, why: 'The <html> tag needs a lang attribute, or screen readers read Arabic with an English voice.' },
  { id: 'dir', level: 'warn', test: (p) => !!p.dir, why: 'Arabic pages should say dir="rtl" on <html> rather than setting direction per element.' },
  { id: 'viewport', level: 'critical', test: (p) => /width=device-width/.test(p.viewport || ''), why: 'Without a viewport meta tag a phone renders the page at desktop width.' },
  { id: 'h1', level: 'critical', test: (p) => p.h1.length === 1, why: 'Exactly one h1: none leaves the page without a heading, several make the outline meaningless.' },
  { id: 'heading-order', level: 'warn', test: (p) => p.headingJumps.length === 0, why: 'Heading levels should not skip, e.g. h2 straight to h4.' },
  { id: 'img-alt', level: 'critical', test: (p) => p.imagesMissingAlt === 0, why: 'Every image needs alt text, or nothing is announced for it.' },
  { id: 'label', level: 'critical', test: (p) => p.inputsWithoutLabel === 0, why: 'Every input needs a label; a placeholder is not a label.' },
  { id: 'button-name', level: 'critical', test: (p) => p.namelessButtons === 0, why: 'A button with only an icon needs an aria-label, otherwise it is announced as "button".' },
  { id: 'link-text', level: 'warn', test: (p) => p.vagueLinks === 0, why: 'Links called "here" or "read more" make no sense read out of context.' },
  { id: 'desc', level: 'warn', test: (p) => !!p.description, why: 'A meta description is what search results show under the title.' },
  { id: 'og', level: 'warn', test: (p) => !!p.ogTitle && !!p.ogImage, why: 'Without og:title and og:image a shared link shows a bare URL.' },
  { id: 'charset', level: 'critical', test: (p) => !!p.charset, why: 'Arabic text without a declared charset can render as question marks.' },
  { id: 'size', level: 'warn', test: (p) => p.bytes < 300000, why: 'Pages over about 300 KB of HTML are usually shipping something that belongs in a file.' },
];

export function parsePage(html, bytes) {
  const get = (re) => { const m = html.match(re); return m ? m[1] : ''; };
  const attrs = (tag) => {
    const out = {};
    const re = /([a-zA-Z-:]+)\s*=\s*"([^"]*)"|([a-zA-Z-:]+)\s*=\s*'([^']*)'/g;
    let m;
    while ((m = re.exec(tag))) out[(m[1] || m[3]).toLowerCase()] = m[2] !== undefined ? m[2] : m[4];
    return out;
  };
  const htmlTag = (html.match(/<html[^>]*>/i) || [''])[0];
  const htmlAttrs = attrs(htmlTag);

  const headings = [...html.matchAll(/<h([1-6])[^>]*>/gi)].map((m) => Number(m[1]));
  const headingJumps = [];
  for (let i = 1; i < headings.length; i++) {
    if (headings[i] - headings[i - 1] > 1) headingJumps.push('h' + headings[i - 1] + '→h' + headings[i]);
  }

  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => attrs(m[0]));
  const imagesMissingAlt = imgs.filter((a) => a.alt === undefined).length;

  // A label can point at an input with for="id", or simply wrap it. Both count.
  const labelBlocks = [...html.matchAll(/<label\b[^>]*>([\s\S]*?)<\/label>/gi)];
  const labelSpans = labelBlocks.map((m) => [m.index, m.index + m[0].length]);
  const labelledIds = new Set(
    [...html.matchAll(/<label\b[^>]*>/gi)].map((m) => attrs(m[0]).for).filter(Boolean)
  );
  const insideLabel = (pos) => labelSpans.some(([a, b]) => pos >= a && pos < b);
  const inputs = [...html.matchAll(/<input\b[^>]*>/gi)].map((m) => ({ pos: m.index, a: attrs(m[0]) }))
    .filter(({ a }) => !['hidden', 'submit', 'button', 'reset', 'file'].includes((a.type || '').toLowerCase()) && a.hidden === undefined);
  const inputsWithoutLabel = inputs.filter(({ pos, a }) => !(a.id && labelledIds.has(a.id)) && !a['aria-label'] && !insideLabel(pos)).length;

  const buttons = [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)];
  const namelessButtons = buttons.filter((m) => {
    const a = attrs(m[1]);
    const text = m[2].replace(/<[^>]*>/g, '').trim();
    return !text && !a['aria-label'] && !a.title;
  }).length;

  const links = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)];
  const vague = ['here', 'read more', 'more', 'click here', 'link', 'هنا', 'اقرأ المزيد', 'المزيد'];
  const vagueLinks = links.filter((m) => {
    const text = m[2].replace(/<[^>]*>/g, '').trim().toLowerCase();
    const a = attrs(m[1]);
    return text && vague.includes(text) && !a['aria-label'];
  }).length;

  return {
    title: get(/<title[^>]*>([\s\S]*?)<\/title>/i),
    lang: htmlAttrs.lang || '',
    dir: htmlAttrs.dir || '',
    charset: /<meta[^>]+charset/i.test(html) ? 'declared' : '',
    viewport: (html.match(/<meta[^>]+name=["']viewport["'][^>]*>/i) || [''])[0],
    description: get(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)/i),
    ogTitle: get(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']*)/i),
    ogImage: get(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']*)/i),
    h1: [...html.matchAll(/<h1[^>]*>/gi)],
    headings, headingJumps, imagesMissingAlt, inputsWithoutLabel, namelessButtons, vagueLinks,
    bytes,
  };
}

export function audit(html, bytes) {
  const page = parsePage(html, bytes);
  const results = RULES.map((r) => ({
    id: r.id, level: r.level, ok: !!r.test(page), why: r.why,
  }));
  const critical = results.filter((r) => !r.ok && r.level === 'critical').length;
  const warn = results.filter((r) => !r.ok && r.level === 'warn').length;
  return { page, results, critical, warn, passed: results.filter((r) => r.ok).length, total: results.length };
}

export function report(name, r) {
  const lines = [];
  lines.push(`${name}`);
  lines.push(`  ${r.passed}/${r.total} checks passed — ${r.critical} critical, ${r.warn} warnings`);
  for (const x of r.results) {
    if (x.ok) continue;
    lines.push(`  ${x.level === 'critical' ? 'FAIL' : 'warn'}  ${x.id}: ${x.why}`);
  }
  if (r.critical === 0 && r.warn === 0) lines.push('  clean');
  return lines.join('\n');
}

async function load(target) {
  if (/^https?:\/\//i.test(target)) {
    const res = await fetch(target, { redirect: 'follow' });
    const html = await res.text();
    return { html, bytes: Buffer.byteLength(html), status: res.status };
  }
  const html = readFileSync(target, 'utf8');
  return { html, bytes: Buffer.byteLength(html), status: 200 };
}

async function main() {
  const targets = process.argv.slice(2);
  if (!targets.length) {
    console.error('usage: node audit.mjs <url|file> [more...]');
    process.exit(2);
  }
  let failed = false;
  for (const t of targets) {
    try {
      const { html, bytes, status } = await load(t);
      if (status >= 400) { console.log(`${t}\n  HTTP ${status}`); failed = true; continue; }
      const r = audit(html, bytes);
      console.log(report(t, r));
      if (r.critical > 0) failed = true;
    } catch (e) {
      console.log(`${t}\n  could not read: ${e.message}`);
      failed = true;
    }
  }
  process.exit(failed ? 1 : 0);
}

if (import.meta.url === `file://${process.argv[1]}`) main();

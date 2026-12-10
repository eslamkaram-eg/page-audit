# Page audit

A command line check for the fourteen things that are cheap to test and expensive to miss on a web page: title, language, direction, viewport, headings, image alt text, form labels, button names, link text, meta description, Open Graph tags, charset and page size.

```bash
node audit.mjs https://example.com
node audit.mjs https://example.com ./fixtures/bad.html
```

No dependencies. It fetches the page, reads the HTML and applies the rules. Exit code is 1 when a critical rule fails, so it drops straight into CI.

## The problem

Accessibility and SEO problems are invisible until someone complains: an image with no alt text, a date field with no label, a page that says `lang="en"` while the content is Arabic so a screen reader reads it with the wrong voice. Reviewing that by hand on every page is the first thing that gets skipped when a deadline moves.

## What it does

Each rule is one line in `RULES`, with a level: **critical** fails the run, **warn** does not.

| rule | level | what it catches |
|---|---|---|
| title | critical | missing, under 10 or over 65 characters |
| lang | critical | no `lang` on `<html>` |
| dir | warn | Arabic page without `dir="rtl"` |
| viewport | critical | no `width=device-width` |
| h1 | critical | zero or more than one `h1` |
| heading-order | warn | `h1` straight to `h4` |
| img-alt | critical | an `<img>` with no `alt` attribute |
| label | critical | an input with no label and no `aria-label` |
| button-name | critical | a button with only an icon |
| link-text | warn | links called "here" or "اقرأ المزيد" |
| desc | warn | no meta description |
| og | warn | no `og:title` or `og:image` |
| charset | critical | no declared charset |
| size | warn | HTML over about 300 KB |

A label counts whether it points at the input with `for="id"` or wraps it, which is the case that catches naive checkers.

## Real output

```
$ node audit.mjs https://jamesronaldo4711-pixel.github.io/mawid-booking/
https://jamesronaldo4711-pixel.github.io/mawid-booking/
  12/14 checks passed — 1 critical, 1 warnings
  FAIL  label: Every input needs a label; a placeholder is not a label.
  warn  og: Without og:title and og:image a shared link shows a bare URL.
```

That failure is real: the date picker in that app is a bare `<input type="date">` with no label, and I found it with this tool on my own live page. The Open Graph warning is real too.

## Tests

```bash
node test.mjs
```

Five tests: a clean fixture must pass every rule, a wrapping label must be recognised (so the false positive cannot come back), a deliberately broken fixture must fail the ten rules it breaks, a heading jump must be reported, and a page over the size limit must produce a warning without failing the run.

## Notes

- The HTML is read with regular expressions rather than a full parser. That is a deliberate trade: no dependencies, and the rules only look at tags and attributes, not at document structure.
- Adding a rule means adding one object to `RULES`; the report and the exit code follow automatically.
- The tool reads public pages. It does not log in anywhere and sends no form data.

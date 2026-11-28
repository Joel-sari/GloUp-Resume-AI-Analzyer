// Small, dependency-free HTML → plain text helpers. Job descriptions come back
// as HTML (sometimes HTML that was itself entity-encoded, like Greenhouse's),
// and the analysis prompt and the form both want readable text.

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
  hellip: "…", bull: "•", middot: "·", copy: "©", reg: "®", trade: "™", euro: "€", pound: "£",
};

/** Decode &amp;, &#39;, &#x2019; and friends. Unknown entities are left as they are. */
export const decodeEntities = (text: string) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === "#") {
      const hex = entity[1].toLowerCase() === "x";
      const code = parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : match;
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
  });

const BLOCK_TAGS = "p|div|section|article|aside|main|h[1-6]|ul|ol|li|tr|table|blockquote|dl|dt|dd|pre|figure";

/** Readable text from an HTML fragment: paragraphs become lines, <li> becomes "• ". */
export const htmlToText = (html: string) => {
  let text = html
    // drop things that are never content
    .replace(/<(script|style|noscript|svg|template|iframe|button|select)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    // structure → line breaks
    .replace(/<li\b[^>]*>/gi, "\n• ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(new RegExp(`</?(?:${BLOCK_TAGS})\\b[^>]*>`, "gi"), "\n")
    // everything else (spans, links, bold…) just goes
    .replace(/<[^>]+>/g, "");

  text = decodeEntities(text);
  return text
    .replace(/[ \t ​]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/•\s*\n+(?=[^\n•])/g, "• ") // <li><p>text</p></li> → "• text"
    .replace(/\n•\s*(?=\n|$)/g, "") // empty bullets
    .replace(/\n{2,}(?=• )/g, "\n") // no blank lines inside a list
    .replace(/\n{3,}/g, "\n\n")
    .trim();
};

/** Plain text that might secretly be HTML (some APIs and JSON-LD blocks mix them). */
export const toPlainText = (value: string) => {
  // entity-encoded HTML (&lt;p&gt;) has to be decoded before the tags can be stripped
  const html = /&lt;\/?[a-z]/i.test(value) ? decodeEntities(value) : value;
  return /<\/?[a-z][^>]*>/i.test(html) ? htmlToText(html) : decodeEntities(html).trim();
};

/**
 * Return the URL only when it is a plain http(s) link, otherwise undefined.
 *
 * News items come from external RSS feeds, so their `link` and `image` are
 * untrusted input. React does not sanitize `href` or `src`, so a feed item
 * carrying a `javascript:` URL would run script in our origin the moment a
 * visitor clicks through. DOMPurify guards the article body, but not these
 * attributes, so anything that renders a feed URL as an href or src must pass
 * it through here first.
 *
 * Relative and scheme-less values throw in the URL parser and come back as
 * undefined, which is correct here: feed links and images are always absolute.
 */
export function safeHttpUrl(url: string | null | undefined): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return undefined;
  }
  return parsed.protocol === 'https:' || parsed.protocol === 'http:'
    ? parsed.href
    : undefined;
}

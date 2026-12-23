/** Attributes for a link that may leave the site: those that do open in a new tab. */
export const outward = (href: string) =>
  href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {}

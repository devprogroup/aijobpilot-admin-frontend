/** Where the crawler fleet (job crawlers, company crawlers, their types, runs and settings) is
 * managed, from VITE_CRAWLER_FLEET at build time:
 * - "remote" (production): on the operator's machine, so this admin has no crawler pages and
 *   Companies is the companies list only;
 * - "local": this is the fleet's admin on that machine, without production's crawled jobs and
 *   manual uploads;
 * - unset: everything, on one database. */
const mode = import.meta.env.VITE_CRAWLER_FLEET?.trim().toLowerCase();

/** The fleet's pages: crawlers, company crawlers, crawler types and settings, the dashboard's
 * crawler summary. */
export const hasCrawlerPages = mode !== "remote";

/** Production's crawled jobs and manual uploads. */
export const hasCrawledJobPages = mode !== "remote" && mode !== "local";

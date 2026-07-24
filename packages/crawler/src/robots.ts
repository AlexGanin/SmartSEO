import robotsParser from 'robots-parser';

export interface ParsedRobots {
  isAllowed(url: string, userAgent: string): boolean;
  sitemaps: readonly string[];
}

export function parseRobots(robotsUrl: string, body: string): ParsedRobots {
  const parser = robotsParser(robotsUrl, body);
  const sitemaps = [...new Set(parser.getSitemaps())];
  return {
    isAllowed(url, userAgent) {
      return parser.isAllowed(url, userAgent) !== false;
    },
    sitemaps,
  };
}

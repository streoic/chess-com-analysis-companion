export function isAllowedChessComUrl(url: string | undefined): boolean {
  if (!url) return false;

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }

  if (!/(^|\.)chess\.com$/i.test(parsed.hostname)) return false;

  const p = parsed.pathname.toLowerCase();

  return (
    p === '/analysis' ||
    p.startsWith('/analysis/') ||
    p.startsWith('/study') ||
    p.startsWith('/practice') ||
    p.startsWith('/lessons') ||
    p.startsWith('/play/computer')
  );
}

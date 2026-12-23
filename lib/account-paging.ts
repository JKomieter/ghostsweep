/**
 * Paging for the Accounts list. Counts, the privacy score and filters work on
 * every account; only the rows sent back are one page.
 */
export const ACCOUNTS_PAGE_SIZE = 25;
export const ACCOUNTS_MAX_PAGE_SIZE = 100;

export type Paging = { page: number; pageSize: number } | null;

/** ?page=2&pageSize=25. No page means no paging (the whole list). */
export function parsePaging(params: URLSearchParams): Paging {
  const rawPage = params.get("page");
  if (rawPage === null) return null;
  const page = Math.max(1, Math.floor(Number(rawPage)) || 1);
  const rawSize = Math.floor(Number(params.get("pageSize"))) || ACCOUNTS_PAGE_SIZE;
  const pageSize = Math.min(ACCOUNTS_MAX_PAGE_SIZE, Math.max(1, rawSize));
  return { page, pageSize };
}

/** The rows of one page. A page past the end shows the last page instead of nothing. */
export function pageOf<T>(rows: T[], paging: Paging) {
  if (!paging) return { rows, page: 1, pageSize: rows.length, pageCount: 1 };
  const pageCount = Math.max(1, Math.ceil(rows.length / paging.pageSize));
  const page = Math.min(paging.page, pageCount);
  const start = (page - 1) * paging.pageSize;
  return { rows: rows.slice(start, start + paging.pageSize), page, pageSize: paging.pageSize, pageCount };
}

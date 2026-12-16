export type NewsRecord = {
  id: number;
  title: string;
  content: string;
  isImportant: boolean | null;
  isPublished: boolean | null;
  createdAt: Date | string | null;
};

export type NewsDraft = {
  title: string;
  content: string;
  isImportant: boolean;
  isPublished: boolean;
};
export type NewsStatus = "all" | "published" | "draft";
export type NewsPage = { data: NewsRecord[]; total: number };

export function newsDraft(item?: NewsRecord): NewsDraft {
  return {
    title: item?.title ?? "",
    content: item?.content ?? "",
    isImportant: Boolean(item?.isImportant),
    isPublished: item?.isPublished !== false,
  };
}

export function newsDraftChanged(draft: NewsDraft, original: NewsDraft) {
  return draft.title !== original.title || draft.content !== original.content ||
    draft.isImportant !== original.isImportant || draft.isPublished !== original.isPublished;
}

export function createNewsPayload(draft: NewsDraft) {
  return { title: draft.title, content: draft.content, isImportant: draft.isImportant, isPublished: true };
}

export function updateNewsPayload(id: number, draft: NewsDraft) {
  return { id, title: draft.title, content: draft.content, isImportant: draft.isImportant, isPublished: draft.isPublished };
}

export function filterNews(items: readonly NewsRecord[], status: NewsStatus, search: string) {
  const needle = search.trim().toLocaleLowerCase();
  return items.filter(item =>
    (status === "all" || (status === "published" ? item.isPublished !== false : item.isPublished === false)) &&
    (!needle || `${item.title}\n${item.content}`.toLocaleLowerCase().includes(needle)));
}

/** Uses only the existing admin list read contract. Never return a partial list as complete. */
export async function loadCompleteNews(
  fetchPage: (input: { page: number; limit: number }) => Promise<NewsPage>,
  signal?: AbortSignal,
): Promise<NewsRecord[]> {
  const items: NewsRecord[] = [];
  const ids = new Set<number>();
  let expectedTotal: number | undefined;
  for (let page = 1; ; page += 1) {
    signal?.throwIfAborted();
    const result = await fetchPage({ page, limit: 100 });
    signal?.throwIfAborted();
    expectedTotal ??= result.total;
    if (!Number.isInteger(result.total) || result.total < 0 || result.total !== expectedTotal) {
      throw new Error("公告清單已變動，請重新查詢後再篩選。");
    }
    for (const item of result.data) {
      if (ids.has(item.id)) throw new Error("公告清單已變動，請重新查詢後再篩選。");
      ids.add(item.id);
      items.push(item);
    }
    if (items.length === expectedTotal) return items;
    if (items.length > expectedTotal || result.data.length < 100) {
      throw new Error("公告清單尚未完整讀取，請重新查詢後再篩選。");
    }
  }
}

export function NewsPreview({ draft }: { draft: NewsDraft }) {
  return <article className="min-w-0 space-y-4 rounded-lg border p-4 sm:p-6" aria-label="公告內容預覽">
    <div className="flex flex-wrap gap-2 text-sm">
      <span className="rounded-full bg-muted px-3 py-1">{draft.isPublished ? "已發布" : "草稿"}</span>
      {draft.isImportant && <span className="rounded-full bg-primary/10 px-3 py-1 font-medium text-primary">重要公告</span>}
    </div>
    <h3 className="break-words text-xl font-semibold">{draft.title || "尚未填寫標題"}</h3>
    <div className="whitespace-pre-wrap break-words leading-relaxed">{draft.content || "尚未填寫內容"}</div>
  </article>;
}

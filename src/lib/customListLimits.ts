// The limits and shapes the list forms need, without the schemas: a client component importing from
// src/lib/customLists.ts would ship zod to the browser. That file re-exports everything here.
export const LIST_NAME_MAX = 60;
export const MAX_LISTS = 50;
export const MAX_LIST_ITEMS = 500;
export const LIST_PAGE_SIZE = 20;

export type ListForTitle = { id: string; name: string; itemCount: number; hasTitle: boolean };
export type ListSummary = { id: string; name: string; itemCount: number; posters: (string | null)[]; shared: boolean };

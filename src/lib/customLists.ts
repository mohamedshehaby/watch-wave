import { z } from "zod";

// Shared by the server actions and the forms; a "use server" file can only export async functions.
export const LIST_NAME_MAX = 60;
export const MAX_LISTS = 50;
export const MAX_LIST_ITEMS = 500;
export const LIST_PAGE_SIZE = 20;

// NFKC + collapsed whitespace, so "Cafe\u0301"/"Café" and "My  list"/"My list" are the same name.
export const listNameSchema = z
  .string()
  .transform((s) => s.normalize("NFKC").replace(/\s+/g, " ").trim())
  .pipe(z.string().min(1).max(LIST_NAME_MAX));

// The unique key (`CustomList.nameKey`, TEXT): lower-casing can lengthen a string ("İ" -> "i̇"), so it is not capped.
export const listNameKey = (name: string) => name.toLowerCase();

// List ids are Prisma cuids, not numbers, so parseId does not apply.
export const listIdSchema = z.cuid();

// A bad page is page 1; no list holds more than MAX_LIST_ITEMS, so never skip past its last possible page.
export const clampListPage = (page: number) =>
  Math.min(z.number().int().min(1).catch(1).parse(page), Math.ceil(MAX_LIST_ITEMS / LIST_PAGE_SIZE));

export type ListForTitle = { id: string; name: string; itemCount: number; hasTitle: boolean };
export type ListSummary = { id: string; name: string; itemCount: number; posters: (string | null)[]; shared: boolean };

import { z } from "zod";

// Shared by the server actions and the forms; a "use server" file can only export async functions.
export const LIST_NAME_MAX = 60;
export const MAX_LISTS = 50;
export const MAX_LIST_ITEMS = 500;
export const LIST_PAGE_SIZE = 20;

export const listNameSchema = z.string().trim().min(1).max(LIST_NAME_MAX);

// List ids are Prisma cuids, not numbers, so parseId does not apply.
export const listIdSchema = z.cuid();

import { toast } from "@heroui/react";

export function saveFailedToast(): void {
  toast.danger("Could not save. Try again.");
}

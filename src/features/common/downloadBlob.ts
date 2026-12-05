/** Saves a Blob as a file through a temporary `<a download>`; nothing is navigated to. */
export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  // Revoking at once can cancel the download in some browsers, so the URL lives a little longer.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

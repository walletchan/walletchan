function normalizedText(value: string | null): string {
  return (value || "").replace(/\s+/g, " ").trim().toLowerCase();
}

export function isHtmlElement(value: unknown): value is HTMLElement {
  return (
    typeof value === "object" &&
    value !== null &&
    "style" in value &&
    "hidden" in value
  );
}

export function findInputDataTarget(): {
  container: HTMLElement;
  nativeLabel?: string;
} | null {
  const rawTab = document.getElementById("rawtab");
  if (isHtmlElement(rawTab?.parentElement)) return { container: rawTab.parentElement };

  const inputData = document.getElementById("inputdata");
  const directColumn = inputData?.closest(".col-md-9");
  if (isHtmlElement(directColumn)) return { container: directColumn };

  // Blockscout renders a label/value grid only after "View details".
  // Mount inside the full-width raw snippet so the flex cell, adjacent
  // decoded row and React-owned copy/format controls stay intact.
  for (const snippet of document.querySelectorAll("div > section")) {
    const label = snippet.parentElement?.previousElementSibling;
    if (!label || !isHtmlElement(snippet)) continue;
    const isRawInput = (part: Element) => normalizedText(part.textContent) === "raw input";
    if (
      isRawInput(label) ||
      Array.from(label.querySelectorAll("div, span")).some(isRawInput)
    ) {
      return { container: snippet, nativeLabel: "Blockscout" };
    }
  }

  const labels = document.querySelectorAll(":is(.row, tr) :is(div, dt, th, td, span)");
  for (const label of labels) {
    if (normalizedText(label.textContent) !== "input data:") continue;
    const row = label.closest(".row, tr");
    const value = row?.querySelector(".col-md-9, td:last-child");
    if (isHtmlElement(value)) return { container: value };
  }
  return null;
}

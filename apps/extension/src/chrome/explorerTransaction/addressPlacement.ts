// Only Etherscan moves the label away from the address to its tag row.
export function addressSummary() {
  const heading = document.getElementById("mainaddress");
  const tagRow = heading && document.querySelector<HTMLElement>(
    "#ContentPlaceHolder1_divSummary > div:first-child > div:first-child.d-flex",
  );
  return { heading, tagRow };
}

// Only mirror a genuine address link for the same identity. An ENS name
// replaced inside a native anchor already has the correct click target.
export function badgeLink(element: HTMLElement, address: string, text: Text | null) {
  if (text?.parentElement?.closest("a")) return;
  const link = element instanceof HTMLAnchorElement ? element
    : element.matches(".address-entity") ? element.querySelector<HTMLAnchorElement>("a[href]") : null;
  if (!link || link.origin !== location.origin || link.username || link.password ||
      link.pathname.replace(/\/$/, "").toLowerCase() !== "/address/" + address) return;
  return link;
}

import type { Metadata } from "next";

const title = "WalletChan - EVM Wallet for Web3 | Sign Smarter. Move Faster.";
const description = "WalletChan is a self-custodial Ethereum and EVM browser wallet. Connect to Web3 dapps, swap and bridge, and understand each signature before you approve.";
const image = "https://walletchan.com/og/home-og.png";

export function homeMetadata(url: string): Metadata {
  return {
    title,
    description,
    openGraph: {
      title, description, url, siteName: "WalletChan", type: "website",
      images: [{ url: image, width: 1200, height: 630, alt: "WalletChan" }],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

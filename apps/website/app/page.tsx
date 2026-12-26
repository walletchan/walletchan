import { homeMetadata } from "./home-v2/metadata";
import HomeV2Content from "./home-v2/HomeV2Content";

export const metadata = {
  ...homeMetadata("https://walletchan.com"),
  alternates: { canonical: "https://walletchan.com" },
};

export default function HomePage() {
  return <HomeV2Content />;
}

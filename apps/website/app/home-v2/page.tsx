import { homeMetadata } from "./metadata";
import HomeV2Content from "./HomeV2Content";

export const metadata = homeMetadata("https://walletchan.com/home-v2");

export default function HomeV2Page() {
  return <HomeV2Content />;
}

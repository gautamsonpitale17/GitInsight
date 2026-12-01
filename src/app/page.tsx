import { PortfolioHeatmapSection } from "@/components/portfolio/PortfolioHeatmapSection";
import { HomeSearchHero } from "./home-search-hero";

export default function Home() {
  return (
    <div className="app-page-scroll flex w-full max-w-none flex-col">
      <div className="home-page my-auto w-full max-w-none">
        <HomeSearchHero />
        <PortfolioHeatmapSection />
      </div>
    </div>
  );
}

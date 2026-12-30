import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import { DriveSection } from "@/components/landing/drive-section";
import { Hero } from "@/components/landing/hero";
import { HowItWorks } from "@/components/landing/how-it-works";
import { Safety } from "@/components/landing/safety";
import { Services } from "@/components/landing/services";
import { SiteFooter } from "@/components/landing/site-footer";
import { SiteHeader } from "@/components/landing/site-header";
import { WebAppBand } from "@/components/landing/web-app-band";
import "@/components/landing/landing.css";
import { DEFAULT_SETTINGS } from "@/lib/config";
import { CONNECTED } from "@/lib/firebase/env";
import { getSettings } from "@/lib/server/wallet";

export const metadata: Metadata = {
  title: { absolute: "Maza-Maza: name your price" },
  description: "Rides and deliveries in Port Harcourt and across Rivers State at the price you agree. Drivers keep every naira.",
};

// The build has no database access, so it starts from the standard prices. If a later read fails, Next keeps the last good page.
const settings = () => (CONNECTED && process.env.NEXT_PHASE !== "phase-production-build" ? getSettings() : DEFAULT_SETTINGS);

export default async function Home() {
  "use cache";
  // Prices can change in Admin → Settings, so the page is made again at most every five minutes.
  cacheLife({ stale: 300, revalidate: 300 });
  const { ticketCar, ticketBike } = await settings();
  return (
    <div className="landing">
      <SiteHeader />
      <main id="top">
        <Hero />
        <HowItWorks />
        <Services />
        <DriveSection ticketCar={ticketCar} ticketBike={ticketBike} />
        <Safety />
        <WebAppBand />
      </main>
      <SiteFooter />
    </div>
  );
}

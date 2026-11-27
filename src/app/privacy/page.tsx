import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";
import { PRIVACY } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "What personal data Maza-Maza collects, why, who we share it with, and your rights under the NDPA 2023.",
};

export default function PrivacyPage() {
  return <LegalPage doc={PRIVACY} />;
}

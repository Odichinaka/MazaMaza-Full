import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";
import { TERMS } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "The agreement between you and Maza-Maza for rides, deliveries and driving in Port Harcourt.",
};

export default function TermsPage() {
  return <LegalPage doc={TERMS} />;
}

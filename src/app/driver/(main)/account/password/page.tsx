"use client";

import { Page, PageHeader } from "@/components/app/layout-parts";
import { PasswordForm } from "@/components/app/password-form";

export default function DriverPasswordPage() {
  return (
    <Page>
      <PageHeader title="Password" back="/driver/account/profile" />
      <PasswordForm audience="driver" profileHref="/driver/account/profile" />
    </Page>
  );
}

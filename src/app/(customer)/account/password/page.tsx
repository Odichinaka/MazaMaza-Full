"use client";

import { Page, PageHeader } from "@/components/app/layout-parts";
import { PasswordForm } from "@/components/app/password-form";

export default function CustomerPasswordPage() {
  return (
    <Page>
      <PageHeader title="Password" back="/account/profile" />
      <PasswordForm audience="customer" profileHref="/account/profile" />
    </Page>
  );
}

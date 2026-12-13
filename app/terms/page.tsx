import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { env } from '@/server/infra/config/env';

import { LegalPageShell } from '@/features/legal/legal-page';

export const metadata: Metadata = { title: 'Terms of Service' };

const SUPPORT_EMAIL = 'zhaoguiyang18@outlook.com';

export default function TermsPage() {
  if (!env.BILLING_ENABLED) {
    notFound();
  }

  return (
    <LegalPageShell title="Terms of Service" updated="Last updated: December 13, 2026">
      <section className="flex flex-col gap-3">
        <h2>The hosted service</h2>
        <p>
          Gloaming Reader&apos;s source code is free software under the AGPL-3.0. These terms cover only the hosted
          instance operated by the maintainer. If you self-host Gloaming, your deployment is governed by the license,
          not by these terms, and no billing applies.
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2>Your account</h2>
        <ul className="flex flex-col gap-2">
          <li>Provide accurate account information and keep your credentials secure.</li>
          <li>One account per person. You are responsible for activity under your account.</li>
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h2>Fair use</h2>
        <p>
          Hosted plans include fair-use quotas for AI requests, speech synthesis, and shelf size, shown on the pricing
          page. Quotas exist to keep the hosted service affordable — they are not feature locks. Automated abuse,
          sharing accounts to circumvent quotas, or attempts to disrupt the service may lead to suspension.
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2>Your content</h2>
        <p>
          You keep all rights to the files you upload and the notes you write. Uploading a work lets us store and
          process it solely to provide the service. Deleting a work removes its stored content from the hosted instance.
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2>AI-generated content</h2>
        <p>
          Reading assistance, translation, and speech synthesis produce AI-generated output. Output may be inaccurate or
          incomplete — verify anything important. These features may only be used under our{' '}
          <Link href="/aup" className="text-foreground underline underline-offset-3">
            Acceptable Use Policy
          </Link>
          , which prohibits the following categories of content:
        </p>
        <ul className="flex flex-col gap-2">
          <li>Pornography or NSFW content.</li>
          <li>Violence or gore.</li>
          <li>Hate speech.</li>
          <li>Child-unsafe content, including child sexual abuse material (CSAM).</li>
          <li>Deepfakes or impersonation of real people.</li>
          <li>Content that infringes copyrights or trademarks.</li>
        </ul>
        <p>
          The policy also describes how AI content is moderated, how to report violating output ({SUPPORT_EMAIL}), and
          the enforcement actions we may take: content removal, quota reset or feature restriction, suspension, or
          termination.
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2>Subscriptions</h2>
        <p>
          Paid plans are billed through the payment provider listed at checkout. Current prices and quotas are shown on
          the pricing page. We may adjust quotas with notice on this site. Refunds follow the refund policy.
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2>Availability and liability</h2>
        <p>
          The hosted service is provided on a best-effort basis and may be interrupted for maintenance. To the extent
          permitted by law, our total liability is limited to the amount you paid for the service in the twelve months
          before the claim.
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2>Changes</h2>
        <p>
          We may update these terms; material changes appear on this page with a new date. Continuing to use the hosted
          service after a change means you accept the updated terms.
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2>Contact</h2>
        <p>
          Questions about these terms: <strong>{SUPPORT_EMAIL}</strong>
        </p>
      </section>
    </LegalPageShell>
  );
}

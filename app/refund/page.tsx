import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { env } from '@/server/infra/config/env';

import { LegalPageShell } from '@/features/legal/legal-page';

export const metadata: Metadata = { title: 'Refund Policy' };

const SUPPORT_EMAIL = 'zhaoguiyang18@outlook.com';

export default function RefundPage() {
  if (!env.BILLING_ENABLED) {
    notFound();
  }

  return (
    <LegalPageShell title="Refund Policy" updated="Last updated: December 13, 2026">
      <section className="flex flex-col gap-3">
        <h2>14-day window</h2>
        <p>A hosted subscription can be refunded within 14 days of the payment, no questions asked.</p>
      </section>

      <section className="flex flex-col gap-3">
        <h2>Once per account</h2>
        <p>Each account can use this refund once, regardless of how many payments were made.</p>
      </section>

      <section className="flex flex-col gap-3">
        <h2>How to request a refund</h2>
        <ul className="flex flex-col gap-2">
          <li>
            Email <strong>{SUPPORT_EMAIL}</strong> with your account email and the order reference from the payment
            platform.
          </li>
          <li>The refund returns through the original payment method.</li>
          <li>The paid plan ends when the refund is issued; the account keeps the Free plan.</li>
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h2>When the refund arrives</h2>
        <p>
          Once issued, the refund is submitted to the payment channel automatically — no extra review is required. The
          time it takes depends on the original payment method:
        </p>
        <ul className="flex flex-col gap-2">
          <li>WeChat Pay / Alipay: the funds arrive immediately after the refund is approved.</li>
          <li>
            Bank card / credit card: usually 3 to 10 business days, and up to 14 business days depending on the issuing
            bank.
          </li>
        </ul>
        <p>
          If a bank card refund has not arrived after 14 business days, email <strong>{SUPPORT_EMAIL}</strong> and we
          will check it with the payment platform.
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2>Exceptions</h2>
        <p>
          We cannot refund payments older than 14 days or a second refund on the same account. If something looks wrong
          with a charge, contact us before starting a chargeback — we can usually resolve it faster.
        </p>
      </section>
    </LegalPageShell>
  );
}

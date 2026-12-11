import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy | Wood Crafting LLC",
  description: "How Wood Crafting LLC collects, uses, and discloses information submitted through its project quote request form.",
};

const LINK_CLASS =
  "font-semibold text-[var(--color-primary)] underline underline-offset-2 transition-colors hover:text-[var(--color-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-offset-2";

const FORM_FIELDS = [
  "First name",
  "Last name",
  "Work email address",
  "Phone number",
  "Company or organization",
  "Product needed",
  "Project details, such as scope, rough quantities, and timeline",
];

export default function PrivacyPage(): React.ReactElement {
  return (
    <main className="min-h-screen bg-[var(--color-bg)] px-5 py-12 text-[var(--color-text)] md:py-20">
      <article className="mx-auto max-w-4xl rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-2)] p-6 shadow-card-lg md:p-12">
        <p className="eyebrow">Legal</p>
        <h1 className="mt-2 font-display text-4xl md:text-5xl">Privacy Policy</h1>
        <p className="mt-3 text-sm text-[var(--color-muted)]">Effective date: December 11, 2026</p>

        <div className="mt-10 space-y-9 text-[15px] leading-7 text-[var(--color-muted)]">
          <section>
            <h2 className="mb-3 text-2xl">Information we collect</h2>
            <p>When you request a project quote on this page, Wood Crafting LLC collects the information you enter in the form. Every field is required:</p>
            <ul className="mt-3 list-disc space-y-1 pl-5">
              {FORM_FIELDS.map((field) => (
                <li key={field}>{field}</li>
              ))}
            </ul>
            <p className="mt-3">Wood Crafting LLC may also collect information you otherwise provide, including delivery information and communications. We may also collect device, browser, usage, referral, and cookie information when you use our website, including campaign and advertising-click parameters in the page address.</p>
          </section>
          <section>
            <h2 className="mb-3 text-2xl">How we use information</h2>
            <p>We use information to respond to inquiries, prepare quotes, coordinate products and services, communicate about projects and orders, operate and improve our website, prevent fraud, comply with law, and send communications you have requested or authorized.</p>
          </section>
          <section>
            <h2 className="mb-3 text-2xl">How we disclose information</h2>
            <p>We may disclose information to service providers that support hosting, analytics, communications, fulfillment, delivery, payment processing, security, and customer service; to professional advisers; when required by law; or in connection with a business transaction. Service providers may use information only to perform services on our behalf.</p>
          </section>
          <section>
            <h2 className="mb-3 text-2xl">Security, retention, and choices</h2>
            <p>We use reasonable safeguards designed to protect personal information and retain it as needed for the purposes described above, legal compliance, dispute resolution, and recordkeeping. Depending on applicable law, you may request access, correction, or deletion by contacting us through our main website.</p>
          </section>
          <section>
            <h2 className="mb-3 text-2xl">Contact and updates</h2>
            <p>We may update this policy by posting a revised version with a new effective date. Questions may be submitted through <a href="https://www.woodcraftingllc.com/request-a-quote-1" className={LINK_CLASS}>Wood Crafting&apos;s contact page</a>.</p>
          </section>
        </div>

        <div className="mt-10 flex flex-wrap gap-x-5 gap-y-3 border-t border-[var(--color-border)] pt-6 text-sm">
          <Link href="/" className={LINK_CLASS}>Return to quote request</Link>
          <Link href="/terms-of-service" className={LINK_CLASS}>Terms of Service</Link>
          <Link href="/privacy-policy" className={LINK_CLASS}>SMS/text messaging terms</Link>
        </div>
      </article>
    </main>
  );
}

import type { Metadata } from "next";
import { Logo } from "@/components/logo";

export const metadata: Metadata = { title: "Privacy — CLOCKIT" };

/** Public privacy policy. Google requires a link to one before the Drive backup sign-in can be published. */
export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-[#f5f3ee] px-4 py-12 text-[#2f3430] [color-scheme:light]">
      <article className="mx-auto max-w-2xl space-y-6 rounded-2xl border border-[#e3dfd6] bg-white p-8 text-sm leading-relaxed">
        <Logo neutral />
        <div>
          <h1 className="text-2xl font-semibold">Privacy policy</h1>
          <p className="mt-1 text-[#8a8a80]">Last updated 29 October 2026</p>
        </div>

        <p>
          CLOCKIT is the internal time and work tracker of DSR Global Solutions. Only people the company adds can sign
          in. This page explains what it stores and why.
        </p>

        <Section title="What we store">
          <ul className="list-disc space-y-1 pl-5">
            <li>Your name, work email, role, team and manager.</li>
            <li>Your password, stored only as a one-way hash that cannot be turned back into the password.</li>
            <li>Tasks, projects, time entries, timers, timesheets, daily check-ins, planned work and time off you enter.</li>
            <li>A record of important changes (who did what, and when) that admins can see.</li>
          </ul>
          <p className="mt-2">
            CLOCKIT never records screenshots, keystrokes, webcam, location or browsing activity. It only knows what
            you type into it.
          </p>
        </Section>

        <Section title="Who can see it">
          <p>
            You see your own data. Managers see their team&apos;s data. Company admins see everything, so they can run
            payroll, projects and reviews. Your data is not sold or shared with advertisers.
          </p>
        </Section>

        <Section title="Where it is kept">
          <p>
            The app runs on Vercel and the data is stored in a Neon Postgres database, both in Singapore. A sign-in
            cookie keeps you signed in for up to 30 days.
          </p>
        </Section>

        <Section title="Google Drive backups">
          <p>
            An admin can connect a company Google Drive account. CLOCKIT then saves a nightly backup file (all data
            except passwords) into a &quot;CLOCKIT backups&quot; folder in that Drive and keeps the newest 30. It uses
            Google&apos;s <code>drive.file</code> permission, which only allows access to files CLOCKIT created itself
            — it cannot see anything else in the Drive. The admin can disconnect at any time from Admin → Settings,
            and access can also be removed at{" "}
            <a className="underline" href="https://myaccount.google.com/permissions">
              myaccount.google.com/permissions
            </a>
            . CLOCKIT&apos;s use of information received from Google APIs follows the Google API Services User Data
            Policy, including the Limited Use requirements.
          </p>
        </Section>

        <Section title="Changes and deletion">
          <p>
            Ask your manager or a company admin to correct your details or remove your account. For any privacy
            question, email{" "}
            <a className="underline" href="mailto:globalsolutionsdsr1@gmail.com">
              globalsolutionsdsr1@gmail.com
            </a>
            .
          </p>
        </Section>

        <p>
          <a href="/login" className="font-medium text-[#4f6355] underline underline-offset-2">
            ← Back to sign in
          </a>
        </p>
      </article>
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-1 text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

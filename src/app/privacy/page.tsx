import type { Metadata } from "next";
import LegalPage from "@/components/legal/LegalPage";

export const metadata: Metadata = { title: "Privacy policy | Cream" };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy" updated="23 December 2026">
      <p>
        Cream (creamcrm.io) is the internal workspace of Mutant Media FZC, Dubai, United Arab Emirates. It is used by Mutant Media&apos;s team and invited
        people to manage clients, projects, deals and meetings. This policy explains what Cream does with personal data, including data from Google.
      </p>
      <section>
        <h2>What we collect</h2>
        <ul>
          <li>Account details: your name, work email and profile picture.</li>
          <li>Work records you add to Cream, such as clients, contacts, deals, tasks, invoices and notes.</li>
          <li>If you connect Google Calendar: your Google email address and the events on your primary calendar (title, time, location, description, guests and their replies, and Google Meet links).</li>
        </ul>
      </section>
      <section>
        <h2>How we use Google Calendar data</h2>
        <p>
          Cream asks for permission to see and edit events on your Google Calendar so it can show your meetings in Cream, and so that meetings you
          create, change or delete in Cream are made in your Google Calendar, with invitations and Google Meet links. Cream only works with your calendar
          when you use these features or when it keeps your calendar in step.
        </p>
        <p>
          Cream&apos;s use and transfer of information received from Google APIs adheres to the{" "}
          <a href="https://developers.google.com/terms/api-services-user-data-policy" className="text-brand-olive underline">Google API Services User Data Policy</a>,
          including the Limited Use requirements. Google data is not sold, not used for advertising, and not used to train AI models. Only people at
          Mutant Media who need it to run Cream can see it.
        </p>
      </section>
      <section>
        <h2>Where data is kept</h2>
        <p>Data is stored with our hosting and database providers (Vercel and Supabase) and is sent over encrypted connections.</p>
      </section>
      <section>
        <h2>Your choices</h2>
        <ul>
          <li>Disconnect Google Calendar at any time from the Google Calendar page in Cream, or from your Google Account&apos;s third-party access settings. Cream then stops reading your calendar.</li>
          <li>Ask us to see, correct or delete your data by emailing <a href="mailto:info@mutant.ae" className="text-brand-olive underline">info@mutant.ae</a>.</li>
        </ul>
      </section>
      <section>
        <h2>Contact</h2>
        <p>Mutant Media FZC, O2 Tower, Business District 14, Jumeirah Village Circle, Dubai, UAE. Email: info@mutant.ae.</p>
      </section>
    </LegalPage>
  );
}

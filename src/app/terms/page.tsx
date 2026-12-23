import type { Metadata } from "next";
import LegalPage from "@/components/legal/LegalPage";

export const metadata: Metadata = { title: "Terms of use | Cream" };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of use" updated="23 December 2026">
      <p>
        Cream (creamcrm.io) is operated by Mutant Media FZC, Dubai, United Arab Emirates, for its team and the people it invites. By signing in you agree
        to these terms.
      </p>
      <section>
        <h2>Using Cream</h2>
        <ul>
          <li>Use Cream only for Mutant Media work, and keep your login to yourself.</li>
          <li>Only add information you are allowed to share, and keep client information confidential.</li>
          <li>When you connect Google Calendar, Cream acts on your calendar only as described in the <a href="/privacy" className="text-brand-olive underline">privacy policy</a>.</li>
        </ul>
      </section>
      <section>
        <h2>Access</h2>
        <p>Mutant Media can change, pause or remove access to Cream at any time, for example when someone leaves the team.</p>
      </section>
      <section>
        <h2>Contact</h2>
        <p>Questions about these terms: <a href="mailto:info@mutant.ae" className="text-brand-olive underline">info@mutant.ae</a>.</p>
      </section>
    </LegalPage>
  );
}

import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";
import { fullAddress, links, site } from "@/content/site";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: `How ${site.name} collects, uses, protects and retains personal information.`,
  alternates: { canonical: "/privacy-policy" },
};

export default function PrivacyPolicyPage() {
  return (
    <LegalPage
      title="Privacy policy"
      description={`This policy explains how ${site.name} handles personal information when you visit our website or use our services.`}
    >
      <section>
        <h2>Who we are and what this covers</h2>
        <p>
          {site.name}, at {fullAddress}, is responsible for the personal information described in this policy. It covers
          this website and information we handle when you contact us or receive care. The privacy notice shown when a
          patient is registered explains the patient-specific details as well.
        </p>
      </section>

      <section>
        <h2>Information we collect</h2>
        <ul>
          <li>
            <strong>Patient and contact details:</strong> name, sex, date of birth, mobile number, address, clinic
            registration number, and a parent or guardian&apos;s name and relationship when applicable.
          </li>
          <li>
            <strong>Health and care information:</strong> hearing or speech assessments, test results, reports, relevant
            care notes, and information you choose to give us about your care.
          </li>
          <li>
            <strong>Consent and service records:</strong> who agreed to the patient privacy notice, when they agreed,
            which notice version they saw, and limited records of staff access and actions. The access log may include
            staff identifiers, timestamps, IP addresses and record references.
          </li>
          <li>
            <strong>Website technical information:</strong> our website host may process connection and device
            information, such as an IP address, browser type, pages requested and request time, to deliver and protect
            the site.
          </li>
        </ul>
        <p>
          The milestone checklist works in your browser. Your answers are not saved by the clinic; if you choose to
          share them using WhatsApp, the message is handled by that service. The hearing report tool is for clinic
          staff: it requires an internet connection and an authorized staff account to search patient records and save
          reports to the clinic&apos;s patient-record system. Access depends on staff role and branch. Patient
          information is not stored by the offline website cache.
        </p>
      </section>

      <section>
        <h2>How we use information</h2>
        <p>
          We use patient information to register and identify patients, provide hearing and speech assessment and care,
          prepare and provide reports to the patient or an authorised parent or guardian, contact patients about care,
          respond to requests or complaints, keep clinical records and meet applicable legal duties. We ask the patient
          or their parent or guardian to agree to the privacy notice when registering, where consent is the basis for
          processing. We do not sell patient information or use it for advertising.
        </p>
      </section>

      <section>
        <h2>Who may receive information</h2>
        <ul>
          <li>
            Authorised clinic staff who need the information to do their work.
          </li>
          <li>
            Hosting and database providers that help operate, store, back up or secure the clinic&apos;s website and
            patient-record services.
          </li>
          <li>
            A patient or their authorised parent or guardian when we provide a report or respond to a request.
          </li>
          <li>
            A public authority or other party where disclosure is required by applicable law.
          </li>
        </ul>
        <p>
          When the embedded Google Map loads, Google may receive technical request information. If you choose to
          contact us, share checklist answers or receive a report using WhatsApp, the relevant information is handled
          by WhatsApp/Meta under its own privacy terms. We do not control these services. We otherwise do not share
          patient information with other organisations.
        </p>
      </section>

      <section>
        <h2>How long we keep information</h2>
        <p>
          Our stated retention period for clinical records is 10 years after the patient&apos;s last visit. After that,
          we intend to securely delete them unless a longer period is required by law or needed for an ongoing legal
          matter. A limited staff access and action log is kept for at least one year. Website hosting logs may be kept
          by the hosting provider under its service terms.
        </p>
      </section>

      <section>
        <h2>How we protect information</h2>
        <p>
          We limit patient-record access to authorised staff and use access controls and activity logging. No method
          of storing or sending information is completely risk-free. Please avoid sending detailed health information
          through ordinary email or messaging unless you are comfortable using that service.
        </p>
      </section>

      <section>
        <h2>Your choices and rights</h2>
        <p>
          Subject to applicable law and required record-keeping, you may ask us to provide access to or a copy of your
          information, correct or update it, or erase it when we no longer need to retain it. You may withdraw consent
          for future processing where consent is the basis for processing. Withdrawal does not undo processing already
          carried out, and may affect the care or reports we can provide. Information we are required to keep may still
          be retained. You may also raise a complaint or nominate someone to exercise your rights where the law allows.
        </p>
        <p>
          We may ask for information to verify your identity or a parent or guardian&apos;s authority. If you are under
          18, please have your parent or legal guardian contact us about your information. If we cannot resolve a
          complaint, you may approach the Data Protection Board of India as permitted by law.
        </p>
      </section>

      <section>
        <h2>How to contact us</h2>
        <p>
          Contact our Privacy Contact by emailing at <a href={links.email}>{site.email}</a>,{" "} phone at{" "}
          <a href={links.call}>{site.phone.display}</a>, or in person at any branch. Our published address is{" "}
          {fullAddress}.
        </p>
      </section>

      <section>
        <h2>External services and changes to this policy</h2>
        <p>
          This website includes links to external services and an embedded Google Map. We do not currently deploy
          separate analytics or advertising trackers. Google Maps and WhatsApp may use their own cookies or similar
          technologies; see the{" "}
          <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">
            Google Privacy Policy
          </a>{" "}
          and{" "}
          <a href="https://www.whatsapp.com/legal/privacy-policy" target="_blank" rel="noopener noreferrer">
            WhatsApp Privacy Policy
          </a>{" "}
          for details. We may update this policy when our practices or legal requirements change; the latest version
          and its update date will appear on this page.
        </p>
      </section>
    </LegalPage>
  );
}

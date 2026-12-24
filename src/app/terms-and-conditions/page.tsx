import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";
import { fullAddress, links, site } from "@/content/site";

export const metadata: Metadata = {
  title: "Terms and conditions",
  description: `Terms for using the ${site.name} website and contacting the centre.`,
  alternates: { canonical: "/terms-and-conditions" },
};

export default function TermsAndConditionsPage() {
  return (
    <LegalPage
      title="Terms and conditions"
      description={`These terms apply when you use the ${site.name} website and its public information. Please read them together with our privacy policy.`}
    >
      <section>
        <h2>Using this website</h2>
        <p>
          You may use this website for lawful, personal purposes to learn about the centre and contact us. Do not
          misuse the website, attempt unauthorised access, interfere with its operation, or use it to send unlawful or
          harmful material.
        </p>
      </section>

      <section>
        <h2>Health information is general information</h2>
        <p>
          Website content, including the milestone checklist, is general information and is not a diagnosis,
          treatment plan or substitute for advice from a qualified health professional. Each person&apos;s needs are
          different, and care recommendations are made after an appropriate assessment. Do not delay urgent medical
          care based on information on this website or a message sent to the centre.
        </p>
      </section>

      <section>
        <h2>Appointments and services</h2>
        <p>
          Service descriptions are general and do not guarantee that a particular service, appointment time or outcome
          will be available. Please call or WhatsApp us to discuss your needs and arrange a visit. Session costs vary
          by treatment and hearing-aid prices vary by model; confirm the applicable fees and any payment, cancellation
          or other arrangements directly with the centre before proceeding. This website does not take bookings or
          payments.
        </p>
      </section>

      <section>
        <h2>Clinic staff tools</h2>
        <p>
          Any hearing-report tool on this website is intended for authorised clinic staff, not as a self-test or
          patient diagnosis service. Staff are responsible for entering accurate results, reviewing the generated
          report and handling downloaded or shared files securely. A generated report does not replace professional
          interpretation.
        </p>
      </section>

      <section>
        <h2>Website content and availability</h2>
        <p>
          The centre owns or is licensed to use the text, branding, design and other material on this website. You may
          view and print pages for personal, non-commercial use; other copying or reuse requires permission unless
          applicable law allows it. We try to keep information current, but do not guarantee that every page is
          complete, error-free or continuously available.
        </p>
      </section>

      <section>
        <h2>External services</h2>
        <p>
          This website links to services such as WhatsApp and Google Maps. Those services are operated by others and
          are subject to their own terms and privacy practices. We are not responsible for their availability or
          content.
        </p>
      </section>

      <section>
        <h2>Liability and applicable law</h2>
        <p>
          To the extent permitted by applicable law, the centre is not responsible for loss caused by relying on
          general website information, interruptions to the website, or the acts of external services. Nothing in
          these terms excludes liability that cannot legally be excluded or limits any rights you have under
          applicable consumer or other laws. These terms are governed by the laws applicable in India.
        </p>
      </section>

      <section>
        <h2>Changes and contact</h2>
        <p>
          We may update these terms by publishing a revised version on this page. The latest update date appears at
          the top. For questions, contact us by emailing at <a href={links.email}>{site.email}</a>,{" "}
          phone at{" "}<a href={links.call}>{site.phone.display}</a>, or visit us at {fullAddress}.
        </p>
      </section>
    </LegalPage>
  );
}

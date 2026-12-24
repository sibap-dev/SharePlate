import { Link } from "react-router-dom";

const pages = {
  safety: {
    eyebrow: "Community care",
    title: "Safe food and pickup",
    description: "Practical reminders for sharing surplus food with neighbors.",
    sections: [
      {
        title: "Share food responsibly",
        paragraphs: [
          "Only offer food you are comfortable sharing and can describe honestly. Include relevant ingredients, allergens, storage conditions, and use-by information when known.",
          "Do not offer food that may be spoiled, contaminated, recalled, or unsafe to eat. When in doubt, do not share it.",
          "Recipients should use their own judgment and may decline any item. SharePlate is a community connection service, not a food inspection service.",
        ],
      },
      {
        title: "Plan a safe pickup",
        paragraphs: [
          "Agree on a pickup time with the donor and follow the private instructions shown after a claim is accepted. Do not post exact addresses or access codes in public listing details.",
          "Choose a pickup arrangement that feels safe to both people. You may bring someone with you, meet in a suitable public place, or cancel if plans change.",
          "Keep food at an appropriate temperature and follow local public-health guidance for storage and handling.",
        ],
      },
      {
        title: "Report a concern",
        paragraphs: [
          "Use the report action on a listing to flag a food-safety concern, inappropriate content, or suspected spam. For an immediate health or safety emergency, contact local emergency services or the relevant local authority.",
        ],
      },
    ],
  },
  privacy: {
    eyebrow: "Your information",
    title: "Privacy notice",
    description: "A plain-language summary of information SharePlate uses to operate this pilot.",
    sections: [
      {
        title: "Information you provide",
        paragraphs: [
          "SharePlate stores your account email and display name, the listings you create, claim requests and optional notes, and reports you submit. Exact pickup instructions are stored with a listing and are not included in public browse or search results.",
          "A listing owner can see requests for their listing. Exact pickup instructions are made available to the owner and the claimant whose request was accepted.",
          "Moderators can review reports and related public listing information. Do not include passwords, payment information, or unnecessary sensitive personal details in listing descriptions, claim notes, or reports.",
        ],
      },
      {
        title: "Cookies and service providers",
        paragraphs: [
          "When you sign in, SharePlate uses a server-managed session cookie to keep your account signed in. The cookie is configured as HttpOnly and SameSite=Lax; production deployments are expected to use HTTPS.",
          "The service uses hosting, database, and email providers to operate. The pilot operator must identify the providers, hosting region, contact details, and applicable retention practices here before public launch.",
        ],
      },
      {
        title: "Retention and your choices",
        paragraphs: [
          "You can request account deletion from Account settings. The application removes your account, sessions, tokens, owned listings, and associated claim records as part of that flow. Reports you authored are removed; the pilot operator should document any legally required exceptions before launch.",
          "For privacy questions or requests, contact: [Add the pilot operator's privacy contact before launch]. Do not publish this notice until this contact and provider-specific details have been reviewed.",
        ],
      },
    ],
  },
  terms: {
    eyebrow: "Launch information",
    title: "Terms of use",
    description: "Draft terms for the SharePlate one-city pilot.",
    template: true,
    sections: [
      {
        title: "Using the pilot",
        paragraphs: [
          "SharePlate helps neighbors find and request surplus food. You are responsible for the accuracy of content you submit and for deciding whether a listing or pickup arrangement is appropriate for you.",
          "Do not use the service to post unlawful, misleading, discriminatory, harassing, or unsafe content. Do not misuse another person's account or attempt to disrupt the service.",
        ],
      },
      {
        title: "Food and pickup",
        paragraphs: [
          "SharePlate does not inspect food, guarantee its quality, or provide medical or food-safety advice. Donors and recipients should communicate clearly and follow applicable local guidance.",
          "Exact pickup instructions are intended only for the listing owner and the claimant accepted by that owner. Do not redistribute another person's private pickup details.",
        ],
      },
      {
        title: "Moderation and contact",
        paragraphs: [
          "Moderators may review reports and hide listings while concerns are assessed. The pilot operator should add its moderation contact, governing location, dispute process, and any required locally applicable terms before public launch.",
          "Pilot operator contact: [Add a monitored contact address before launch]. Effective date: [Add date after legal and local review].",
        ],
      },
    ],
  },
};

export default function InformationPage({ page }) {
  const content = pages[page];
  if (!content) return null;

  return (
    <article className="page-container information-page">
      <span className="eyebrow">{content.eyebrow}</span>
      <h1 className="page-title">{content.title}</h1>
      <p className="page-description">{content.description}</p>
      {content.template && (
        <aside className="template-notice" role="note">
          <strong>Template — review required.</strong> This draft is not legal advice. Have local counsel
          review it and replace every bracketed contact and policy detail before inviting the public.
        </aside>
      )}
      <nav aria-label="Trust and safety pages" className="information-nav">
        <Link aria-current={page === "safety" ? "page" : undefined} to="/safety">Safe food and pickup</Link>
        <Link aria-current={page === "privacy" ? "page" : undefined} to="/privacy">Privacy</Link>
        <Link aria-current={page === "terms" ? "page" : undefined} to="/terms">Terms</Link>
      </nav>
      <div className="information-sections">
        {content.sections.map((section) => (
          <section className="information-section" key={section.title}>
            <h2>{section.title}</h2>
            {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          </section>
        ))}
      </div>
      <p className="information-account-link">
        You can manage or delete your account in <Link to="/account">Account settings</Link>.
      </p>
    </article>
  );
}

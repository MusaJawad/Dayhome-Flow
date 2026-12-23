import LegalLayout from "../components/LegalLayout";
import { contactEmail, operatorName } from "../lib/site";

function PrivacyPage() {
  const email = <a href={`mailto:${contactEmail}`}>{contactEmail}</a>;

  return (
    <LegalLayout title="Privacy policy">
      <p>
        DayhomeFlow is run by {operatorName} in Calgary, Alberta. This page explains what information
        DayhomeFlow holds, why, and what you can do about it. {operatorName} is responsible for
        privacy and answers questions about it at {email}.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li><strong>About educators:</strong> your name, dayhome name, email, phone number if you add it, and a scrambled (hashed) version of your password.</li>
        <li><strong>About children:</strong> first and last name, days in care, drop-off and pick-up times, absences, any notes the educator writes, and photos of paper sheets while they are being read.</li>
        <li><strong>About parents and guardians:</strong> name, phone number and email, if the educator adds them.</li>
        <li><strong>About visits:</strong> your internet (IP) address, used to limit repeated login attempts. Our hosting companies may also log it.</li>
      </ul>
      <p>Please don't enter health information, Social Insurance Numbers or banking details. DayhomeFlow doesn't need them.</p>

      <h2>Why we use it</h2>
      <p>
        We use this information to keep attendance, create the educator's invoice, run and protect
        accounts, and send password reset emails. We don't sell it, use it for advertising, or use it
        for anything else without asking.
      </p>

      <h2>Children's and parents' information</h2>
      <p>
        Educators enter this information and decide what to record. They are responsible for telling
        parents and having permission to use it. If you're a parent, ask your educator first to see,
        correct or remove your family's information. You can also write to us.
      </p>

      <h2>Who can see it</h2>
      <ul>
        <li>The educator who entered it, by logging in.</li>
        <li>Anyone the educator sends an invoice to, such as their agency.</li>
        <li>{operatorName}, only when needed to run, fix or protect the service.</li>
        <li>The service providers listed below.</li>
        <li>Authorities, if the law requires it.</li>
      </ul>

      <h2>Service providers outside Canada</h2>
      <p>
        We use companies in the United States to run DayhomeFlow, so information is stored and
        handled outside Canada and may be subject to the laws there.
      </p>
      <ul>
        <li><strong>Render</strong> runs the application and stores the database.</li>
        <li><strong>Vercel</strong> delivers the website.</li>
        <li>
          <strong>Anthropic</strong> reads photos of paper attendance sheets, only if you choose to
          scan one. The photo shows whatever is on the sheet, such as children's names and times.
        </li>
        <li><strong>Resend</strong> sends password reset emails, using your email address only.</li>
      </ul>
      <p>For more about how these providers handle information, write to {operatorName} at {email}.</p>

      <h2>Photos of paper sheets</h2>
      <p>
        Scanning is optional. We remove hidden details such as location from the photo, send it to be
        read, and don't keep it. Under Anthropic's terms for business customers, it isn't used to
        train AI models and is normally deleted within 30 days, or kept longer if the law or their
        safety rules require it. We keep a count of scans and corrections, but nothing written on the
        sheet, until you review and save it.
      </p>

      <h2>On your device</h2>
      <p>
        Your browser stores a login token and your email so you stay logged in. Logging out removes
        them. We don't use advertising or analytics cookies.
      </p>

      <h2>How long we keep it</h2>
      <p>
        We keep records while the account is open, including children moved to the past list. You can
        clear a day in Attendance, or delete your whole account in Settings, which removes your
        profile, children and attendance from our database right away. Copies in our hosting
        company's backups, if any, last until those backups expire.
      </p>

      <h2>How we protect it</h2>
      <p>
        Connections to the site are encrypted, passwords are hashed, each educator can only open
        their own records, and repeated login attempts are limited. No system is perfectly secure. If a
        breach creates a real risk of significant harm, we will notify Alberta's Information and
        Privacy Commissioner and the people affected, as the law requires.
      </p>

      <h2>Your choices</h2>
      <p>
        You can ask to see or correct your information, ask how it has been used, or withdraw your
        consent by deleting your account. Write to {email}. If you aren't satisfied with our answer,
        you can contact the <a href="https://oipc.ab.ca/">Office of the Information and Privacy
        Commissioner of Alberta</a>.
      </p>

      <h2>Changes</h2>
      <p>If we change this policy in a way that matters, we'll email account holders before it takes effect.</p>
    </LegalLayout>
  );
}

export default PrivacyPage;

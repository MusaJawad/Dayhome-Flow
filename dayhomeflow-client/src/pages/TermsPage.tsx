import { Link } from "react-router-dom";
import LegalLayout from "../components/LegalLayout";
import { contactEmail, operatorName } from "../lib/site";

function TermsPage() {
  const email = <a href={`mailto:${contactEmail}`}>{contactEmail}</a>;

  return (
    <LegalLayout title="Terms of use">
      <p>
        These terms are an agreement between you and {operatorName}, who runs DayhomeFlow in Calgary,
        Alberta. By creating an account, you accept them.
      </p>

      <h2>What DayhomeFlow does</h2>
      <p>
        DayhomeFlow records attendance and places the hours on an Excel invoice form. It is an
        independent tool. It isn't run, approved or endorsed by any family day home agency or by the
        Government of Alberta.
      </p>

      <h2>Your account</h2>
      <ul>
        <li>You must be 18 or older and give accurate details.</li>
        <li>Keep your password private. You're responsible for what happens in your account.</li>
        <li>Tell us right away at {email} if you think someone else has used it.</li>
      </ul>

      <h2>Information about families</h2>
      <p>
        You need permission from parents or guardians to record their family's information here. Only
        enter what you need for attendance and invoices, and follow the privacy rules that apply to
        you. Our <Link to="/privacy">privacy policy</Link> explains how we handle it.
      </p>

      <h2>Check your invoices</h2>
      <p>
        You're responsible for the invoices you send. Check names, dates, hours and totals before you
        submit them, and keep your own copies of any records your agency or the law requires.
        DayhomeFlow doesn't give legal, tax or licensing advice.
      </p>

      <h2>Fair use</h2>
      <p>
        Don't break the law with DayhomeFlow, try to open other people's records, disrupt the
        service, or copy it to resell.
      </p>

      <h2>Your information stays yours</h2>
      <p>You own what you enter. You let us store and process it only to run DayhomeFlow for you.</p>

      <h2>Price</h2>
      <p>
        There is no charge today. If we introduce a paid plan, we'll tell you first, and you won't be
        charged unless you choose to sign up for it.
      </p>

      <h2>Ending your account</h2>
      <p>
        You can delete your account in Settings at any time. We may suspend an account that breaks
        these terms. If we close DayhomeFlow, we'll try to give you at least 30 days to download your
        invoices.
      </p>

      <h2>Limits on our responsibility</h2>
      <p>
        DayhomeFlow is provided as it is. We work to keep it accurate and available, but we can't
        promise it will never be down or contain a mistake. As far as the law allows, we aren't
        responsible for indirect losses, or for late fees or lost income from an invoice that wasn't
        checked, and our total responsibility is limited to what you paid us in the past 12 months or
        $100, whichever is more. Nothing here removes rights you have under Alberta consumer
        protection law.
      </p>

      <h2>Changes and law</h2>
      <p>
        If we change these terms in a way that matters, we'll email you before the change takes
        effect. The laws of Alberta and Canada apply.
      </p>

      <h2>Contact</h2>
      <p>{operatorName}, {email}</p>
    </LegalLayout>
  );
}

export default TermsPage;

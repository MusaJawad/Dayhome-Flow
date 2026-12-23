import { Link } from "react-router-dom";
import HeroDemo from "../components/HeroDemo";
import Logo from "../components/Logo";
import { getToken } from "../lib/session";

const questions = [
  {
    q: "Which agencies does it work with?",
    a: "Right now, the Excel download uses the educator invoice for Calgary & Region Family Day Home Agency (version 3, April 2025). If your agency uses a different form, you can still track hours, but the download won't match your form yet. DayhomeFlow is independent and isn't run by any agency."
  },
  {
    q: "What if I forget to tap when someone leaves?",
    a: "Open that day in Attendance and enter the time. Before you download, the Invoice page also lists any day that's missing a time, so you can fix it first."
  },
  {
    q: "Does it fill in my fees and deductions?",
    a: "No. It fills in names, daily hours, absences and totals. The fee, deduction and adjustment boxes stay blank, just as they are on the original form."
  },
  {
    q: "Do parents need an account?",
    a: "No. Only you log in. You can save a parent's phone number and email so they're one tap away."
  },
  {
    q: "Do I have to install anything?",
    a: "No. It's a website, so it opens in the browser on your phone, tablet or computer."
  },
  {
    q: "Who can see the children's information?",
    a: "When you log in, you only see the children you've added, and other educators can't open your records. Your password is stored scrambled, not as text. The privacy policy at the bottom of this page explains what is stored and where."
  }
];

function LandingPage() {
  const isLoggedIn = !!getToken();
  const start = isLoggedIn ? "/today" : "/signup";
  const startLabel = isLoggedIn ? "Open today's list" : "Create your account";

  return (
    <div className="landing">
      <a className="skip-link" href="#main">Skip to content</a>

      <div className="hero">
        <header className="topbar">
          <Link to="/" aria-label="DayhomeFlow home"><Logo /></Link>
          <nav aria-label="Main">
            <a href="#day">How it works</a>
            <a href="#form">The invoice</a>
            <a href="#questions">Questions</a>
          </nav>
          <div className="topbar-actions">
            {isLoggedIn ? (
              <Link className="button button-navy" to="/today">Open app</Link>
            ) : (
              <>
                <Link className="topbar-login" to="/login">Log in</Link>
                <Link className="button button-navy" to="/signup">Sign up</Link>
              </>
            )}
          </div>
        </header>

        <div className="hero-copy" id="main">
          <h1>
            <span>Tap them in.</span> <span>Tap them out.</span>{" "}
            <span>Your invoice fills itself in.</span>
          </h1>
          <div>
            <p>
              DayhomeFlow is attendance for Calgary dayhome educators. It keeps every drop-off and
              pick-up, then puts the hours on your agency's Excel form.
            </p>
            <Link className="button button-navy button-large" to={start}>{startLabel}</Link>
          </div>
        </div>

        <HeroDemo />
      </div>

      <main>
        <section className="day" id="day">
          <h2>It fits into the day you already have</h2>
          <ol>
            <li>
              <span className="day-time">7:45 am</span>
              <div>
                <h3>Coats off, one tap</h3>
                <p>Someone's at the door and someone else needs a shoe tied. Tap "Drop off" and the time is saved.</p>
              </div>
            </li>
            <li>
              <span className="day-time">4:30 pm</span>
              <div>
                <h3>Tap again when they leave</h3>
                <p>The hours are worked out for you, to the nearest quarter hour, the way the form asks.</p>
              </div>
            </li>
            <li>
              <span className="day-time">Month end</span>
              <div>
                <h3>Download, check, send</h3>
                <p>Every child, every day and every total is already on the Excel form. Look it over and email it in.</p>
              </div>
            </li>
          </ol>
        </section>

        <section className="marks" id="form">
          <div className="marks-inner">
            <h2>It speaks the form's language</h2>
            <dl>
              <div>
                <dt>8.75</dt>
                <dd>Hours in care, rounded to the nearest quarter.</dd>
              </div>
              <div>
                <dt className="is-absent">a</dt>
                <dd>Absent on a day they were expected.</dd>
              </div>
              <div>
                <dt className="is-x">x</dt>
                <dd>A weekend, a closed day, or a day they don't come.</dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="proof">
          <div className="proof-copy">
            <h2>Catch the gaps before your agency does</h2>
            <p>
              A missed pick-up time means missing hours. The Invoice page lists every day that needs
              a second look, with the child's name beside it.
            </p>
          </div>
          <img
            src="/invoice-screen.webp"
            width="1280"
            height="800"
            loading="lazy"
            alt="The Invoice page listing days to check above a month of hours for five sample children"
          />
        </section>

        <section className="questions" id="questions">
          <h2>Questions educators ask</h2>
          <div>
            {questions.map(({ q, a }) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="closing">
          <h2>Tomorrow's first drop-off can be the last one you write down.</h2>
          <Link className="button button-navy button-large" to={start}>{startLabel}</Link>
        </section>
      </main>

      <footer className="footer">
        <Logo />
        <p>Made in Calgary for the people who run dayhomes.</p>
        <Link to="/privacy">Privacy</Link>
        <Link to="/terms">Terms</Link>
        {!isLoggedIn && <Link to="/login">Log in</Link>}
      </footer>
    </div>
  );
}

export default LandingPage;

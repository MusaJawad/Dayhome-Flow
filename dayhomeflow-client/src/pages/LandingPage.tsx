import { Link } from "react-router-dom";
import DemoVideo from "../components/DemoVideo";
import HeroDemo from "../components/HeroDemo";
import Logo from "../components/Logo";
import ScanDemo from "../components/scan-demo/ScanDemo";
import { Clouds, HouseHill, Night, Sunrise, Sunset } from "../components/Scenery";
import { getToken } from "../lib/session";

const questions = [
  {
    q: "Which agencies does it work with?",
    a: "The Excel download matches the Calgary & Region Family Day Home Agency invoice (v3, April 2025). DayhomeFlow is independent and isn't run by any agency."
  },
  {
    q: "How well does it read handwriting?",
    a: "Neat pen on a ruled sheet works best. It asks when it isn't sure, but it can still misread a time, so check against the paper. Nothing is saved until you say so."
  },
  {
    q: "Where do my photos go?",
    a: "Nowhere. Your phone, tablet or computer reads the sheet itself, and the photo is never uploaded."
  },
  {
    q: "Does it fill in fees?",
    a: "No. Names, hours, absences and totals only. The fee and deduction boxes stay blank."
  },
  {
    q: "Do I need to install anything?",
    a: "No. It opens in the browser on your phone, tablet or computer."
  },
  {
    q: "Who sees the children's information?",
    a: "Only you, when you log in. Our privacy policy explains where it's stored."
  }
];

function LandingPage() {
  const isLoggedIn = !!getToken();
  const start = isLoggedIn ? "/today" : "/signup";
  const startLabel = isLoggedIn ? "Open today's list" : "Create your account";

  return (
    <div className="landing">
      <a className="skip-link" href="#main">Skip to content</a>

      <header className="topbar">
        <Link to="/" aria-label="DayhomeFlow home"><Logo /></Link>
        <nav aria-label="Main">
          <a href="#see">See it work</a>
          <a href="#paper">Paper scanner</a>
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

      <main id="main">
        <section className="morning">
          <Sunrise />
          <div className="morning-copy">
            <h1>
              <span>Tap in.</span> <span>Tap out.</span> <span>Invoice done.</span>
            </h1>
            <p>Attendance for Calgary dayhomes that fills in your agency's Excel form.</p>
            <Link className="button button-navy button-large" to={start}>{startLabel}</Link>
          </div>
          <HeroDemo />
        </section>

        <section className="midday" id="see">
          <Clouds />
          <div className="moment">
            <h2>One tap at the door</h2>
            <div className="phone">
              <DemoVideo name="tap" width={390} height={844} label="Marking children dropped off, absent and picked up in one tap each" />
            </div>
          </div>
          <div className="moment moment-late">
            <h2>Forgot one? It tells you</h2>
            <div className="phone">
              <DemoVideo name="fix" width={390} height={844} label="The Invoice page flags a missing pick-up time, and it is added in a few taps" />
            </div>
          </div>
        </section>

        <section className="dusk" id="paper">
          <Sunset />
          <h2>Still on paper? Take a photo</h2>
          <p className="dusk-copy">We trained our own AI to read sign-in sheets. This is the real one. Write on the sheet and watch it work.</p>
          <ScanDemo signUpTo={isLoggedIn ? "/scan" : "/signup"} />
        </section>

        <section className="evening">
          <Night />
          <h2>Month end, handled</h2>
          <div className="desk">
            <DemoVideo name="send" width={1200} height={740} label="Downloading the month as an Excel invoice, already filled in" />
          </div>
          <Link className="button button-canola button-large" to={start}>{startLabel}</Link>
          <HouseHill />
        </section>

        <section className="questions" id="questions">
          <h2>Good to know</h2>
          <div>
            {questions.map(({ q, a }) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <footer className="footer">
        <Logo />
        <p>Made in Calgary.</p>
        <Link to="/privacy">Privacy</Link>
        <Link to="/terms">Terms</Link>
        {!isLoggedIn && <Link to="/login">Log in</Link>}
      </footer>
    </div>
  );
}

export default LandingPage;

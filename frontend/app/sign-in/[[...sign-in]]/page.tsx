import { SignIn } from '@clerk/nextjs';

export default function SignInPage() {
  return (
    <main className="sign-in-shell">
      <div className="sign-in-brand">
        <span className="brand-mark" aria-hidden="true">S</span>
        <span>Signal / Operations</span>
      </div>
      <section className="sign-in-content">
        <p className="eyebrow">SERVICE INTELLIGENCE</p>
        <h1>Usage, at a glance.</h1>
        <p className="muted">Sign in to view service activity and operating costs.</p>
        <SignIn routing="path" path="/sign-in" />
      </section>
    </main>
  );
}

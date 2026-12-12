import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

const FEATURES = [
  {
    title: 'Collect it where it happens',
    text: 'A small widget inside your own product. One script tag, no framework needed, and it never breaks your page.',
  },
  {
    title: 'See what matters most',
    text: 'Customers vote on ideas, so duplicate requests become one item with a count instead of fifty emails.',
  },
  {
    title: 'Close the loop',
    text: 'Triage in a private inbox, then publish a roadmap so customers can see their feedback was heard.',
  },
];

export function LandingPage() {
  const { user } = useAuth();
  return (
    <div className="min-h-screen bg-white">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
        <span className="text-lg font-bold text-indigo-700">FeedbackHub</span>
        <nav aria-label="Account" className="flex items-center gap-4 text-sm font-medium">
          {user ? (
            <Link to="/app" className="rounded-lg bg-indigo-600 px-4 py-2 text-white">
              Open dashboard
            </Link>
          ) : (
            <>
              <Link to="/login" className="text-slate-700 hover:text-indigo-700">
                Sign in
              </Link>
              <Link
                to="/register"
                className="rounded-lg bg-indigo-600 px-4 py-2 text-white hover:bg-indigo-700"
              >
                Get started
              </Link>
            </>
          )}
        </nav>
      </header>

      <main>
        <section className="mx-auto max-w-3xl px-4 py-20 text-center">
          <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">
            Turn customer feedback into a roadmap they can see
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-slate-600">
            Collect bug reports and feature requests with an embeddable widget, let customers vote,
            triage with your team, and publish what is planned, in progress, and done.
          </p>
          <div className="mt-8">
            <Link
              to={user ? '/app' : '/register'}
              className="inline-flex min-h-12 items-center rounded-lg bg-indigo-600 px-6 text-base font-semibold text-white hover:bg-indigo-700"
            >
              {user ? 'Open dashboard' : 'Create a free workspace'}
            </Link>
          </div>
        </section>

        <section aria-labelledby="features" className="bg-slate-50 py-16">
          <h2 id="features" className="sr-only">
            Features
          </h2>
          <ul className="mx-auto grid max-w-5xl gap-6 px-4 sm:grid-cols-3">
            {FEATURES.map((feature) => (
              <li key={feature.title} className="rounded-xl border border-slate-200 bg-white p-6">
                <h3 className="font-semibold">{feature.title}</h3>
                <p className="mt-2 text-sm text-slate-600">{feature.text}</p>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="mx-auto max-w-5xl px-4 py-8 text-sm text-slate-500">
        FeedbackHub, a portfolio project.
      </footer>
    </div>
  );
}

import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <main className="mx-auto max-w-md px-4 py-24 text-center">
      <h1 className="text-3xl font-bold">Page not found</h1>
      <p className="mt-3 text-slate-600">
        That page does not exist, or you do not have access to it.
      </p>
      <Link to="/" className="mt-6 inline-block font-medium text-indigo-700 underline">
        Go to the home page
      </Link>
    </main>
  );
}

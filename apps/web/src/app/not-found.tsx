import Link from 'next/link';

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 text-center">
      <h1 className="text-3xl font-bold text-slate-900">404 — Page Not Found</h1>
      <p className="mt-2 text-sm text-slate-600">The requested SupplySphere module route does not exist.</p>
      <Link
        href="/dashboard"
        className="mt-4 rounded-lg bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800"
      >
        Return to Dashboard
      </Link>
    </div>
  );
}

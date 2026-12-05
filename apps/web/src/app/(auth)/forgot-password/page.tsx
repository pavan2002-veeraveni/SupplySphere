'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { apiRequest, ApiClientError } from '@/lib/api/client';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatus(null);
    try {
      const res = await apiRequest<{ sent: boolean; devResetToken?: string }>('/auth/password-reset/request', {
        method: 'POST',
        body: JSON.stringify({ email }),
        token: null,
      });
      setStatus(
        res.data.devResetToken
          ? `Reset initiated. Dev token: ${res.data.devResetToken}`
          : 'If an account matches that email, reset instructions have been issued.',
      );
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Request failed');
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-white p-8 shadow-xl">
        <h1 className="text-xl font-bold text-slate-900">Reset Password</h1>
        <p className="mt-1 text-xs text-slate-500">Enter your corporate email to request a password reset.</p>
        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && <p className="rounded bg-red-50 p-2 text-xs text-red-700">{error}</p>}
          {status && <p className="rounded bg-emerald-50 p-2 text-xs text-emerald-700">{status}</p>}
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@supplysphere.local"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button type="submit" className="w-full rounded-lg bg-sky-700 py-2 text-sm font-semibold text-white">
            Send Reset Link
          </button>
        </form>
        <Link href="/login" className="mt-4 inline-block text-xs font-medium text-sky-700 hover:underline">
          Back to Sign In
        </Link>
      </div>
    </div>
  );
}

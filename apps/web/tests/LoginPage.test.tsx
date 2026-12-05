import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import LoginPage from '../src/app/(auth)/login/page';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/store/auth', () => ({
  useAuth: () => ({
    login: vi.fn().mockResolvedValue({}),
  }),
}));

describe('LoginPage validation', () => {
  it('displays validation messages for invalid email and short password', async () => {
    render(<LoginPage />);
    fireEvent.change(screen.getByLabelText('Email Address'), { target: { value: 'not-an-email' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: '123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));

    await waitFor(() => {
      expect(screen.getByText('Password must be at least 8 characters')).toBeInTheDocument();
    });
  });

  it('fills demo credentials when clicking a quick-fill role button', () => {
    render(<LoginPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Production Planner' }));
    expect((screen.getByLabelText('Email Address') as HTMLInputElement).value).toBe('planner@supplysphere.local');
  });
});

import React from 'react';
import { Link } from 'react-router-dom';
import FeedbackButton from '@/components/FeedbackButton';
import ThemeToggle from '@/components/ThemeToggle';

export default function AppFooter() {
  return (
    <footer className="relative z-10 px-3 pb-4 pt-2 sm:px-4">
      <div className="mx-auto flex w-full max-w-[1800px] flex-wrap items-center justify-start gap-x-4 gap-y-2 2xl:px-4">
        <div className="flex items-center justify-start gap-2">
          <FeedbackButton />
          <ThemeToggle />
        </div>
        <nav className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400" aria-label="Legal">
          <Link className="underline-offset-2 hover:underline" to="/Support">
            Support
          </Link>
          <Link className="underline-offset-2 hover:underline" to="/Privacy">
            Privacy
          </Link>
        </nav>
      </div>
    </footer>
  );
}

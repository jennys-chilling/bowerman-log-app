import React from 'react';

const UserNotRegisteredError = () => {
  return (
    <div className="btc-app-shell flex min-h-screen flex-col items-center justify-center p-6">
      <div className="btc-panel w-full max-w-md p-8">
        <div className="text-center">
          <div className="mb-6 inline-flex h-14 w-14 items-center justify-center rounded-full bg-red-700/10">
            <svg className="h-7 w-7 text-red-700 dark:text-red-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h1 className="mb-3 text-2xl font-bold text-slate-900 dark:text-slate-100">Access restricted</h1>
          <p className="mb-6 text-sm text-slate-600 dark:text-slate-300">
            You are not registered for this app. Contact an administrator to request access.
          </p>
          <div className="rounded-md border border-slate-200 bg-slate-50 p-4 text-left text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
            <p>If this looks wrong:</p>
            <ul className="mt-2 list-inside list-disc space-y-1">
              <li>Confirm you signed in with the right account</li>
              <li>Ask an administrator for access</li>
              <li>Sign out and sign in again</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};

export default UserNotRegisteredError;

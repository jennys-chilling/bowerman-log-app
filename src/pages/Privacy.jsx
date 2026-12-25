import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { AppHeader, AppPage } from '@/components/AppChrome';
import ThemeToggle from '@/components/ThemeToggle';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

const LAST_UPDATED = 'December 25, 2026';

const sectionTitleClass = 'text-base font-semibold text-slate-900 dark:text-slate-100';
const bodyClass = 'text-sm leading-6 text-slate-700 dark:text-slate-300';
const listClass = 'list-disc space-y-1 pl-5';

function Section({ title, children }) {
  return (
    <section className="space-y-2">
      <h3 className={sectionTitleClass}>{title}</h3>
      <div className={bodyClass}>{children}</div>
    </section>
  );
}

export default function Privacy() {
  const { isAuthenticated } = useAuth();

  return (
    <div className="btc-app-shell flex min-h-screen flex-col text-slate-900 dark:text-slate-100">
      <main className="relative z-10 flex-1">
        <AppPage maxWidth="max-w-3xl">
          <AppHeader
            title="Bowerman Training Log"
            subtitle="Privacy Policy"
            backTo={isAuthenticated ? '/Account' : '/'}
          />

          <Card className="btc-panel overflow-hidden">
            <CardHeader className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900">
              <CardTitle className="flex items-center gap-2 text-lg">
                <ShieldCheck className="h-5 w-5 text-red-700 dark:text-red-300" />
                Privacy Policy
              </CardTitle>
              <p className={`mt-2 ${bodyClass}`}>Last updated {LAST_UPDATED}</p>
            </CardHeader>
            <CardContent className="space-y-6 p-6">
              <Section title="Overview">
                <p>
                  Bowerman Training Log is a training log where coaches write weekly plans and athletes record what
                  they completed. This policy explains what information the app stores, how it is used, who can see
                  it, and how to have it removed.
                </p>
              </Section>

              <Section title="Information we collect">
                <ul className={listClass}>
                  <li>
                    <strong>Account details:</strong> your name, email address, optional phone number, optional
                    profile picture, and your sign-in credentials (passwords are handled by our authentication
                    provider and are not readable by us).
                  </li>
                  <li>
                    <strong>Training data you enter:</strong> daily logs, workouts, mileage, effort ratings, shoes,
                    comments, weekly reflections, and training factors such as sleep or vertical gain.
                  </li>
                  <li>
                    <strong>Feedback you send:</strong> messages submitted through the Feedback form, along with your
                    account, the page you were on, and your browser type.
                  </li>
                  <li>
                    <strong>Usage information:</strong> basic page-view analytics used to understand how the app is
                    used.
                  </li>
                </ul>
              </Section>

              <Section title="Strava data">
                <p>
                  If you choose to connect Strava, the app asks Strava for permission to read your activities
                  (scopes <code>read</code> and <code>activity:read_all</code>). The read-all scope is needed so
                  private activities can also appear in your own log.
                </p>
                <ul className={`mt-2 ${listClass}`}>
                  <li>
                    <strong>What we use:</strong> activity type, local start time, distance, and moving time. We use
                    this only to fill in the matching entry in your training log.
                  </li>
                  <li>
                    <strong>What we do not use:</strong> heart rate, power, maps, GPS streams, photos, or other
                    athletes&apos; data. Effort ratings, shoes, comments, and training factors are never imported.
                  </li>
                  <li>
                    <strong>What we store:</strong> your Strava athlete ID and display name, a short summary of each
                    imported activity (so it is never imported twice), and the access tokens needed to keep your
                    connection working. Tokens are stored on the server only and are never sent to your browser.
                  </li>
                  <li>
                    <strong>Disconnecting:</strong> choose Disconnect on the Account page. This revokes the
                    app&apos;s access on Strava and deletes your stored connection and tokens. You can also remove the
                    app any time in Strava under Settings &rarr; My Apps. If you deauthorize on Strava, we receive a
                    notice and remove the connection.
                  </li>
                </ul>
                <p className="mt-2">
                  Strava data is displayed only to you and your coach inside the app. It is not sold, not used for
                  advertising, not used to train AI models, and not shown to other users.
                </p>
              </Section>

              <Section title="How we use information">
                <ul className={listClass}>
                  <li>To provide the training log, including coach plans, athlete logs, and group views.</li>
                  <li>To import activities you chose to connect from Strava.</li>
                  <li>To respond to questions and feedback and to maintain and improve the app.</li>
                </ul>
              </Section>

              <Section title="Who can see your information">
                <ul className={listClass}>
                  <li>
                    <strong>You</strong> can see and edit your own log.
                  </li>
                  <li>
                    <strong>Coaches and administrators</strong> of the training group can see athlete logs, including
                    imported activities, so they can plan and review training.
                  </li>
                  <li>
                    <strong>Service providers</strong> that host the app on our behalf (below). We do not sell your
                    personal information or share it for advertising.
                  </li>
                  <li>
                    <strong>Legal reasons:</strong> we may disclose information if required by law.
                  </li>
                </ul>
              </Section>

              <Section title="Service providers">
                <ul className={listClass}>
                  <li>
                    <strong>Supabase</strong> hosts the database, authentication, and file storage (including profile
                    pictures).
                  </li>
                  <li>
                    <strong>Vercel</strong> hosts the website and server functions, and provides basic page-view
                    analytics.
                  </li>
                  <li>
                    <strong>Strava</strong> provides activity data when you connect your account. Strava&apos;s own{' '}
                    <a
                      className="font-medium text-red-700 underline dark:text-red-300"
                      href="https://www.strava.com/legal/privacy"
                      target="_blank"
                      rel="noreferrer"
                    >
                      privacy policy
                    </a>{' '}
                    applies to data on Strava.
                  </li>
                </ul>
              </Section>

              <Section title="Retention and deletion">
                <p>
                  We keep your information while your account is active. You can edit or delete individual log
                  entries at any time and disconnect Strava at any time. To have your account and its data deleted,
                  contact us through the{' '}
                  <Link className="font-medium text-red-700 underline dark:text-red-300" to="/Support">
                    Support page
                  </Link>{' '}
                  and we will remove it.
                </p>
              </Section>

              <Section title="Security">
                <p>
                  Data is transmitted over HTTPS and access is limited by account permissions. Strava tokens are kept
                  in server-only storage. No system is perfectly secure, so please use a strong, unique password.
                </p>
              </Section>

              <Section title="Children">
                <p>The app is intended for adults and school or club athletes working with a coach. It is not directed at children under 13.</p>
              </Section>

              <Section title="Changes to this policy">
                <p>
                  We may update this policy as the app changes. The date at the top shows when it was last revised.
                </p>
              </Section>

              <Section title="Contact">
                <p>
                  Questions about this policy or your data? Use the{' '}
                  <Link className="font-medium text-red-700 underline dark:text-red-300" to="/Support">
                    Support page
                  </Link>
                  .
                </p>
              </Section>
            </CardContent>
          </Card>
        </AppPage>
      </main>
      <footer className="relative z-10 px-3 pb-4 pt-2 sm:px-4">
        <div className="mx-auto flex w-full max-w-3xl justify-start">
          <ThemeToggle />
        </div>
      </footer>
    </div>
  );
}

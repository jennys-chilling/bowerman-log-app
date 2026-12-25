import React from 'react';
import { Link } from 'react-router-dom';
import { LifeBuoy, Watch } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { AppHeader, AppPage } from '@/components/AppChrome';
import FeedbackButton from '@/components/FeedbackButton';
import ThemeToggle from '@/components/ThemeToggle';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

const sectionTitleClass = 'text-base font-semibold text-slate-900 dark:text-slate-100';
const bodyClass = 'text-sm leading-6 text-slate-700 dark:text-slate-300';

function Topic({ title, children }) {
  return (
    <section className="space-y-2">
      <h3 className={sectionTitleClass}>{title}</h3>
      <div className={bodyClass}>{children}</div>
    </section>
  );
}

export default function Support() {
  const { isAuthenticated } = useAuth();

  return (
    <div className="btc-app-shell flex min-h-screen flex-col text-slate-900 dark:text-slate-100">
      <main className="relative z-10 flex-1">
        <AppPage maxWidth="max-w-3xl">
          <AppHeader
            title="Bowerman Training Log"
            subtitle="Support"
            backTo={isAuthenticated ? '/Account' : '/'}
          />

          <Card className="btc-panel overflow-hidden">
            <CardHeader className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900">
              <CardTitle className="flex items-center gap-2 text-lg">
                <Watch className="h-5 w-5 text-red-700 dark:text-red-300" />
                Strava Connection Help
              </CardTitle>
              <p className={`mt-2 ${bodyClass}`}>
                Bowerman Training Log can connect to your Strava account and fill in your training log
                automatically, whichever watch or device recorded the activity.
              </p>
            </CardHeader>
            <CardContent className="space-y-6 p-6">
              <Topic title="Connect Strava">
                Log in, open <strong>Account</strong>, find <strong>Connected Devices</strong>, and choose{' '}
                <strong>Connect with Strava</strong>. Approve access on Strava and you will be sent back to the app.
                Only activities recorded after you connect are imported automatically.
              </Topic>

              <Topic title="What gets imported">
                <ul className="list-disc space-y-1 pl-5">
                  <li>Runs, including races and long runs, with distance and duration.</li>
                  <li>Cross-training such as bike, swim, elliptical, and ski.</li>
                  <li>Weight training, added to your Lift entry.</li>
                </ul>
                <p className="mt-2">
                  Effort (RPE), shoes, comments, and training factors are never imported. Those stay yours to fill
                  in. We do not import heart rate, power, maps, or GPS data.
                </p>
              </Topic>

              <Topic title="An activity is missing or looks wrong">
                <ul className="list-disc space-y-1 pl-5">
                  <li>
                    Make sure the activity has finished uploading to Strava, then use{' '}
                    <strong>Sync Activities</strong> on the Account page to pull the last 7, 14, or 30 days.
                  </li>
                  <li>Activities from before you connected are not imported automatically.</li>
                  <li>
                    If you already logged the same session yourself, we skip the import so it is not entered twice.
                  </li>
                  <li>
                    Once you edit or add details to an imported entry, it is never overwritten by later Strava
                    updates.
                  </li>
                  <li>
                    If the connection shows an error, disconnect and reconnect Strava from the Account page.
                  </li>
                </ul>
              </Topic>

              <Topic title="Disconnect Strava and remove access">
                Choose <strong>Disconnect</strong> on the Account page. This revokes the app&apos;s access on Strava
                and deletes the connection and its stored tokens. Entries already in your log stay there and can be
                edited or deleted as usual. You can also remove the app at any time from Strava under{' '}
                <em>Settings &rarr; My Apps</em>.
              </Topic>

              <Topic title="Privacy">
                Imported Strava data is visible only to you and to your coach inside Bowerman Training Log. It is not
                sold, shared, or shown to other users. Read the full{' '}
                <Link className="font-medium text-red-700 underline dark:text-red-300" to="/Privacy">
                  Privacy Policy
                </Link>
                .
              </Topic>
            </CardContent>
          </Card>

          <Card className="btc-panel mt-6 overflow-hidden">
            <CardHeader className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900">
              <CardTitle className="flex items-center gap-2 text-lg">
                <LifeBuoy className="h-5 w-5 text-red-700 dark:text-red-300" />
                Still need help?
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 p-6">
              {isAuthenticated ? (
                <>
                  <p className={bodyClass}>
                    Send us a question or report a problem and we will get back to you.
                  </p>
                  <FeedbackButton />
                </>
              ) : (
                <>
                  <p className={bodyClass}>
                    Log in to send a question or report a problem. Your message is saved with your account so we can
                    follow up.
                  </p>
                  <Button asChild className="rounded-full bg-red-700 text-white hover:bg-red-800">
                    <Link to="/">Log in</Link>
                  </Button>
                </>
              )}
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

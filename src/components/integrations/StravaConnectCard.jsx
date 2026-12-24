import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDistanceToNow } from 'date-fns';
import { CheckCircle2, Loader2, RefreshCw, Unplug, Watch } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from '@/components/ui/use-toast';
import {
  disconnectStrava,
  fetchStravaConnection,
  getStravaServerStatus,
  requestStravaAuthUrl,
  syncStravaActivities,
} from '@/lib/strava/stravaClient';

function StravaMark({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor" className={className}>
      <path d="M15.387 17.944l-2.089-4.116h-3.065L15.387 24l5.15-10.172h-3.066m-7.008-5.599l2.836 5.598h4.172L10.463 0l-7 13.828h4.169" />
    </svg>
  );
}

const formatRelativeTime = (isoString) => {
  if (!isoString) return null;
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return null;
  return formatDistanceToNow(date, { addSuffix: true });
};

export default function StravaConnectCard({ athleteId }) {
  const queryClient = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const [syncDays, setSyncDays] = useState('7');
  const [isConnecting, setIsConnecting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);

  const { data: serverStatus, isLoading: loadingServer } = useQuery({
    queryKey: ['stravaServerStatus'],
    queryFn: getStravaServerStatus,
    staleTime: 60_000,
    retry: false,
  });

  const {
    data: connectionState,
    isLoading: loadingConnection,
    refetch: refetchConnection,
  } = useQuery({
    queryKey: ['stravaConnection', athleteId],
    queryFn: () => fetchStravaConnection(athleteId),
    enabled: Boolean(athleteId),
  });

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const stravaParam = params.get('strava');
    if (!stravaParam) return;

    const stravaMsg = params.get('strava_msg') || '';

    if (stravaParam === 'connected') {
      toast({
        title: 'Strava connected',
        description: 'New runs, cross-training, and weight sessions will import automatically.',
      });
      void refetchConnection();
    } else if (stravaParam === 'missing_scope') {
      toast({
        title: 'Activity access required',
        description: stravaMsg || 'Grant activity permissions on Strava so workouts can import.',
        variant: 'destructive',
      });
    } else if (stravaParam === 'error') {
      toast({
        title: 'Strava connection failed',
        description: stravaMsg || 'Could not complete Strava sign-in.',
        variant: 'destructive',
      });
    }

    params.delete('strava');
    params.delete('strava_msg');
    const cleaned = params.toString();
    navigate(`${location.pathname}${cleaned ? `?${cleaned}` : ''}`, { replace: true });
  }, [location.pathname, location.search, navigate, refetchConnection]);

  const connection = connectionState?.connection || null;
  const schemaMissing = Boolean(connectionState?.schemaMissing);
  const serverConfigured = serverStatus?.configured !== false;
  const missingVars = serverStatus?.missing || [];

  const handleConnect = async () => {
    setIsConnecting(true);
    try {
      const returnTo = `${location.pathname}${location.search || ''}`;
      const { url } = await requestStravaAuthUrl(returnTo);
      window.location.assign(url);
    } catch (error) {
      setIsConnecting(false);
      toast({
        title: 'Could not connect Strava',
        description: error.message || 'Check Strava environment variables and try again.',
        variant: 'destructive',
      });
    }
  };

  const handleSync = async () => {
    setIsSyncing(true);
    try {
      const result = await syncStravaActivities({
        days: Number(syncDays) || 7,
        athleteId,
      });

      await Promise.all([
        refetchConnection(),
        queryClient.invalidateQueries({ queryKey: ['dayPlans'] }),
        queryClient.invalidateQueries({ queryKey: ['monthDayPlans'] }),
        queryClient.invalidateQueries({ queryKey: ['trainingWeek'] }),
        queryClient.invalidateQueries({ queryKey: ['monthTrainingWeeks'] }),
      ]);

      const parts = [];
      if (result.imported > 0) parts.push(`${result.imported} imported`);
      if (result.updated > 0) parts.push(`${result.updated} updated`);
      if (parts.length === 0) {
        parts.push(
          result.totalFetched > 0
            ? 'All matching activities are already in your log'
            : `No Strava activities found in the last ${result.days} days`
        );
      }

      toast({
        title: 'Strava sync complete',
        description: parts.join(', '),
      });
    } catch (error) {
      toast({
        title: 'Sync failed',
        description: error.message || 'Could not sync Strava activities.',
        variant: 'destructive',
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const handleDisconnect = async () => {
    setIsDisconnecting(true);
    try {
      await disconnectStrava({ athleteId });
      await refetchConnection();
      toast({
        title: 'Strava disconnected',
        description: 'Previously imported workouts remain in your training log.',
      });
    } catch (error) {
      toast({
        title: 'Could not disconnect Strava',
        description: error.message || 'Try again in a moment.',
        variant: 'destructive',
      });
    } finally {
      setIsDisconnecting(false);
    }
  };

  const lastSyncedLabel = formatRelativeTime(connection?.last_synced_at);
  const connectedLabel = formatRelativeTime(connection?.connected_at);

  return (
    <Card className="btc-panel mt-6 overflow-hidden">
      <CardHeader className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Watch className="h-5 w-5 text-red-700 dark:text-red-300" />
            Connected Devices
          </CardTitle>
          {connection && (
            <span className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-2 py-0.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Strava Connected
            </span>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4 p-6">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Connect Strava to auto-import new runs, cross-training, and weight sessions from Garmin, COROS, Apple Watch,
          or any device synced to Strava. Workout type, mileage, and duration fill in automatically; RPE, shoes,
          comments, and training factors stay manual.
        </p>

        {schemaMissing && (
          <div className="rounded-md border border-slate-300 bg-slate-50 px-3 py-2.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
            Database update needed: rerun <code className="font-mono font-semibold">supabase/schema.sql</code> in the
            Supabase SQL editor to create the <code className="font-mono">device_connections</code> and{' '}
            <code className="font-mono">imported_activities</code> tables.
          </div>
        )}

        {!loadingServer && !serverConfigured && missingVars.length > 0 && (
          <div className="rounded-md border border-slate-300 bg-slate-50 px-3 py-2.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
            <div className="font-semibold text-slate-900 dark:text-slate-100">Strava server keys not configured yet</div>
            <div className="mt-1">
              Add <code className="font-mono">{missingVars.join(', ')}</code> to <code className="font-mono">.env.local</code>{' '}
              and Vercel environment variables to enable Strava OAuth.
            </div>
          </div>
        )}

        {loadingConnection ? (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Checking connection...
          </div>
        ) : connection ? (
          <div className="space-y-4">
            <div className="flex flex-col gap-3 rounded-md border border-slate-200 bg-slate-50 p-3.5 text-sm dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
                  <StravaMark className="h-4 w-4 text-[#FC5200]" />
                  <span>
                    {connection.external_display_name ||
                      (connection.external_username ? `@${connection.external_username}` : `Athlete #${connection.external_athlete_id}`)}
                  </span>
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {lastSyncedLabel
                    ? `Last synced ${lastSyncedLabel}`
                    : connectedLabel
                      ? `Connected ${connectedLabel} · Listening for new workouts`
                      : 'Listening for new workouts'}
                </div>
              </div>

              <span className="text-[11px] font-semibold uppercase tracking-wide text-[#FC5200]">
                Powered by Strava
              </span>
            </div>

            {connection.last_error && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
                {connection.last_error}
              </div>
            )}

            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <Select value={syncDays} onValueChange={setSyncDays}>
                  <SelectTrigger className="h-9 w-36 bg-white dark:bg-slate-950">
                    <SelectValue placeholder="Sync window" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="7">Last 7 days</SelectItem>
                    <SelectItem value="14">Last 14 days</SelectItem>
                    <SelectItem value="30">Last 30 days</SelectItem>
                  </SelectContent>
                </Select>

                <Button
                  type="button"
                  variant="outline"
                  onClick={handleSync}
                  disabled={isSyncing || isDisconnecting || !serverConfigured}
                >
                  {isSyncing ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="mr-2 h-4 w-4" />
                  )}
                  Sync Activities
                </Button>
              </div>

              <Button
                type="button"
                variant="ghost"
                className="justify-start text-slate-600 hover:text-red-700 dark:text-slate-400 dark:hover:text-red-300 sm:justify-center"
                onClick={handleDisconnect}
                disabled={isDisconnecting || isSyncing}
              >
                {isDisconnecting ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Unplug className="mr-2 h-4 w-4" />
                )}
                Disconnect
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              onClick={handleConnect}
              disabled={isConnecting || schemaMissing || !serverConfigured}
              className="bg-[#FC5200] text-white hover:bg-[#E34900] dark:bg-[#FC5200] dark:hover:bg-[#E34900]"
            >
              {isConnecting ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <StravaMark className="mr-2 h-4 w-4" />
              )}
              Connect with Strava
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

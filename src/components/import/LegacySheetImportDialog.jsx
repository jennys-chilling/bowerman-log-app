import React, { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, Loader2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from '@/components/ui/use-toast';
import {
  parseLegacyWorkbook,
  summarizeParseForRange,
  runLegacyImport,
} from '@/lib/legacySheetImport';

export default function LegacySheetImportDialog({
  open,
  onClose,
  athleteId,
  athleteName,
  onImported,
}) {
  const [fileName, setFileName] = useState('');
  const [parsed, setParsed] = useState(null);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isParsing, setIsParsing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) {
      setFileName('');
      setParsed(null);
      setStartDate('');
      setEndDate('');
      setIsParsing(false);
      setIsImporting(false);
      setProgress(null);
      setError('');
    }
  }, [open]);

  const summary = useMemo(() => {
    if (!parsed || !startDate || !endDate) return null;
    return summarizeParseForRange(parsed, startDate, endDate);
  }, [parsed, startDate, endDate]);

  const handleFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setIsParsing(true);
    setError('');
    setProgress(null);

    try {
      const buffer = await file.arrayBuffer();
      const nextParsed = parseLegacyWorkbook(buffer);
      setParsed(nextParsed);
      setFileName(file.name);
      setStartDate(nextParsed.dateMin || '');
      setEndDate(nextParsed.dateMax || '');

      if (nextParsed.warnings?.length) {
        setError(nextParsed.warnings.join(' '));
      }
    } catch (parseError) {
      setParsed(null);
      setError(parseError.message || 'Could not read that spreadsheet.');
    } finally {
      setIsParsing(false);
    }
  };

  const handleImport = async () => {
    if (!athleteId || !parsed) return;

    setIsImporting(true);
    setError('');
    setProgress({ message: 'Starting import…' });

    try {
      const result = await runLegacyImport({
        athleteId,
        parsed,
        startDate,
        endDate,
        onProgress: setProgress,
      });

      toast({
        title: 'Import complete',
        description: `${result.daysWritten} day${result.daysWritten === 1 ? '' : 's'} imported` +
          (result.daysSkipped ? `, ${result.daysSkipped} skipped` : '') +
          (result.shoesCreated ? `, ${result.shoesCreated} shoe${result.shoesCreated === 1 ? '' : 's'} added` : '') +
          '.',
      });

      onImported?.(result);
      onClose?.();
    } catch (importError) {
      setError(importError.message || 'Import failed.');
    } finally {
      setIsImporting(false);
    }
  };

  const canImport = Boolean(
    athleteId &&
    parsed &&
    startDate &&
    endDate &&
    startDate <= endDate &&
    summary &&
    (summary.dayCount > 0 || summary.shoeCount > 0) &&
    !isParsing &&
    !isImporting
  );

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!nextOpen) onClose?.(); }}>
      <DialogContent className="btc-editor-dialog max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-red-700 dark:text-red-300" />
            Import Google Sheets / Excel Log
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-5 py-2">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Upload a Bowerman legacy log (.xlsx). We read the <span className="font-semibold">LogData</span> sheet
            plus shoe tabs, then import coach plans, athlete logs, and shoes
            {athleteName ? <> for <span className="font-semibold">{athleteName}</span></> : null}.
          </p>

          <div className="space-y-2">
            <Label htmlFor="legacy-sheet-file">Spreadsheet file</Label>
            <div className="flex flex-wrap items-center gap-3">
              <Input
                id="legacy-sheet-file"
                type="file"
                accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                className="hidden"
                onChange={handleFile}
                disabled={isParsing || isImporting}
              />
              <Button asChild variant="outline" disabled={isParsing || isImporting}>
                <label htmlFor="legacy-sheet-file" className="cursor-pointer">
                  {isParsing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
                  Choose file
                </label>
              </Button>
              <span className="text-sm text-slate-500 dark:text-slate-400">
                {fileName || 'No file selected'}
              </span>
            </div>
          </div>

          {parsed && (
            <>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm dark:border-slate-800 dark:bg-slate-900">
                <div>Detected range: <span className="font-semibold">{parsed.dateMin || '—'} → {parsed.dateMax || '—'}</span></div>
                <div className="mt-1 text-slate-600 dark:text-slate-300">
                  {parsed.stats.dayCount} filled days · {parsed.stats.shoeCount} shoes in workbook
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="import-start">Import from</Label>
                  <Input
                    id="import-start"
                    type="date"
                    value={startDate}
                    min={parsed.dateMin || undefined}
                    max={parsed.dateMax || undefined}
                    onChange={(event) => setStartDate(event.target.value)}
                    disabled={isImporting}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="import-end">Import through</Label>
                  <Input
                    id="import-end"
                    type="date"
                    value={endDate}
                    min={parsed.dateMin || undefined}
                    max={parsed.dateMax || undefined}
                    onChange={(event) => setEndDate(event.target.value)}
                    disabled={isImporting}
                  />
                </div>
              </div>

              {summary && (
                <div className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-800">
                  <div className="font-semibold text-slate-800 dark:text-slate-100">Preview for selected range</div>
                  <ul className="mt-2 space-y-1 text-slate-600 dark:text-slate-300">
                    <li>{summary.dayCount} days with data</li>
                    <li>{summary.coachDayCount} days with coach plan content</li>
                    <li>{summary.athleteDayCount} days with athlete log content</li>
                    <li>{summary.shoeCount} shoes to sync</li>
                  </ul>
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    Days that already have coach or athlete content in the app will be skipped.
                  </p>
                </div>
              )}
            </>
          )}

          {progress?.message && (
            <div className="text-sm text-slate-600 dark:text-slate-300">
              {isImporting && <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />}
              {progress.message}
              {progress.total ? ` (${progress.current || 0}/${progress.total})` : ''}
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
              {error}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={isImporting}>
            Cancel
          </Button>
          <Button type="button" onClick={handleImport} disabled={!canImport}>
            {isImporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileSpreadsheet className="mr-2 h-4 w-4" />}
            Import
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

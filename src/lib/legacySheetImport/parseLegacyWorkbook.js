import * as XLSX from 'xlsx';
import { mapLegacyShoeType, parseMileageTarget } from './workoutTypeMap';

const LOGDATA_ALIASES = {
  date: ['date'],
  day: ['day'],
  workoutType: ['workout type'],
  workoutDifficulty: ['workout difficulty'],
  prescribedMileage: ['prescribed mileage'],
  workoutDetails: ['workout details'],
  coachNotes: ['coach notes'],
  log: ['log'],
  rateDifficulty: ['rate workout difficulty'],
  primaryMiles: ['primary miles'],
  secondaryMiles: ['secondary miles'],
  totalMiles: ['total miles'],
  totalRunTime: ['total run time'],
  xtrainTime: ['x-train time', 'xtrain time'],
  vert: ['vert'],
  core: ['core'],
  lift: ['lift'],
  sleepHours: ['sleep hours'],
  weight: ['weight'],
  location: ['location'],
  injury: ['injury'],
  trainingAdjustment: ['made training adjustment'],
  primaryShoe: ['primary shoe'],
  primaryShoeMileage: ['primary shoe mileage'],
  secondaryShoe: ['secondary shoe'],
  secondaryShoeMileage: ['secondary shoe mileage'],
  thirdShoe: ['third shoe'],
  thirdShoeMileage: ['third shoe mileage'],
};

const normalizeHeader = (value) => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');

const excelSerialToDate = (serial) => {
  // Excel epoch (with 1900 leap bug): days since 1899-12-30
  const utcDays = Math.floor(Number(serial) - 25569);
  const date = new Date(utcDays * 86400 * 1000);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
};

const pad2 = (value) => String(value).padStart(2, '0');

export const toIsoDate = (value) => {
  if (value === null || value === undefined || value === '') return null;

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    // SheetJS cellDates uses local calendar components for Excel date serials.
    return `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}`;
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    const date = excelSerialToDate(value);
    return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed || trimmed.toLowerCase() === 'totals') return null;
    // already ISO-ish
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return `${parsed.getFullYear()}-${pad2(parsed.getMonth() + 1)}-${pad2(parsed.getDate())}`;
    }
  }

  return null;
};

export const excelTimeToMinutes = (value) => {
  if (value === null || value === undefined || value === '') return 0;

  if (typeof value === 'number' && Number.isFinite(value)) {
    // fraction of a day
    if (value >= 0 && value < 2) {
      return Math.round(value * 24 * 60);
    }
    return Math.round(value);
  }

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    // Time-only Excel values are encoded on the 1899-12-30 epoch date.
    return value.getHours() * 60 + value.getMinutes();
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    const hm = trimmed.match(/^(\d+):(\d{2})(?::(\d{2}))?$/);
    if (hm) {
      return Number(hm[1]) * 60 + Number(hm[2]);
    }
    const mins = trimmed.match(/(\d+(?:\.\d+)?)\s*m/i);
    if (mins) return Math.round(Number(mins[1]));
  }

  return 0;
};

const toNumber = (value) => {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const parsed = Number(String(value).replace(/,/g, ''));
  return Number.isFinite(parsed) ? parsed : null;
};

const isTruthyText = (value) => {
  if (value === null || value === undefined) return false;
  if (typeof value === 'number') return value !== 0;
  return String(value).trim().length > 0;
};

const findSheet = (workbook, candidates) => {
  const names = workbook.SheetNames || [];
  const lower = names.map((name) => ({ name, key: name.trim().toLowerCase() }));
  for (const candidate of candidates) {
    const match = lower.find((item) => item.key === candidate || item.key.includes(candidate));
    if (match) return match.name;
  }
  return null;
};

const buildHeaderMap = (row = []) => {
  const map = {};
  row.forEach((cell, index) => {
    const header = normalizeHeader(cell);
    if (!header) return;
    Object.entries(LOGDATA_ALIASES).forEach(([field, aliases]) => {
      if (aliases.includes(header) && map[field] === undefined) {
        map[field] = index;
      }
    });
  });
  return map;
};

const getCell = (row, headerMap, field) => {
  const index = headerMap[field];
  if (index === undefined) return null;
  return row[index] ?? null;
};

const dayHasContent = (day) => (
  isTruthyText(day.workoutType) ||
  isTruthyText(day.workoutDetails) ||
  isTruthyText(day.coachNotes) ||
  isTruthyText(day.log) ||
  day.workoutDifficulty != null ||
  day.rateDifficulty != null ||
  (day.totalMiles != null && day.totalMiles > 0) ||
  (day.primaryMiles != null && day.primaryMiles > 0) ||
  (day.secondaryMiles != null && day.secondaryMiles > 0) ||
  day.totalRunMinutes > 0 ||
  day.xtrainMinutes > 0 ||
  isTruthyText(day.lift) ||
  (isTruthyText(day.sleepHours) && Number(day.sleepHours) !== 0) ||
  isTruthyText(day.location) ||
  (isTruthyText(day.vert) && Number(day.vert) !== 0) ||
  (isTruthyText(day.weight) && Number(day.weight) !== 0) ||
  isTruthyText(day.primaryShoe) ||
  isTruthyText(day.secondaryShoe) ||
  isTruthyText(day.thirdShoe)
);

const parseShoeSheet = (workbook, sheetName, status) => {
  if (!sheetName) return [];
  const sheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, raw: true });
  if (!rows.length) return [];

  // Find header row containing Nickname
  let headerRowIndex = -1;
  let headers = [];
  for (let i = 0; i < Math.min(rows.length, 20); i += 1) {
    const normalized = (rows[i] || []).map(normalizeHeader);
    if (normalized.includes('nickname') && (normalized.includes('shoe model') || normalized.includes('model'))) {
      headerRowIndex = i;
      headers = normalized;
      break;
    }
  }
  if (headerRowIndex < 0) return [];

  const idx = {
    nickname: headers.indexOf('nickname'),
    model: headers.findIndex((h) => h === 'shoe model' || h === 'model'),
    type: headers.findIndex((h) => h === 'shoe type' || h === 'type'),
    initialNotes: headers.findIndex((h) => h.includes('initial notes') || h === 'notes'),
    finalNotes: headers.findIndex((h) => h.includes('final notes')),
    totalMiles: headers.findIndex((h) => h.includes('total miles') || h === 'miles'),
  };

  const shoes = [];
  for (let r = headerRowIndex + 1; r < rows.length; r += 1) {
    const row = rows[r] || [];
    const name = String(row[idx.nickname] ?? '').trim();
    if (!name) continue;
    const lower = name.toLowerCase();
    const model = String(row[idx.model] ?? '').trim() || name;
    const modelLower = model.toLowerCase();
    if (
      lower === 'nickname' ||
      lower.includes('example') ||
      modelLower === 'mod' ||
      modelLower.includes('example') ||
      lower === 'nick1'
    ) continue;

    const type = mapLegacyShoeType(row[idx.type]);
    const notes = String(row[idx.finalNotes] ?? row[idx.initialNotes] ?? '').trim();
    const miles = toNumber(row[idx.totalMiles]) || 0;

    shoes.push({
      name,
      model,
      type,
      status,
      currentMileage: miles,
      notes,
      source: sheetName,
    });
  }

  return shoes;
};

const parseLogDataSheet = (workbook, sheetName, warnings) => {
  if (!sheetName) {
    warnings.push('No LogData sheet found. This workbook may not be a Bowerman legacy log.');
    return [];
  }

  const sheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, raw: true });
  if (!rows.length) return [];

  const headerMap = buildHeaderMap(rows[0] || []);
  if (headerMap.date === undefined) {
    warnings.push('LogData is missing a Date column.');
    return [];
  }

  const days = [];
  for (let r = 1; r < rows.length; r += 1) {
    const row = rows[r] || [];
    const dateRaw = getCell(row, headerMap, 'date');
    if (String(dateRaw || '').trim().toLowerCase() === 'totals') continue;

    const date = toIsoDate(dateRaw);
    if (!date) continue;

    const primaryMiles = toNumber(getCell(row, headerMap, 'primaryMiles'));
    const secondaryMiles = toNumber(getCell(row, headerMap, 'secondaryMiles'));
    const totalMilesRaw = toNumber(getCell(row, headerMap, 'totalMiles'));
    const totalMiles = totalMilesRaw != null && totalMilesRaw > 0
      ? totalMilesRaw
      : (primaryMiles || 0) + (secondaryMiles || 0) || null;

    const day = {
      date,
      workoutType: getCell(row, headerMap, 'workoutType'),
      workoutDifficulty: toNumber(getCell(row, headerMap, 'workoutDifficulty')),
      prescribedMileage: toNumber(getCell(row, headerMap, 'prescribedMileage')),
      workoutDetails: getCell(row, headerMap, 'workoutDetails'),
      coachNotes: getCell(row, headerMap, 'coachNotes'),
      log: getCell(row, headerMap, 'log'),
      rateDifficulty: toNumber(getCell(row, headerMap, 'rateDifficulty')),
      primaryMiles,
      secondaryMiles,
      totalMiles: totalMiles != null && totalMiles > 0 ? totalMiles : null,
      totalRunMinutes: excelTimeToMinutes(getCell(row, headerMap, 'totalRunTime')),
      xtrainMinutes: excelTimeToMinutes(getCell(row, headerMap, 'xtrainTime')),
      vert: getCell(row, headerMap, 'vert'),
      core: getCell(row, headerMap, 'core'),
      lift: getCell(row, headerMap, 'lift'),
      sleepHours: getCell(row, headerMap, 'sleepHours'),
      weight: getCell(row, headerMap, 'weight'),
      location: getCell(row, headerMap, 'location'),
      injury: getCell(row, headerMap, 'injury'),
      trainingAdjustment: getCell(row, headerMap, 'trainingAdjustment'),
      primaryShoe: getCell(row, headerMap, 'primaryShoe'),
      primaryShoeMileage: toNumber(getCell(row, headerMap, 'primaryShoeMileage')),
      secondaryShoe: getCell(row, headerMap, 'secondaryShoe'),
      secondaryShoeMileage: toNumber(getCell(row, headerMap, 'secondaryShoeMileage')),
      thirdShoe: getCell(row, headerMap, 'thirdShoe'),
      thirdShoeMileage: toNumber(getCell(row, headerMap, 'thirdShoeMileage')),
    };

    if (dayHasContent(day)) {
      days.push(day);
    }
  }

  return days;
};

const parseWeekGoalsFromMonth = (workbook, sheetName) => {
  if (!sheetName) return [];
  const sheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, raw: true });
  const goals = [];

  for (let r = 0; r < rows.length; r += 1) {
    const row = rows[r] || [];
    // Date header rows often have Monday date in col B (index 1)
    const monday = toIsoDate(row[1]);
    if (!monday) continue;

    // Look ahead a few rows for mileage target / summaries in columns J/K/L (9-11)
    // Structure varies; also scan same row area for "62-70" style values near labels
    let target = null;
    let coachSummary = null;
    let logSummary = null;

    for (let look = 0; look < 14 && r + look < rows.length; look += 1) {
      const probe = rows[r + look] || [];
      for (let c = 0; c < probe.length; c += 1) {
        const cell = probe[c];
        const text = String(cell || '').trim();
        const lower = text.toLowerCase();
        if (lower === 'week mileage target') {
          const next = probe[c + 1];
          if (next != null && String(next).trim()) target = String(next).trim();
          // sometimes value is in a merged cell one row down
          const below = rows[r + look + 1]?.[c];
          if (!target && below != null) target = String(below).trim();
        }
        if (lower === 'coach notes week summary') {
          const next = probe[c + 1];
          if (next != null && String(next).trim() && !String(next).toLowerCase().includes('week mileage')) {
            coachSummary = String(next).trim();
          }
          const below = rows[r + look + 1]?.[c];
          if (!coachSummary && below != null && String(below).trim() && !String(below).toLowerCase().includes('target')) {
            coachSummary = String(below).trim();
          }
        }
        if (lower === 'log week summary') {
          const next = probe[c + 1];
          if (next != null && String(next).trim()) logSummary = String(next).trim();
          const below = rows[r + look + 1]?.[c];
          if (!logSummary && below != null && String(below).trim()) logSummary = String(below).trim();
        }
        if (!target && /^\d+(\.\d+)?\s*[-–—]\s*\d+(\.\d+)?$/.test(text)) {
          target = text;
        }
      }
    }

    if (target || coachSummary || logSummary) {
      const { min, max } = parseMileageTarget(target);
      goals.push({
        weekStart: monday,
        goalMileageMin: min,
        goalMileageMax: max,
        coachFeedback: coachSummary || '',
        athleteReflection: logSummary || '',
        rawTarget: target || '',
      });
    }
  }

  // de-dupe by weekStart keeping first non-empty
  const byWeek = new Map();
  goals.forEach((goal) => {
    if (!byWeek.has(goal.weekStart)) byWeek.set(goal.weekStart, goal);
  });
  return [...byWeek.values()];
};

const collectShoesFromDays = (days) => {
  const names = new Map();
  days.forEach((day) => {
    [
      [day.primaryShoe, day.primaryShoeMileage],
      [day.secondaryShoe, day.secondaryShoeMileage],
      [day.thirdShoe, day.thirdShoeMileage],
    ].forEach(([name, miles]) => {
      const nick = String(name || '').trim();
      if (!nick) return;
      const lower = nick.toLowerCase();
      if (lower === 'nickname' || lower === 'nick1' || lower.includes('example')) return;
      const current = names.get(lower) || {
        name: nick,
        model: nick,
        type: 'Trainer',
        status: 'Active',
        currentMileage: 0,
        notes: '',
        source: 'LogData',
        mileageFromDays: 0,
      };
      current.mileageFromDays += Number(miles) || 0;
      names.set(lower, current);
    });
  });
  return [...names.values()];
};

export const filterDaysByDateRange = (days, startDate, endDate) => (
  days.filter((day) => {
    if (startDate && day.date < startDate) return false;
    if (endDate && day.date > endDate) return false;
    return true;
  })
);

export const parseLegacyWorkbook = (arrayBuffer) => {
  const workbook = XLSX.read(arrayBuffer, { type: 'array', cellDates: true });
  const warnings = [];

  const logDataName = findSheet(workbook, ['logdata', 'log data']);
  const currentShoesName = findSheet(workbook, ['current shoes']);
  const archiveName = findSheet(workbook, ['shoe archive', 'archived shoes']);
  const monthName = findSheet(workbook, ['month']);
  const weekName = findSheet(workbook, ['week']);

  const allDays = parseLogDataSheet(workbook, logDataName, warnings);
  const currentShoes = parseShoeSheet(workbook, currentShoesName, 'Active');
  const archivedShoes = parseShoeSheet(workbook, archiveName, 'Retired');
  const weekGoals = parseWeekGoalsFromMonth(workbook, monthName);

  // Merge shoes: inventory first, then day-referenced
  const shoeMap = new Map();
  [...currentShoes, ...archivedShoes].forEach((shoe) => {
    shoeMap.set(shoe.name.trim().toLowerCase(), { ...shoe });
  });
  collectShoesFromDays(allDays).forEach((shoe) => {
    const key = shoe.name.trim().toLowerCase();
    if (!shoeMap.has(key)) {
      shoeMap.set(key, {
        ...shoe,
        currentMileage: shoe.mileageFromDays || 0,
      });
    } else {
      const existing = shoeMap.get(key);
      if (!existing.currentMileage && shoe.mileageFromDays) {
        existing.currentMileage = shoe.mileageFromDays;
      }
    }
  });

  const dates = allDays.map((day) => day.date).sort();
  const dateMin = dates[0] || null;
  const dateMax = dates[dates.length - 1] || null;

  if (!allDays.length) {
    warnings.push('No filled training days were found in LogData.');
  }

  return {
    sheetNames: workbook.SheetNames,
    logDataSheet: logDataName,
    currentShoesSheet: currentShoesName,
    archiveShoesSheet: archiveName,
    monthSheet: monthName,
    weekSheet: weekName,
    dateMin,
    dateMax,
    days: allDays,
    shoes: [...shoeMap.values()],
    weekGoals,
    warnings,
    stats: {
      dayCount: allDays.length,
      shoeCount: shoeMap.size,
      weekGoalCount: weekGoals.length,
    },
  };
};

export const summarizeParseForRange = (parsed, startDate, endDate) => {
  const days = filterDaysByDateRange(parsed.days || [], startDate, endDate);
  const weekGoals = (parsed.weekGoals || []).filter((goal) => {
    if (startDate && goal.weekStart < startDate) return false;
    if (endDate && goal.weekStart > endDate) return false;
    return true;
  });

  const shoeNames = new Set();
  days.forEach((day) => {
    [day.primaryShoe, day.secondaryShoe, day.thirdShoe].forEach((name) => {
      if (String(name || '').trim()) shoeNames.add(String(name).trim().toLowerCase());
    });
  });

  const shoes = (parsed.shoes || []).filter((shoe) => {
    const key = shoe.name.trim().toLowerCase();
    return shoeNames.has(key) || shoe.source !== 'LogData';
  });

  // If range-filtered day shoes aren't in inventory list, still include them
  const byKey = new Map(shoes.map((shoe) => [shoe.name.trim().toLowerCase(), shoe]));
  collectShoesFromDays(days).forEach((shoe) => {
    const key = shoe.name.trim().toLowerCase();
    if (!byKey.has(key)) byKey.set(key, { ...shoe, currentMileage: shoe.mileageFromDays || 0 });
  });

  return {
    days,
    shoes: [...byKey.values()],
    weekGoals,
    dayCount: days.length,
    shoeCount: byKey.size,
    coachDayCount: days.filter((day) => (
      isTruthyText(day.workoutType) ||
      isTruthyText(day.workoutDetails) ||
      isTruthyText(day.coachNotes) ||
      day.workoutDifficulty != null
    )).length,
    athleteDayCount: days.filter((day) => (
      isTruthyText(day.log) ||
      day.rateDifficulty != null ||
      (day.totalMiles != null && day.totalMiles > 0) ||
      day.totalRunMinutes > 0 ||
      day.xtrainMinutes > 0 ||
      isTruthyText(day.lift)
    )).length,
  };
};

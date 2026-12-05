// 香港日出日落／黃金時間天文計算器 + 季節時間軸分類引擎
// 香港天文台基準坐標: 22.3193°N, 114.1694°E (UTC+8)

const HK_LAT = 22.3193;
const HK_LNG = 114.1694;
const HK_TZ = 8;

function toRad(deg) { return (deg * Math.PI) / 180; }
function toDeg(rad) { return (rad * 180) / Math.PI; }

export function getDayOfYear(date) {
  const start = new Date(date.getFullYear(), 0, 0);
  const diff = date - start + (start.getTimezoneOffset() - date.getTimezoneOffset()) * 60000;
  return Math.floor(diff / 86400000);
}

function formatClock(totalMinutes) {
  let mins = Math.round(totalMinutes);
  mins = ((mins % 1440) + 1440) % 1440;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * NOAA 簡化天文公式計算香港指定日期嘅日出、日落、黃金時間與藍調時刻
 */
export function getHKSolarTimes(date) {
  const n = getDayOfYear(date);
  const gamma = (2 * Math.PI / 365) * (n - 1);

  // Equation of time (minutes)
  const eqTime = 229.18 * (
    0.000075 +
    0.001868 * Math.cos(gamma) -
    0.032077 * Math.sin(gamma) -
    0.014615 * Math.cos(2 * gamma) -
    0.040849 * Math.sin(2 * gamma)
  );

  // Solar declination angle (radians)
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  const latRad = toRad(HK_LAT);
  // Zenith 90.833° for official sunrise/sunset
  const cosHA = (Math.cos(toRad(90.833)) / (Math.cos(latRad) * Math.cos(decl))) - Math.tan(latRad) * Math.tan(decl);
  const haDeg = toDeg(Math.acos(Math.max(-1, Math.min(1, cosHA))));

  const solarNoon = 720 - 4 * HK_LNG - eqTime + HK_TZ * 60;
  const sunriseMins = solarNoon - haDeg * 4;
  const sunsetMins = solarNoon + haDeg * 4;

  // Golden hour roughly sun altitude 0° to 6° (~48-52 mins in HK)
  const morningGoldenEnd = sunriseMins + 52;
  const eveningGoldenStart = sunsetMins - 52;
  const blueHourEnd = sunsetMins + 25;

  return {
    sunrise: formatClock(sunriseMins),
    sunset: formatClock(sunsetMins),
    morningGolden: `${formatClock(sunriseMins)} – ${formatClock(morningGoldenEnd)}`,
    eveningGolden: `${formatClock(eveningGoldenStart)} – ${formatClock(sunsetMins)}`,
    blueHour: `${formatClock(sunsetMins + 4)} – ${formatClock(blueHourEnd)}`
  };
}

// Convert [month, day] to day-of-year on a non-leap 365-day year
const CUMULATIVE_DAYS = [0, 0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];

function mdToDoy(month, day) {
  return CUMULATIVE_DAYS[month] + day;
}

function dateToDoy365(date) {
  const m = date.getMonth() + 1;
  const d = Math.min(date.getDate(), m === 2 ? 28 : 31);
  return mdToDoy(m, d);
}

// Check if doy is inside circular interval [startDoy, endDoy] (inclusive), return days remaining
function checkInterval(doy, startDoy, endDoy) {
  if (startDoy <= endDoy) {
    if (doy >= startDoy && doy <= endDoy) {
      return { active: true, remaining: endDoy - doy };
    }
    const until = startDoy > doy ? startDoy - doy : (365 - doy) + startDoy;
    return { active: false, until };
  } else {
    // Wrap around New Year (e.g., Dec 3 to Jan 12)
    if (doy >= startDoy) {
      return { active: true, remaining: (365 - doy) + endDoy };
    }
    if (doy <= endDoy) {
      return { active: true, remaining: endDoy - doy };
    }
    return { active: false, until: startDoy - doy };
  }
}

function formatMonthPeriod([m, d]) {
  const part = d <= 10 ? '上旬' : d <= 20 ? '中旬' : '下旬';
  return `${m}月${part}`;
}

/**
 * 根據參考日期 refDate 評估景點係「本週當造」、「嚟緊 1–2 週」、「嚟緊 3–4 週」、「全年皆宜」定「非當季」
 */
export function evaluateSpotTiming(spot, refDate) {
  if (spot.seasonType === 'year-round' || !spot.seasons || spot.seasons.length === 0) {
    return {
      bucket: 'year_round',
      priority: 4,
      isPeak: false,
      isActive: true,
      daysRemaining: null,
      daysUntilStart: 0,
      badgeText: spot.category === 'indoor' ? '全年適用・落雨無憂' : '全年百搭街影',
      statusType: 'year-round',
      seasonLabel: spot.category === 'indoor' ? '晴雨皆宜室內備案' : '全年 12 個月皆宜',
      seasonRangeText: '全年開放'
    };
  }

  const doy = dateToDoy365(refDate);
  let bestResult = null;

  for (const win of spot.seasons) {
    const startDoy = mdToDoy(win.start[0], win.start[1]);
    const endDoy = mdToDoy(win.end[0], win.end[1]);
    const check = checkInterval(doy, startDoy, endDoy);
    const rangeText = `${formatMonthPeriod(win.start)} – ${formatMonthPeriod(win.end)}`;

    if (check.active) {
      let isPeak = true;
      if (win.peakStart && win.peakEnd) {
        const pCheck = checkInterval(doy, mdToDoy(win.peakStart[0], win.peakStart[1]), mdToDoy(win.peakEnd[0], win.peakEnd[1]));
        isPeak = pCheck.active;
      }

      let badgeText;
      if (check.remaining <= 6) {
        badgeText = check.remaining === 0 ? '最後衝刺・季尾' : `尾班車・餘約 ${check.remaining + 1} 日`;
      } else if (isPeak) {
        const weeksLeft = Math.max(1, Math.round(check.remaining / 7));
        badgeText = `正值高峰・餘約 ${weeksLeft} 週`;
      } else {
        const weeksLeft = Math.max(1, Math.round(check.remaining / 7));
        badgeText = `當造期內・餘約 ${weeksLeft} 週`;
      }

      bestResult = {
        bucket: 'peak_now',
        priority: isPeak ? 1 : 1.5,
        isPeak,
        isActive: true,
        daysRemaining: check.remaining,
        daysUntilStart: 0,
        badgeText,
        statusType: isPeak ? 'peak' : 'active',
        seasonLabel: win.label,
        seasonRangeText: rangeText
      };
      break;
    } else {
      const daysUntil = check.until;
      let bucket = 'later';
      let priority = 5;
      let badgeText = `${win.start[0]}月登場`;
      let statusType = 'later';

      if (daysUntil <= 14) {
        bucket = 'soon_1_2w';
        priority = 2;
        badgeText = daysUntil <= 7 ? `約 ${daysUntil} 日後開季` : `約 2 週後開季`;
        statusType = 'soon-1-2';
      } else if (daysUntil <= 32) {
        bucket = 'soon_3_4w';
        priority = 3;
        const wks = Math.max(2, Math.round(daysUntil / 7));
        badgeText = `約 ${wks} 週後預告`;
        statusType = 'soon-3-4';
      }

      const candidate = {
        bucket,
        priority,
        isPeak: false,
        isActive: false,
        daysRemaining: null,
        daysUntilStart: daysUntil,
        badgeText,
        statusType,
        seasonLabel: win.label,
        seasonRangeText: rangeText
      };

      if (!bestResult || candidate.daysUntilStart < bestResult.daysUntilStart) {
        bestResult = candidate;
      }
    }
  }

  return bestResult;
}

/**
 * 計算全年 12 個月活躍度（0=非當季, 1=適合, 2=巔峰盛放），用於詳情頁 12 個月花期熱度條
 */
export function getMonthlyHeatmap(spot) {
  if (spot.seasonType === 'year-round' || !spot.seasons?.length) {
    return Array(12).fill(1);
  }
  const result = [];
  for (let m = 1; m <= 12; m++) {
    // Check 3 sample days per month (5th, 15th, 25th)
    let maxLevel = 0;
    for (const day of [5, 15, 25]) {
      const doy = mdToDoy(m, day);
      for (const win of spot.seasons) {
        const active = checkInterval(doy, mdToDoy(win.start[0], win.start[1]), mdToDoy(win.end[0], win.end[1])).active;
        if (active) {
          maxLevel = Math.max(maxLevel, 1);
          if (win.peakStart && win.peakEnd) {
            const pk = checkInterval(doy, mdToDoy(win.peakStart[0], win.peakStart[1]), mdToDoy(win.peakEnd[0], win.peakEnd[1])).active;
            if (pk) maxLevel = 2;
          } else {
            maxLevel = 2;
          }
        }
      }
    }
    result.push(maxLevel);
  }
  return result;
}

export function formatCantoneseDate(date) {
  const m = date.getMonth() + 1;
  const d = date.getDate();
  const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
  return `${date.getFullYear()}年${m}月${d}日（星期${weekdays[date.getDay()]}）`;
}

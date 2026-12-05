export type NseSessionState = 'OPEN' | 'PRE_OPEN' | 'AFTER_HOURS' | 'WEEKEND';

export interface NseSessionInfo {
  status: NseSessionState;
  isMarketOpen: boolean;
  label: string;
  analysisModeNote: string;
  istTime: string;
}

/**
 * Determines current NSE Equity trading session status in IST (UTC+5:30).
 * Regular NSE trading hours: Monday–Friday, 09:15 to 15:30 IST.
 * Pre-open session: Monday–Friday, 09:00 to 09:15 IST.
 */
export function getNseSessionInfo(now = new Date()): NseSessionInfo {
  const istString = now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
  const istDate = new Date(istString);

  const day = istDate.getDay(); // 0 = Sun, 6 = Sat
  const hours = istDate.getHours();
  const minutes = istDate.getMinutes();
  const totalMinutes = hours * 60 + minutes;

  const formattedIst = now.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  if (day === 0 || day === 6) {
    return {
      status: 'WEEKEND',
      isMarketOpen: false,
      label: 'NSE Closed (Weekend) · EOD Mode',
      analysisModeNote:
        'NSE is closed for the weekend. Full analysis is running on the latest completed NSE session (EOD + last 15m bars) for next-session preparation.',
      istTime: `${formattedIst} IST`,
    };
  }

  if (totalMinutes >= 9 * 60 && totalMinutes < 9 * 60 + 15) {
    return {
      status: 'PRE_OPEN',
      isMarketOpen: false,
      label: 'NSE Pre-Open (09:00–09:15 IST)',
      analysisModeNote:
        'NSE pre-open call auction is active. Analysis reflects prior session close until regular trading opens at 09:15 IST.',
      istTime: `${formattedIst} IST`,
    };
  }

  if (totalMinutes >= 9 * 60 + 15 && totalMinutes <= 15 * 60 + 30) {
    return {
      status: 'OPEN',
      isMarketOpen: true,
      label: 'NSE Market Open · ~15m Delayed',
      analysisModeNote:
        'NSE regular session is active (09:15–15:30 IST). Public Yahoo Finance quotes are delayed ~15 minutes.',
      istTime: `${formattedIst} IST`,
    };
  }

  return {
    status: 'AFTER_HOURS',
    isMarketOpen: false,
    label: 'NSE After-Hours · EOD Mode',
    analysisModeNote:
      'NSE regular trading hours (09:15–15:30 IST) are closed. Full analysis is active using the latest completed NSE closing session for next-day prep.',
    istTime: `${formattedIst} IST`,
  };
}

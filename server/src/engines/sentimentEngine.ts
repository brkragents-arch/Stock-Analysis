import { RawNewsArticle } from '../adapters/marketDataAdapter.js';
import { NewsItem, SentimentAnalysis } from '../types/market.js';

const BULLISH_TERMS = [
  'beats', 'beat', 'surge', 'surges', 'jumps', 'rally', 'rallies', 'upgrade', 'upgraded',
  'buy rating', 'outperform', 'order win', 'bags order', 'wins contract', 'record profit',
  'profit jumps', 'profit rises', 'strong growth', 'expansion', 'dividend', 'buyback',
  'stake hike', 'fii buying', 'approval', 'launch', 'breakout', 'all-time high', 'bullish',
];

const BEARISH_TERMS = [
  'misses', 'miss', 'plunge', 'plunges', 'falls', 'drops', 'slump', 'downgrade', 'downgraded',
  'sell rating', 'underperform', 'probe', 'sebi notice', 'penalty', 'fine', 'fraud', 'resigns',
  'resignation', 'profit falls', 'net loss', 'loss widens', 'weak demand', 'cut target',
  'default', 'pledge', 'litigation', 'bearish', 'sell-off', 'warning', 'margin pressure',
];

const SPECULATIVE_TERMS = [
  'rumour', 'rumor', 'buzz', 'sources say', 'likely to', 'may consider', 'speculation', 'unconfirmed',
];

function categorizeHeadline(title: string): NewsItem['category'] {
  const t = title.toLowerCase();
  if (/(q1|q2|q3|q4|quarter|earnings|results|profit|revenue|ebitda|margin)/i.test(t)) {
    return 'Quarterly Results';
  }
  if (/(order|contract|project|expansion|capex|plant|launch|partnership|deal win)/i.test(t)) {
    return 'Order / Expansion';
  }
  if (/(merger|acquisition|acquire|demerger|dividend|bonus|split|buyback|stake)/i.test(t)) {
    return 'M&A / Corporate Action';
  }
  if (/(sebi|rbi|regulator|penalty|notice|court|governance|audit|resign|insider)/i.test(t)) {
    return 'Regulatory / Governance';
  }
  if (/(fii|dii|brokerage|target price|upgrade|downgrade|block deal|bulk deal|mutual fund)/i.test(t)) {
    return 'Brokerage / Institutional';
  }
  return 'General Market';
}

export function scoreArticle(raw: RawNewsArticle): NewsItem {
  const lower = raw.title.toLowerCase();
  let hits = 0;

  for (const term of BULLISH_TERMS) {
    if (lower.includes(term)) hits += 1;
  }
  for (const term of BEARISH_TERMS) {
    if (lower.includes(term)) hits -= 1;
  }

  const isSpeculative = SPECULATIVE_TERMS.some((term) => lower.includes(term));
  const rawScore = Math.max(-1, Math.min(1, hits * 0.45));
  // Discount speculative headlines so rumors don't dominate confirmed facts
  const adjustedScore = isSpeculative ? Math.round(rawScore * 50) / 100 : Math.round(rawScore * 100) / 100;

  const sentiment: NewsItem['sentiment'] =
    adjustedScore >= 0.2 ? 'Bullish' : adjustedScore <= -0.2 ? 'Bearish' : 'Neutral';

  return {
    title: raw.title,
    link: raw.link,
    publisher: raw.publisher,
    publishedAt: raw.publishedAt,
    sentiment,
    sentimentScore: adjustedScore,
    category: categorizeHeadline(raw.title),
    isSpeculative,
  };
}

export function computeSentimentAnalysis(rawArticles: RawNewsArticle[]): SentimentAnalysis {
  if (!rawArticles || rawArticles.length === 0) {
    return {
      score: 50,
      label: 'Insufficient data',
      bullishCount: 0,
      bearishCount: 0,
      neutralCount: 0,
      articles: [],
      summary: 'No recent verified news headlines found from public NSE/RSS feeds. Neutral baseline (50) applied.',
    };
  }

  const articles = rawArticles.map(scoreArticle);
  let bullishCount = 0;
  let bearishCount = 0;
  let neutralCount = 0;
  let sumScore = 0;

  for (const a of articles) {
    sumScore += a.sentimentScore;
    if (a.sentiment === 'Bullish') bullishCount++;
    else if (a.sentiment === 'Bearish') bearishCount++;
    else neutralCount++;
  }

  const avg = sumScore / articles.length; // -1 to +1
  const score = Math.max(0, Math.min(100, Math.round(50 + avg * 45)));

  const label: SentimentAnalysis['label'] =
    score >= 68
      ? 'Bullish'
      : score >= 56
      ? 'Moderately Bullish'
      : score >= 44
      ? 'Neutral'
      : score >= 32
      ? 'Moderately Bearish'
      : 'Bearish';

  const summary = `Analyzed ${articles.length} recent headlines: ${bullishCount} bullish, ${bearishCount} bearish, ${neutralCount} neutral. Overall news sentiment is ${label.toLowerCase()}.`;

  return {
    score,
    label,
    bullishCount,
    bearishCount,
    neutralCount,
    articles,
    summary,
  };
}

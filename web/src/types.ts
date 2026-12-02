export interface ThreePtShotEvent {
  period: number;
  clock: string;
  side: 'oakland' | 'opponent';
  player: string;
  made: boolean;
}

export interface GameRecord {
  season: string;
  gameDate: string;
  gameId: string;
  location: 'Home' | 'Away' | 'Neutral' | 'Unknown';
  opponent: string;
  opponentRank: number | null;
  result: 'W' | 'L' | null;
  oaklandScore: number | null;
  opponentScore: number | null;
  oakland3pm: number | null;
  oakland3pa: number | null;
  oakland3pPct: number | null;
  opponent3pm: number | null;
  opponent3pa: number | null;
  first3ptPlayer: string | null;
  first3ptPeriod: string | null;
  first3ptClock: string | null;
  first3ptElapsedSec: number | null;
  opponentFirst3ptPlayer: string | null;
  opponentFirst3ptPeriod: string | null;
  opponentFirst3ptClock: string | null;
  maxConsecutive3pm: number | null;
  maxConsecutive3pmWindow: string | null;
  maxConsecutive3pMiss: number | null;
  maxConsecutive3pMissWindow: string | null;
  pbpAvailable: boolean;
  boxscoreUrl: string | null;
  threePtEvents: ThreePtShotEvent[];
}

export interface PlayerGameStreak {
  player: string;
  streak: number;
  made: number;
  attempts: number;
  game: GameRecord;
}

export interface ThreePointStreak {
  active: boolean;
  count: number;
  asOfDate: string;
  latestGameId: string | null;
  latestGameSeason: string | null;
  latestGameOpponent: string | null;
  latestGameLocation: string | null;
  latestGame3pm: number | null;
  latestGame3pa: number | null;
  latestGameFirst3Player: string | null;
  latestGameFirst3Period: string | null;
  latestGameFirst3Clock: string | null;
  lastZeroDate: string;
  lastZeroOpponent: string;
  yearsActive: number | null;
  anchorDate: string;
  anchorCount: number;
  gamesSinceAnchor: number;
  ncaaRankNote: string;
  nextGame?: NcaaNextGame | null;
}

export interface NcaaStreakGame {
  eventId?: string;
  date: string;
  opponent: string;
  location: string;
  result: 'W' | 'L' | null;
  score: string | null;
  threePm: number | null;
  threePa: number | null;
}

export interface NcaaNextGame {
  eventId?: string;
  date: string;
  tipoffEt?: string | null;
  opponent: string;
  location: string;
}

export interface NcaaCloseCall {
  date: string;
  opponent: string;
  threePm: number;
  threePa: number | null;
  result: 'W' | 'L' | null;
  score: string | null;
}

export interface NcaaTrackedTeam {
  rank?: number;
  school: string;
  espnId: string;
  abbr: string;
  conference: string;
  isOakland: boolean;
  active: boolean;
  count: number;
  anchorDate: string;
  anchorCount: number;
  gamesSinceAnchor: number;
  asOfDate: string;
  lastZeroDate: string | null;
  lastZeroNote: string;
  snappedAt: number | null;
  snappedDate: string | null;
  snappedOpponent: string | null;
  snappedLine: string | null;
  gapToLeader?: number;
  deltaVsOakland?: number;
  latestGame: NcaaStreakGame | null;
  nextGame: NcaaNextGame | null;
  closeCalls: NcaaCloseCall[];
  recentGames: NcaaStreakGame[];
}

export interface NcaaRecentFeedItem {
  school: string;
  abbr: string;
  isOakland: boolean;
  date: string;
  opponent: string;
  location: string;
  result: 'W' | 'L' | null;
  score: string | null;
  threePm: number | null;
  threePa: number | null;
  snapped: boolean;
  closeCall: boolean;
}

export interface NcaaStreaksPayload {
  syncedAt: string | null;
  sourceNote: string;
  oaklandRank: number | null;
  ncaaRankNote: string;
  trackedCount: number;
  top10: NcaaTrackedTeam[];
  activeTeams: NcaaTrackedTeam[];
  snappedTeams: NcaaTrackedTeam[];
  recentGames: NcaaRecentFeedItem[];
}

export interface RosterPlayer {
  name: string;
  jersey: string | null;
  position: string | null;
  classYear: string | null;
}

export interface CurrentRosterPayload {
  season: string;
  syncedAt: string | null;
  source: string;
  players: RosterPlayer[];
}

export interface DatasetPayload {
  generatedAt: string;
  asOfDate: string;
  totalGames: number;
  pbpGames: number;
  seasons: string[];
  streak?: ThreePointStreak;
  ncaaStreaks?: NcaaStreaksPayload;
  currentRoster?: CurrentRosterPayload;
  games: GameRecord[];
}

export interface MinuteBin {
  min: number;
  count: number;
  wins: number;
  losses: number;
  pct: number;
  cumPct: number;
  games: GameRecord[];
}

export interface TimingBucket {
  label: string;
  sub: string;
  games: number;
  wins: number;
  losses: number;
  winPct: number;
  sharePct: number;
}

export interface PlayerSummary {
  player: string;
  first3Count: number;
  wins: number;
  losses: number;
  winPct: number;
  avgElapsedSec: number;
  fastestSec: number;
  latestSec: number;
  seasons: string[];
  games: GameRecord[];
}

export interface SeasonSummary {
  season: string;
  games: number;
  wins: number;
  losses: number;
  total3pm: number;
  total3pa: number;
  pct3p: number;
  avg3pm: number;
  avg3pa: number;
  max3pm: number;
  min3pm: number;
  medianFirst3Sec: number | null;
  topFirst3Player: string;
  topFirst3Count: number;
}

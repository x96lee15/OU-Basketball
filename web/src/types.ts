export interface ThreePtShotEvent {
  period: number;
  clock: string;
  side: 'oakland' | 'opponent';
  player: string;
  made: boolean;
  assistedBy?: string;
  secondChance?: boolean;
  clutch?: boolean;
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
  boxscorePlayer3pt?: { player: string; made: number; attempts: number }[];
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

export interface WinRateBucket {
  label: string;
  games: number;
  wins: number;
  losses: number;
  winPct: number;
}

export interface LocationSplit {
  location: string;
  games: number;
  wins: number;
  losses: number;
  winPct: number;
  oak3pmPerGame: number;
  oak3paPerGame: number;
  oak3pPct: number;
  opp3pPct: number | null;
}

export interface HalfSplit {
  label: string;
  threePm: number;
  threePa: number;
  pct3p: number;
  sharePct: number;
}

export interface SegmentSplit {
  label: string;
  threePm: number;
  threePa: number;
  pct3p: number;
}

export interface ClutchShooter {
  player: string;
  threePm: number;
  threePa: number;
  pct3p: number;
  goAhead: number;
  tying: number;
  final2Min: number;
}

export interface NotableClutchShot {
  gameDate: string;
  gameId: string;
  season: string;
  opponent: string;
  result: 'W' | 'L' | null;
  score: string;
  player: string;
  assistedBy: string | null;
  period: string;
  clock: string;
  clockRem: number;
  scoreBefore: string;
  scoreAfter: string;
  tag: string;
}

export interface ClockDrought {
  durationSec: number;
  durationFmt: string;
  window: string;
  gameDate: string;
  gameId: string;
  season: string;
  opponent: string;
  result: 'W' | 'L' | null;
  score: string;
  oak3pm: number | null;
  oak3pa: number | null;
}

export interface Career3ptPlayer {
  player: string;
  games: number;
  threePm: number;
  threePa: number;
  pct3p: number;
  assistedPct: number;
  clutch3pm: number;
  games5Plus: number;
  games7Plus: number;
  bestGame: string;
  bestGameDate: string;
  bestGameOpponent: string;
  seasons: string[];
}

export interface SingleGameExplosion {
  player: string;
  made: number;
  attempts: number;
  pct3p: number;
  gameDate: string;
  gameId: string;
  season: string;
  opponent: string;
  result: 'W' | 'L' | null;
  score: string;
}

export interface OpponentSplit {
  opponent: string;
  games: number;
  wins: number;
  losses: number;
  winPct: number;
  oak3pmPerGame: number;
  oak3pPct: number;
  opp3pmPerGame: number | null;
  opp3pPct: number | null;
  marginPerGame: number | null;
}

export interface OppTorchedGame {
  gameDate: string;
  gameId: string;
  season: string;
  opponent: string;
  location: string;
  result: 'W' | 'L' | null;
  score: string;
  opp3pm: number;
  opp3pa: number;
  opp3pPct: number;
  oak3pm: number | null;
  oak3pa: number | null;
}

export interface DeepAnalyticsPayload {
  winningFormula: {
    by3pmTier: WinRateBucket[];
    by3pPctTier: WinRateBucket[];
    by3pmDiff: WinRateBucket[];
    byLocation: LocationSplit[];
  };
  shotContext: {
    total3pm: number;
    total3pa: number;
    pct3p: number;
    assisted3pm: number;
    unassisted3pm: number;
    assistedPct: number;
    secondChance3pm: number;
    secondChance3pa: number;
    secondChancePct: number;
    regular3pm: number;
    regular3pa: number;
    regularPct: number;
    halfSplits: HalfSplit[];
    segmentSplits: SegmentSplit[];
  };
  clutch: {
    clutch3pm: number;
    clutch3pa: number;
    clutch3pPct: number;
    final2Min3pm: number;
    final2Min3pa: number;
    final2Min3pPct: number;
    goAhead3pm: number;
    gameTying3pm: number;
    final10Sec3pm: number;
    topClutchShooters: ClutchShooter[];
    notableClutchShots: NotableClutchShot[];
  };
  droughts: {
    longestClockDroughts: ClockDrought[];
  };
  passerCombos: {
    topAssisters: { player: string; assistsOn3s: number }[];
    topDuos: { passer: string; shooter: string; count: number }[];
  };
  playerCareer3pt: Career3ptPlayer[];
  topSingleGames: SingleGameExplosion[];
  opponentBreakdown: {
    opponents: OpponentSplit[];
    mostOpp3pmGames: OppTorchedGame[];
  };
}

export interface TeamSeasonRecord {
  season: string;
  division: string;
  conference: string;
  postseason: string;
  games: number;
  wins: number;
  losses: number;
  confWins: number | null;
  confLosses: number | null;
  total3pm: number;
  total3pa: number;
  pct3p: number;
  avg3pm: number;
  avg3pa: number;
  fgm: number | null;
  fga: number | null;
  threePtAttemptRate: number | null;
  ppg: number | null;
  opp3pm: number | null;
  opp3pa: number | null;
  oppPct3p: number | null;
  ncaaRank3pmPerGame: number | null;
  ncaaRank3paPerGame: number | null;
  ncaaRank3pPct: number | null;
  hasGameLog: boolean;
  gameLogGames: number;
  pbpGames: number;
  max3pm: number | null;
  min3pm: number | null;
  medianFirst3Sec: number | null;
  topFirst3Player: string;
  topFirst3Count: number;
  isLiveSeason: boolean;
  source: string;
}

export interface D2MilestoneRecord {
  season: string;
  era: string;
  record: string;
  games: number;
  total3pm: number;
  total3pa: number | null;
  pct3p: number | null;
  avg3pm: number;
  note: string;
}

export interface TeamSeasonsPayload {
  eraLabel: string;
  seasonCount: number;
  totals: {
    games: number;
    wins: number;
    losses: number;
    total3pm: number;
    total3pa: number;
    pct3p: number;
    avg3pm: number;
    avg3pa: number;
  };
  seasons: TeamSeasonRecord[];
  d2Milestones: D2MilestoneRecord[];
  sourceNote: string;
}

export interface RecordBookGame {
  gameDate: string;
  dateDisplay: string;
  location: 'Home' | 'Away' | 'Neutral' | 'Unknown';
  opponent: string;
  opponentRank?: number;
  result: 'W' | 'L';
  oaklandScore: number;
  opponentScore: number;
  isConf?: boolean;
  note?: string;
}

export interface RecordBookSeason {
  season: string;
  coach: string;
  division: string;
  conference: string;
  wins: number;
  losses: number;
  confWins: number | null;
  confLosses: number | null;
  confFinish: string;
  postseason: string;
  gamesPlayed: number;
  total3pm: number | null;
  total3pa: number | null;
  pct3p: number | null;
  avg3pm: number | null;
  milestoneNote: string;
  games: RecordBookGame[];
}

export interface HistoricalRecordBookPayload {
  sourceNote: string;
  seasonCount: number;
  totalGames: number;
  seasons: RecordBookSeason[];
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
  deepAnalytics?: DeepAnalyticsPayload;
  teamSeasons?: TeamSeasonsPayload;
  historicalRecordBook?: HistoricalRecordBookPayload;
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

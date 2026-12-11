import {
  Activity,
  BarChart3,
  CheckCircle2,
  Flame,
  RefreshCw,
  Table2,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { computeHeadlineStats, formatElapsed, formatPeriodShort } from './analytics';
import { loadDataset, syncCurrentSeason } from './api';
import { DeepAnalyticsView } from './components/DeepAnalyticsView';
import { GameDossierDrawer } from './components/GameDossierDrawer';
import { GameLogTable } from './components/GameLogTable';
import { NcaaStreaksView } from './components/NcaaStreaksView';
import { PlayerDossierDrawer } from './components/PlayerDossierDrawer';
import { PlayersView } from './components/PlayersView';
import { SeasonsView } from './components/SeasonsView';
import { StreaksView } from './components/StreaksView';
import { TimingHistogramView } from './components/TimingHistogramView';
import type { DatasetPayload, GameRecord } from './types';

type TabKey = 'games' | 'timing' | 'analytics' | 'streaks' | 'ncaa' | 'players' | 'seasons';
type AnalyticsSubTab = 'clutch' | 'formula' | 'opponents';
type PlayersSubTab = 'first3' | 'career' | 'explosions';
type NcaaSubTab = 'top10' | 'all';

interface RouteState {
  tab: TabKey;
  analyticsSub: AnalyticsSubTab;
  playersSub: PlayersSubTab;
  ncaaSub: NcaaSubTab;
}

function routeToPath(r: RouteState): string {
  switch (r.tab) {
    case 'games':
      return '/';
    case 'timing':
      return '/timing';
    case 'analytics':
      if (r.analyticsSub === 'formula') return '/analytics/winning-formula';
      if (r.analyticsSub === 'opponents') return '/analytics/opponents';
      return '/analytics/clutch';
    case 'streaks':
      return '/streaks';
    case 'ncaa':
      return r.ncaaSub === 'all' ? '/ncaa-top-10/all' : '/ncaa-top-10';
    case 'players':
      if (r.playersSub === 'career') return '/players/career';
      if (r.playersSub === 'explosions') return '/players/explosions';
      return '/players/first-3';
    case 'seasons':
      return '/seasons';
  }
}

function routeToTitle(r: RouteState): string {
  switch (r.tab) {
    case 'games':
      return "GrizzThree — Oakland University Men's Basketball 3-Point Tracker";
    case 'timing':
      return 'Timing & Histogram — GrizzThree';
    case 'analytics':
      if (r.analyticsSub === 'formula') return 'Winning Formula & Splits — Analytics — GrizzThree';
      if (r.analyticsSub === 'opponents') return 'Opponents & Rivals — Analytics — GrizzThree';
      return 'Clutch, Duos & Droughts — Analytics — GrizzThree';
    case 'streaks':
      return 'In-Game Streaks — GrizzThree';
    case 'ncaa':
      return 'NCAA Top 10 — GrizzThree';
    case 'players':
      if (r.playersSub === 'career') return 'Career 3PT Leaders — Players — GrizzThree';
      if (r.playersSub === 'explosions') return '7+ 3PM Single-Game Explosions — Players — GrizzThree';
      return 'First 3-Pointer Leaders — Players — GrizzThree';
    case 'seasons':
      return 'Seasons & Trends — GrizzThree';
  }
}

function parseRouteFromPath(pathname: string): RouteState {
  const cleaned = pathname
    .replace(/^\/grizzthree(?=\/|$)/i, '')
    .replace(/\/+$/, '')
    .toLowerCase();

  const base: RouteState = {
    tab: 'games',
    analyticsSub: 'clutch',
    playersSub: 'first3',
    ncaaSub: 'top10',
  };

  if (cleaned === '/timing') return { ...base, tab: 'timing' };
  if (cleaned === '/streaks') return { ...base, tab: 'streaks' };
  if (cleaned === '/seasons') return { ...base, tab: 'seasons' };

  if (cleaned === '/analytics' || cleaned === '/analytics/clutch') {
    return { ...base, tab: 'analytics', analyticsSub: 'clutch' };
  }
  if (cleaned === '/analytics/winning-formula' || cleaned === '/analytics/formula') {
    return { ...base, tab: 'analytics', analyticsSub: 'formula' };
  }
  if (cleaned === '/analytics/opponents') {
    return { ...base, tab: 'analytics', analyticsSub: 'opponents' };
  }

  if (cleaned === '/ncaa-top-10' || cleaned === '/ncaa') {
    return { ...base, tab: 'ncaa', ncaaSub: 'top10' };
  }
  if (cleaned === '/ncaa-top-10/all' || cleaned === '/ncaa/all') {
    return { ...base, tab: 'ncaa', ncaaSub: 'all' };
  }

  if (cleaned === '/players' || cleaned === '/players/first-3') {
    return { ...base, tab: 'players', playersSub: 'first3' };
  }
  if (cleaned === '/players/career') {
    return { ...base, tab: 'players', playersSub: 'career' };
  }
  if (cleaned === '/players/explosions') {
    return { ...base, tab: 'players', playersSub: 'explosions' };
  }

  return base;
}

export default function App() {
  const [route, setRoute] = useState<RouteState>(() =>
    typeof window !== 'undefined'
      ? parseRouteFromPath(window.location.pathname)
      : { tab: 'games', analyticsSub: 'clutch', playersSub: 'first3', ncaaSub: 'top10' },
  );
  const tab = route.tab;
  const [payload, setPayload] = useState<DatasetPayload | null>(null);
  const [dataMode, setDataMode] = useState<'api' | 'static'>('static');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [seasonFilter, setSeasonFilter] = useState<string>('All');
  const [selectedGame, setSelectedGame] = useState<GameRecord | null>(null);
  const [selectedPlayer, setSelectedPlayer] = useState<string | null>(null);

  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone?: 'info' | 'warning' } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    loadDataset()
      .then(({ data, mode }) => {
        if (!cancelled) {
          setPayload(data);
          setDataMode(mode);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load data');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const stats = useMemo(() => (payload ? computeHeadlineStats(payload.games) : null), [payload]);

  useEffect(() => {
    if (!selectedGame && !selectedPlayer) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [selectedGame, selectedPlayer]);

  const handleSync = async () => {
    setSyncing(true);
    setNotice(null);
    try {
      const latestSeason = payload?.seasons[0] ?? '2026-27';
      const res = await syncCurrentSeason(latestSeason);
      if (res.data) {
        setPayload(res.data);
        setDataMode('api');
      }
      setNotice({ text: res.message, tone: res.synced ? 'info' : 'warning' });
    } catch (err) {
      setNotice({ text: err instanceof Error ? err.message : 'Sync failed', tone: 'warning' });
    } finally {
      setSyncing(false);
    }
  };

  const navigateRoute = (patch: Partial<RouteState>) => {
    setRoute((prev) => {
      const next = { ...prev, ...patch };
      if (typeof window !== 'undefined') {
        const targetPath = routeToPath(next);
        if (window.location.pathname !== targetPath) {
          window.history.pushState(next, '', targetPath);
        }
      }
      return next;
    });
  };

  const navigateTab = (nextTab: TabKey) => {
    navigateRoute({ tab: nextTab });
  };

  useEffect(() => {
    const onPopState = () => {
      setRoute(parseRouteFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navTabsRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    document.title = routeToTitle(route);
    const activeBtn = navTabsRef.current?.querySelector<HTMLElement>('.nav-tab.active');
    activeBtn?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [route]);

  const handleJumpToSeason = (season: string) => {
    setSeasonFilter(season);
    navigateTab('games');
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <a
            href="/"
            className="brand"
            onClick={(e) => {
              e.preventDefault();
              navigateTab('games');
            }}
          >
            <div className="brand-mark" aria-hidden="true">
              OU3
            </div>
            <div className="brand-title">
              <span className="brand-name">GrizzThree</span>
              <span className="brand-sub">Oakland University Men&apos;s Basketball · 3PT Archive</span>
            </div>
          </a>

          <nav ref={navTabsRef} className="nav-tabs" aria-label="Primary navigation">
            <button
              type="button"
              className={`nav-tab ${tab === 'games' ? 'active' : ''}`}
              onClick={() => navigateTab('games')}
            >
              <Table2 size={14} /> Game Log
            </button>
            <button
              type="button"
              className={`nav-tab ${tab === 'timing' ? 'active' : ''}`}
              onClick={() => navigateTab('timing')}
            >
              <BarChart3 size={14} /> Timing
            </button>
            <button
              type="button"
              className={`nav-tab ${tab === 'analytics' ? 'active' : ''}`}
              onClick={() => navigateTab('analytics')}
            >
              <Activity size={14} /> Analytics
            </button>
            <button
              type="button"
              className={`nav-tab ${tab === 'streaks' ? 'active' : ''}`}
              onClick={() => navigateTab('streaks')}
            >
              <Flame size={14} /> In-Game Streaks
            </button>
            <button
              type="button"
              className={`nav-tab ${tab === 'ncaa' ? 'active' : ''}`}
              onClick={() => navigateTab('ncaa')}
            >
              <Trophy size={14} /> NCAA Top 10
            </button>
            <button
              type="button"
              className={`nav-tab ${tab === 'players' ? 'active' : ''}`}
              onClick={() => navigateTab('players')}
            >
              <Users size={14} /> Players
            </button>
            <button
              type="button"
              className={`nav-tab ${tab === 'seasons' ? 'active' : ''}`}
              onClick={() => navigateTab('seasons')}
            >
              <TrendingUp size={14} /> Seasons &amp; Trends
            </button>
          </nav>

          {dataMode === 'api' && (
            <div className="topbar-actions">
              <button
                type="button"
                className="sync-btn"
                onClick={handleSync}
                disabled={syncing}
                title="Scrape latest games from goldengrizzlies.com via local API server"
              >
                <RefreshCw size={13} className={syncing ? 'spin' : ''} />
                {syncing ? 'Syncing...' : `Sync ${payload?.seasons[0] ?? '2026-27'}`}
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="main-container">
        <div className="page-header">
          <div>
            <h1>Oakland University Men&apos;s Basketball 3-Point Statistics</h1>
            <p className="page-subtitle">
              Play-by-play and box score 3-point archive across{' '}
              <span className="mono">{payload?.seasons.length ?? 23}</span> seasons (
              {payload?.seasons.length
                ? `${payload.seasons[payload.seasons.length - 1]} through ${payload.seasons[0]}`
                : '2004-05 through 2026-27'}
              ) · Exhibition games excluded · Normalized player &amp; opponent names.
            </p>
          </div>

          {payload && (
            <div className="meta-inline">
              <span className="meta-chip">
                Through <strong className="mono">{payload.asOfDate}</strong> ·{' '}
                <span className="mono">{payload.totalGames}</span> Games
              </span>
              <span className="meta-chip verified">
                <CheckCircle2 size={13} />{' '}
                <span className="mono">
                  {payload.pbpGames}/{payload.totalGames}
                </span>{' '}
                Play-by-Play Verified
              </span>
              {dataMode === 'api' && <span className="meta-chip gold">Live API Connected</span>}
            </div>
          )}
        </div>

        {notice && (
          <div className={`notice-banner ${notice.tone === 'warning' ? 'warning' : ''}`}>
            <span>{notice.text}</span>
            <button type="button" className="notice-close" onClick={() => setNotice(null)}>
              ✕
            </button>
          </div>
        )}

        {error && (
          <div className="notice-banner warning">
            <span>{error}</span>
          </div>
        )}

        {payload?.streak && (
          <section className="streak-banner" aria-label="Oakland consecutive games with a made 3-pointer streak">
            <div className="streak-left">
              <div className="streak-eyebrow">
                <span className="streak-dot" aria-hidden="true" />
                <Flame size={13} />
                {payload.streak.active ? 'Active 3-Pointer Streak' : '3-Pointer Streak Ended'}
                {payload.streak.yearsActive !== null && ` · ${payload.streak.yearsActive} Years`}
              </div>
              <div className="streak-figure">
                <span className="streak-number">{payload.streak.count.toLocaleString()}</span>
                <span className="streak-caption">Consecutive Games With a Made 3-Pointer</span>
              </div>
              <div className="streak-context">
                Last 0-3PT game: <strong>Jan. 30, 1988 vs. {payload.streak.lastZeroOpponent}</strong> ·{' '}
                {payload.streak.ncaaRankNote}
                {payload.ncaaStreaks && tab !== 'ncaa' && (
                  <>
                    {' · '}
                    <button
                      type="button"
                      onClick={() => navigateTab('ncaa')}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        padding: 0,
                        color: '#f2d57e',
                        fontWeight: 700,
                        cursor: 'pointer',
                        textDecoration: 'underline',
                      }}
                    >
                      NCAA Top 10 →
                    </button>
                  </>
                )}
              </div>
            </div>

            {(payload.streak.latestGameOpponent || payload.streak.nextGame) && (
              <div className="streak-right">
                {payload.streak.latestGameOpponent && (
                  <button
                    type="button"
                    className="streak-latest-btn"
                    onClick={() => {
                      const latest = payload.games.find(
                        (g) => g.gameDate === payload.streak!.asOfDate && g.gameId === payload.streak!.latestGameId,
                      );
                      if (latest) setSelectedGame(latest);
                    }}
                  >
                    <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#f2d57e', fontWeight: 700 }}>
                      Latest Extension · Game #{payload.streak.count.toLocaleString()}
                    </div>
                    <div style={{ fontSize: 13.5, fontWeight: 700, marginTop: 2 }}>
                      <span className="mono">{payload.streak.asOfDate}</span>{' '}
                      {payload.streak.latestGameLocation === 'Away' ? 'at' : 'vs.'}{' '}
                      {payload.streak.latestGameOpponent} ({payload.streak.latestGame3pm}–{payload.streak.latestGame3pa} 3PT)
                    </div>
                    {payload.streak.latestGameFirst3Player && (
                      <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 2 }}>
                        1st 3PT: <strong>{payload.streak.latestGameFirst3Player}</strong> ·{' '}
                        <span className="mono">
                          {formatPeriodShort(payload.streak.latestGameFirst3Period)}{' '}
                          {payload.streak.latestGameFirst3Clock}
                        </span>
                      </div>
                    )}
                  </button>
                )}

                {payload.streak.nextGame && (
                  <div className="streak-next-card">
                    <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#7ee7b3', fontWeight: 700 }}>
                      Next Game · Going for #{(payload.streak.active ? payload.streak.count + 1 : 1).toLocaleString()}
                    </div>
                    <div style={{ fontSize: 13.5, fontWeight: 700, marginTop: 2 }}>
                      {payload.streak.nextGame.location === 'Away' ? 'at' : 'vs.'}{' '}
                      {payload.streak.nextGame.opponent}
                    </div>
                    <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 2 }}>
                      <span className="mono">{payload.streak.nextGame.date}</span>
                      {payload.streak.nextGame.tipoffEt ? ` · ${payload.streak.nextGame.tipoffEt}` : ''} ·{' '}
                      {payload.streak.nextGame.location}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {stats && payload && (
          <section className="summary-strip" aria-label="Archive headline records">
            <div
              className="summary-cell"
              style={{ cursor: 'pointer' }}
              onClick={() => stats.fastestGames[0] && setSelectedGame(stats.fastestGames[0])}
            >
              <div className="summary-label">Fastest 1st 3-Pointer</div>
              <div className="summary-value">
                <span className="mono" style={{ color: 'var(--accent-gold)' }}>
                  {stats.fastestSec}s
                </span>
                <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink-secondary)' }}>
                  1H 19:54 (Tie ×{stats.fastestGames.length})
                </span>
              </div>
              <div className="summary-sub">
                {stats.fastestGames.map((g) => `${g.first3ptPlayer} (${g.gameDate.slice(0, 4)})`).join(' · ')}
              </div>
            </div>

            <div
              className="summary-cell"
              style={{ cursor: 'pointer' }}
              onClick={() => stats.longestGames[0] && setSelectedGame(stats.longestGames[0])}
            >
              <div className="summary-label">Longest Wait for 1st 3PT</div>
              <div className="summary-value">
                <span className="mono" style={{ color: 'var(--accent-amber)' }}>
                  {formatElapsed(stats.longestSec)}
                </span>
                <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink-secondary)' }}>
                  2H {stats.longestGames[0]?.first3ptClock}
                </span>
              </div>
              <div className="summary-sub">
                {stats.longestGames[0]?.first3ptPlayer} · {stats.longestGames[0]?.gameDate} vs{' '}
                {stats.longestGames[0]?.opponent}
              </div>
            </div>

            <div
              className="summary-cell"
              style={{ cursor: 'pointer' }}
              onClick={() => stats.most3Games[0] && setSelectedGame(stats.most3Games[0])}
            >
              <div className="summary-label">Most 3s in a Game</div>
              <div className="summary-value">
                <span className="mono" style={{ color: 'var(--accent-gold)' }}>
                  {stats.max3pm}
                </span>
                <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink-secondary)' }}>
                  (Tie ×{stats.most3Games.length})
                </span>
              </div>
              <div className="summary-sub">
                {stats.most3Games.map((g) => `${g.opponent} (${g.gameDate.slice(0, 4)})`).join(' · ')}
              </div>
            </div>

            <div className="summary-cell" style={{ cursor: 'pointer' }} onClick={() => navigateTab('timing')}>
              <div className="summary-label">Median Time to 1st 3PT</div>
              <div className="summary-value">
                <span className="mono">{formatElapsed(stats.medianSec)}</span>
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-secondary)' }}>
                  (Mean {formatElapsed(stats.meanSec)})
                </span>
              </div>
              <div className="summary-sub">
                <span className="mono">{stats.firstFivePct.toFixed(1)}%</span> within 5 min ·{' '}
                <span className="mono">{stats.total3pm.toLocaleString()}</span> total 3PM (
                {(stats.career3pPct * 100).toFixed(1)}%)
              </div>
            </div>
          </section>
        )}

        {loading && !payload && (
          <div className="panel">
            <div className="panel-body" style={{ color: 'var(--ink-muted)' }}>
              Loading Oakland University 3-point archive...
            </div>
          </div>
        )}

        {payload && (
          <>
            {tab === 'games' && (
              <GameLogTable
                games={payload.games}
                seasons={payload.seasons}
                seasonFilter={seasonFilter}
                currentRoster={payload.currentRoster}
                historicalRecordBook={payload.historicalRecordBook}
                onSeasonFilterChange={setSeasonFilter}
                onSelectGame={(g) => {
                  setSelectedPlayer(null);
                  setSelectedGame(g);
                }}
                onSelectPlayer={(p) => {
                  setSelectedGame(null);
                  setSelectedPlayer(p);
                }}
              />
            )}

            {tab === 'timing' && (
              <TimingHistogramView
                games={payload.games}
                onSelectGame={(g) => {
                  setSelectedPlayer(null);
                  setSelectedGame(g);
                }}
                onSelectPlayer={(p) => {
                  setSelectedGame(null);
                  setSelectedPlayer(p);
                }}
              />
            )}

            {tab === 'analytics' && (
              <DeepAnalyticsView
                analytics={payload.deepAnalytics}
                games={payload.games}
                subView={route.analyticsSub}
                onSubViewChange={(analyticsSub) => navigateRoute({ tab: 'analytics', analyticsSub })}
                onSelectGame={(g) => {
                  setSelectedPlayer(null);
                  setSelectedGame(g);
                }}
                onSelectPlayer={(p) => {
                  setSelectedGame(null);
                  setSelectedPlayer(p);
                }}
              />
            )}

            {tab === 'streaks' && (
              <StreaksView
                games={payload.games}
                onSelectGame={(g) => {
                  setSelectedPlayer(null);
                  setSelectedGame(g);
                }}
                onSelectPlayer={(p) => {
                  setSelectedGame(null);
                  setSelectedPlayer(p);
                }}
              />
            )}

            {tab === 'ncaa' && (
              <NcaaStreaksView
                data={payload.ncaaStreaks}
                showBubble={route.ncaaSub === 'all'}
                onShowBubbleChange={(showAll) => navigateRoute({ tab: 'ncaa', ncaaSub: showAll ? 'all' : 'top10' })}
                onSelectOaklandLatest={() => {
                  if (!payload.streak) return;
                  const latest = payload.games.find(
                    (g) => g.gameDate === payload.streak!.asOfDate && g.gameId === payload.streak!.latestGameId,
                  );
                  if (latest) {
                    setSelectedPlayer(null);
                    setSelectedGame(latest);
                  }
                }}
              />
            )}

            {tab === 'players' && (
              <PlayersView
                games={payload.games}
                currentRoster={payload.currentRoster}
                deepAnalytics={payload.deepAnalytics}
                mode={route.playersSub}
                onModeChange={(playersSub) => navigateRoute({ tab: 'players', playersSub })}
                onSelectPlayer={(p) => {
                  setSelectedGame(null);
                  setSelectedPlayer(p);
                }}
                onSelectGame={(g) => {
                  setSelectedPlayer(null);
                  setSelectedGame(g);
                }}
              />
            )}

            {tab === 'seasons' && (
              <SeasonsView
                games={payload.games}
                teamSeasons={payload.teamSeasons}
                historicalRecordBook={payload.historicalRecordBook}
                onSelectSeason={handleJumpToSeason}
                onSelectGame={(g) => {
                  setSelectedPlayer(null);
                  setSelectedGame(g);
                }}
              />
            )}
          </>
        )}
      </main>

      <footer className="app-footer">
        <div className="app-footer-inner">
          <span>GrizzThree · Oakland University Men&apos;s Basketball 3-Point Analytics</span>
          <span>
            Source: goldengrizzlies.com official box scores &amp; play-by-play · Generated via{' '}
            <code className="mono">python main.py run</code>
          </span>
        </div>
      </footer>

      <GameDossierDrawer
        game={selectedGame}
        currentRoster={payload?.currentRoster}
        onClose={() => setSelectedGame(null)}
        onSelectPlayer={(p) => {
          setSelectedGame(null);
          setSelectedPlayer(p);
        }}
      />

      <PlayerDossierDrawer
        playerName={selectedPlayer}
        games={payload?.games ?? []}
        currentRoster={payload?.currentRoster}
        onClose={() => setSelectedPlayer(null)}
        onSelectGame={(g) => {
          setSelectedPlayer(null);
          setSelectedGame(g);
        }}
      />
    </div>
  );
}

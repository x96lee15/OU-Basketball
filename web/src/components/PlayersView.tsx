import { ArrowDown, ArrowUp, Flame, Search, UserCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  buildRosterLookup,
  canonicalPlayerKey,
  computePlayerSummaries,
  formatElapsed,
  formatRosterMeta,
} from '../analytics';
import type {
  Career3ptPlayer,
  CurrentRosterPayload,
  DeepAnalyticsPayload,
  GameRecord,
  PlayerSummary,
} from '../types';

type SortKey = 'first3Count' | 'player' | 'winPct' | 'avgElapsedSec' | 'fastestSec';
type CareerSortKey = 'threePm' | 'threePa' | 'pct3p' | 'games' | 'assistedPct' | 'clutch3pm' | 'games5Plus';
type PlayerTabMode = 'first3' | 'career' | 'explosions';

interface PlayersViewProps {
  games: GameRecord[];
  currentRoster?: CurrentRosterPayload;
  deepAnalytics?: DeepAnalyticsPayload;
  mode?: PlayerTabMode;
  onModeChange?: (mode: PlayerTabMode) => void;
  onSelectPlayer: (player: string) => void;
  onSelectGame?: (game: GameRecord) => void;
}

export function PlayersView({
  games,
  currentRoster,
  deepAnalytics,
  mode: controlledMode,
  onModeChange,
  onSelectPlayer,
  onSelectGame,
}: PlayersViewProps) {
  const players = useMemo(() => computePlayerSummaries(games), [games]);
  const rosterLookup = useMemo(() => buildRosterLookup(currentRoster), [currentRoster]);
  const rosterSeason = currentRoster?.season ?? '2026-27';

  const [internalMode, setInternalMode] = useState<PlayerTabMode>('first3');
  const mode = controlledMode ?? internalMode;
  const setMode = (m: PlayerTabMode) => {
    setInternalMode(m);
    onModeChange?.(m);
  };
  const [search, setSearch] = useState('');
  const [minCount, setMinCount] = useState(1);
  const [onlyCurrentRoster, setOnlyCurrentRoster] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('first3Count');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [careerSortKey, setCareerSortKey] = useState<CareerSortKey>('threePm');
  const [careerSortDir, setCareerSortDir] = useState<'asc' | 'desc'>('desc');
  const [careerMin3pm, setCareerMin3pm] = useState(10);

  const gameLookup = useMemo(() => {
    const map = new Map<string, GameRecord>();
    for (const g of games) {
      map.set(`${g.gameDate}:${g.gameId}`, g);
    }
    return map;
  }, [games]);

  const maxCount = players[0]?.first3Count || 1;
  const careerPlayers = deepAnalytics?.playerCareer3pt ?? [];
  const maxCareer3pm = careerPlayers[0]?.threePm || 1;
  const explosions = deepAnalytics?.topSingleGames ?? [];

  const currentWithFirst3Count = useMemo(
    () => players.filter((p) => rosterLookup.has(canonicalPlayerKey(p.player))).length,
    [players, rosterLookup],
  );

  const currentCareerCount = useMemo(
    () => careerPlayers.filter((p) => rosterLookup.has(canonicalPlayerKey(p.player))).length,
    [careerPlayers, rosterLookup],
  );

  const awaitingFirst3Roster = useMemo(() => {
    const seen = new Set(players.map((p) => canonicalPlayerKey(p.player)));
    const q = search.trim().toLowerCase();
    return (currentRoster?.players ?? []).filter((rp) => {
      if (seen.has(canonicalPlayerKey(rp.name))) return false;
      if (!q) return true;
      return (
        rp.name.toLowerCase().includes(q) ||
        (rp.position ?? '').toLowerCase().includes(q) ||
        (rp.jersey ?? '').includes(q)
      );
    });
  }, [currentRoster, players, search]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((p) => (p === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      const ascDefault = key === 'player' || key === 'avgElapsedSec' || key === 'fastestSec';
      setSortDir(ascDefault ? 'asc' : 'desc');
    }
  };

  const handleCareerSort = (key: CareerSortKey) => {
    if (careerSortKey === key) {
      setCareerSortDir((p) => (p === 'asc' ? 'desc' : 'asc'));
    } else {
      setCareerSortKey(key);
      setCareerSortDir('desc');
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = players.filter((p) => {
      if (onlyCurrentRoster && !rosterLookup.has(canonicalPlayerKey(p.player))) return false;
      if (!onlyCurrentRoster && p.first3Count < minCount) return false;
      if (!q) return true;
      const rp = rosterLookup.get(canonicalPlayerKey(p.player));
      return (
        p.player.toLowerCase().includes(q) ||
        p.seasons.some((s) => s.includes(q)) ||
        (rp ? formatRosterMeta(rp).toLowerCase().includes(q) : false)
      );
    });
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a: PlayerSummary, b: PlayerSummary) => {
      if (sortKey === 'player') return a.player.localeCompare(b.player) * dir;
      return ((a[sortKey] as number) - (b[sortKey] as number)) * dir;
    });
  }, [players, search, minCount, onlyCurrentRoster, rosterLookup, sortKey, sortDir]);

  const filteredCareer = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = careerPlayers.filter((p) => {
      if (onlyCurrentRoster && !rosterLookup.has(canonicalPlayerKey(p.player))) return false;
      if (!onlyCurrentRoster && p.threePm < careerMin3pm) return false;
      if (!q) return true;
      const rp = rosterLookup.get(canonicalPlayerKey(p.player));
      return (
        p.player.toLowerCase().includes(q) ||
        p.seasons.some((s) => s.includes(q)) ||
        (rp ? formatRosterMeta(rp).toLowerCase().includes(q) : false)
      );
    });
    const dir = careerSortDir === 'asc' ? 1 : -1;
    return [...list].sort((a: Career3ptPlayer, b: Career3ptPlayer) => {
      return ((a[careerSortKey] as number) - (b[careerSortKey] as number)) * dir || b.threePm - a.threePm;
    });
  }, [careerPlayers, search, onlyCurrentRoster, careerMin3pm, rosterLookup, careerSortKey, careerSortDir]);

  const filteredExplosions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return explosions.filter((e) => {
      if (onlyCurrentRoster && !rosterLookup.has(canonicalPlayerKey(e.player))) return false;
      if (!q) return true;
      return e.player.toLowerCase().includes(q) || e.opponent.toLowerCase().includes(q) || e.season.includes(q);
    });
  }, [explosions, search, onlyCurrentRoster, rosterLookup]);

  const renderSortHeader = (label: string, key: SortKey, isNum = true) => {
    const active = sortKey === key;
    return (
      <th className={`sortable ${isNum ? 'num' : ''} ${active ? 'sorted' : ''}`} onClick={() => handleSort(key)}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          {label}
          {active && (sortDir === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
        </span>
      </th>
    );
  };

  const renderCareerSortHeader = (label: string, key: CareerSortKey) => {
    const active = careerSortKey === key;
    return (
      <th className={`sortable num ${active ? 'sorted' : ''}`} onClick={() => handleCareerSort(key)}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          {label}
          {active && (careerSortDir === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
        </span>
      </th>
    );
  };

  return (
    <div className="panel-stack">
      <section className="panel" aria-label="Player 3-Point Leaderboards">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              {mode === 'first3'
                ? 'First 3-Pointer Player Leaderboard'
                : mode === 'career'
                ? 'Career 3-Point Shooting Leaders (2008–09 through 2026–27)'
                : 'Single-Game 3-Point Explosions (7+ Made 3s)'}
            </h2>
            <p className="panel-desc">
              {mode === 'first3'
                ? 'Players who drained Oakland’s first 3-pointer of a game'
                : mode === 'career'
                ? 'Total 3PM, 3PA, 3P%, assist rate, and clutch 3s parsed from play-by-play'
                : 'Top individual single-game 3-point performances in the archive (click any row for game log)'}
            </p>
          </div>
          {deepAnalytics && (
            <div className="segmented" role="tablist" aria-label="Player leaderboard mode">
              <button
                type="button"
                className={`segmented-btn ${mode === 'first3' ? 'active' : ''}`}
                onClick={() => setMode('first3')}
              >
                First 3-Pointers
              </button>
              <button
                type="button"
                className={`segmented-btn ${mode === 'career' ? 'active' : ''}`}
                onClick={() => setMode('career')}
              >
                Career 3PT Leaders
              </button>
              <button
                type="button"
                className={`segmented-btn ${mode === 'explosions' ? 'active' : ''}`}
                onClick={() => setMode('explosions')}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Flame size={12} /> 7+ 3PM Games
                </span>
              </button>
            </div>
          )}
        </div>

        <div className="toolbar">
          <div className="toolbar-group">
            <div className="search-wrap">
              <Search size={14} className="search-icon" />
              <input
                type="search"
                className="search-input"
                placeholder={mode === 'explosions' ? 'Filter player or opponent...' : 'Filter player or season...'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="filter-pills" role="group" aria-label="Player filters">
              <button
                type="button"
                className={`pill-btn ${onlyCurrentRoster ? 'active' : ''}`}
                onClick={() => setOnlyCurrentRoster((v) => !v)}
                style={
                  onlyCurrentRoster
                    ? { background: 'var(--accent-gold)', borderColor: 'var(--accent-gold)', color: '#ffffff' }
                    : undefined
                }
                title={`Filter to active ${rosterSeason} Oakland University roster players`}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <UserCheck size={12} /> Current {rosterSeason} Roster (
                  {mode === 'career' ? currentCareerCount : currentWithFirst3Count})
                </span>
              </button>

              {mode === 'first3' &&
                [1, 5, 10, 15].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`pill-btn ${!onlyCurrentRoster && minCount === n ? 'active' : ''}`}
                    onClick={() => {
                      setOnlyCurrentRoster(false);
                      setMinCount(n);
                    }}
                  >
                    {n === 1 ? 'All Players' : `${n}+ First 3s`}
                  </button>
                ))}

              {mode === 'career' &&
                [1, 10, 50, 100].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`pill-btn ${!onlyCurrentRoster && careerMin3pm === n ? 'active' : ''}`}
                    onClick={() => {
                      setOnlyCurrentRoster(false);
                      setCareerMin3pm(n);
                    }}
                  >
                    {n === 1 ? 'All Shooters' : `${n}+ 3PM`}
                  </button>
                ))}
            </div>
          </div>

          <span style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
            Showing{' '}
            <strong className="mono">
              {mode === 'first3'
                ? filtered.length
                : mode === 'career'
                ? filteredCareer.length
                : filteredExplosions.length}
            </strong>{' '}
            {mode === 'explosions' ? 'games' : 'players'}
          </span>
        </div>

        {mode === 'first3' && (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="num">#</th>
                  {renderSortHeader('Player', 'player', false)}
                  <th>Seasons</th>
                  {renderSortHeader('First 3s', 'first3Count')}
                  <th>Share</th>
                  {renderSortHeader('Team Record', 'winPct')}
                  {renderSortHeader('Avg Time', 'avgElapsedSec')}
                  {renderSortHeader('Fastest', 'fastestSec')}
                </tr>
              </thead>
              <tbody>
                {filtered.map((p, idx) => {
                  const rosterEntry = rosterLookup.get(canonicalPlayerKey(p.player));
                  const rosterMeta = rosterEntry ? formatRosterMeta(rosterEntry) : '';
                  return (
                    <tr
                      key={p.player}
                      className="clickable"
                      onClick={() => onSelectPlayer(p.player)}
                      style={rosterEntry ? { background: 'hsl(43 70% 97.5%)' } : undefined}
                    >
                      <td className="num mono" style={{ color: 'var(--ink-muted)' }}>
                        {idx + 1}
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 700 }}>{p.player}</span>
                          {rosterEntry && (
                            <span
                              className="badge gold"
                              title={`Active ${rosterSeason} OU Roster${rosterMeta ? ` (${rosterMeta})` : ''}`}
                            >
                              Current Roster{rosterMeta ? ` · ${rosterMeta}` : ''}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="mono" style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                        {p.seasons.length === 1
                          ? p.seasons[0]
                          : `${p.seasons[0]} – ${p.seasons[p.seasons.length - 1]}`}
                      </td>
                      <td className="num mono" style={{ fontWeight: 800, color: 'var(--accent-gold)' }}>
                        {p.first3Count}
                      </td>
                      <td>
                        <div className="bar-meter">
                          <div
                            className="bar-meter-fill"
                            style={{ width: `${Math.max(4, (p.first3Count / maxCount) * 100)}%` }}
                          />
                        </div>
                      </td>
                      <td className="num mono">
                        {p.wins}-{p.losses}{' '}
                        <span style={{ color: 'var(--ink-muted)', fontSize: 11.5 }}>({p.winPct.toFixed(0)}%)</span>
                      </td>
                      <td className="num mono">{formatElapsed(p.avgElapsedSec)}</td>
                      <td className="num mono">
                        <span className="badge neutral">{formatElapsed(p.fastestSec)}</span>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: 28, color: 'var(--ink-muted)' }}>
                      No players match your current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {mode === 'career' && (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="num">#</th>
                  <th>Player</th>
                  <th>Seasons</th>
                  {renderCareerSortHeader('3PM', 'threePm')}
                  {renderCareerSortHeader('3PA', 'threePa')}
                  {renderCareerSortHeader('3P%', 'pct3p')}
                  <th>Volume</th>
                  {renderCareerSortHeader('Ast%', 'assistedPct')}
                  {renderCareerSortHeader('Clutch 3s', 'clutch3pm')}
                  {renderCareerSortHeader('5+ 3PM', 'games5Plus')}
                  <th>Best Game</th>
                </tr>
              </thead>
              <tbody>
                {filteredCareer.map((p, idx) => {
                  const rosterEntry = rosterLookup.get(canonicalPlayerKey(p.player));
                  const rosterMeta = rosterEntry ? formatRosterMeta(rosterEntry) : '';
                  return (
                    <tr
                      key={p.player}
                      className="clickable"
                      onClick={() => onSelectPlayer(p.player)}
                      style={rosterEntry ? { background: 'hsl(43 70% 97.5%)' } : undefined}
                    >
                      <td className="num mono" style={{ color: 'var(--ink-muted)' }}>
                        {idx + 1}
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 700 }}>{p.player}</span>
                          {rosterEntry && (
                            <span className="badge gold">
                              Current{rosterMeta ? ` · ${rosterMeta}` : ''}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="mono" style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                        {p.seasons.length === 1
                          ? p.seasons[0]
                          : `${p.seasons[0]} – ${p.seasons[p.seasons.length - 1]}`}
                      </td>
                      <td className="num mono" style={{ fontWeight: 800, color: 'var(--accent-gold)' }}>
                        {p.threePm}
                      </td>
                      <td className="num mono" style={{ color: 'var(--ink-secondary)' }}>
                        {p.threePa}
                      </td>
                      <td className="num mono" style={{ fontWeight: 700 }}>
                        {p.pct3p.toFixed(1)}%
                      </td>
                      <td>
                        <div className="bar-meter" style={{ width: 84 }}>
                          <div
                            className="bar-meter-fill"
                            style={{ width: `${Math.max(4, (p.threePm / maxCareer3pm) * 100)}%` }}
                          />
                        </div>
                      </td>
                      <td className="num mono" style={{ color: 'var(--ink-secondary)' }}>
                        {p.assistedPct.toFixed(0)}%
                      </td>
                      <td className="num mono">{p.clutch3pm}</td>
                      <td className="num mono">{p.games5Plus}</td>
                      <td className="mono" style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                        <strong>{p.bestGame}</strong>{' '}
                        {p.bestGameOpponent ? `vs ${p.bestGameOpponent}` : ''}
                      </td>
                    </tr>
                  );
                })}
                {filteredCareer.length === 0 && (
                  <tr>
                    <td colSpan={11} style={{ textAlign: 'center', padding: 28, color: 'var(--ink-muted)' }}>
                      No shooters match your current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {mode === 'explosions' && (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="num">#</th>
                  <th>Player</th>
                  <th className="num">3PT</th>
                  <th className="num">3P%</th>
                  <th>Date</th>
                  <th>Season</th>
                  <th>Opponent</th>
                  <th>Result</th>
                </tr>
              </thead>
              <tbody>
                {filteredExplosions.map((e, idx) => {
                  const g = gameLookup.get(`${e.gameDate}:${e.gameId}`);
                  return (
                    <tr
                      key={`${e.player}-${e.gameDate}-${idx}`}
                      className={g && onSelectGame ? 'clickable' : undefined}
                      onClick={() => g && onSelectGame?.(g)}
                    >
                      <td className="num mono" style={{ color: 'var(--ink-muted)' }}>
                        {idx + 1}
                      </td>
                      <td style={{ fontWeight: 700, color: 'var(--accent-gold)' }}>{e.player}</td>
                      <td className="num mono" style={{ fontWeight: 800 }}>
                        {e.made}–{e.attempts}
                      </td>
                      <td className="num mono">
                        <span className={`badge ${e.pct3p >= 65 ? 'win' : 'gold'}`}>{e.pct3p.toFixed(1)}%</span>
                      </td>
                      <td className="mono">{e.gameDate}</td>
                      <td className="mono" style={{ color: 'var(--ink-secondary)' }}>
                        {e.season}
                      </td>
                      <td style={{ fontWeight: 700 }}>{e.opponent}</td>
                      <td>
                        {e.result && (
                          <span className={`badge ${e.result === 'W' ? 'win' : 'loss'}`} style={{ marginRight: 6 }}>
                            {e.result}
                          </span>
                        )}
                        <span className="mono">{e.score}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="table-footer">
          <span>
            Click any player row to inspect their archive dossier. Gold badges mark active{' '}
            <strong>{rosterSeason}</strong> OU roster players.
          </span>
          <span>Normalized aliases: Kahlil Felder → Kay Felder · Tray Maddox → Tray Maddox Jr.</span>
        </div>
      </section>

      {mode === 'first3' && onlyCurrentRoster && awaitingFirst3Roster.length > 0 && (
        <section className="panel" aria-label="Current roster players awaiting first game-opening 3-pointer">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">
                Other Active {rosterSeason} OU Roster Players ({awaitingFirst3Roster.length})
              </h2>
              <p className="panel-desc">
                On the current Oakland roster ({currentRoster?.players.length ?? 0} total) — have not yet hit Oakland&apos;s
                first 3-pointer of a game
              </p>
            </div>
          </div>
          <div className="panel-body">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {awaitingFirst3Roster.map((rp) => {
                const meta = formatRosterMeta(rp);
                return (
                  <span key={rp.name} className="meta-chip" style={{ padding: '6px 12px', fontSize: 12.5, gap: 7 }}>
                    <strong style={{ color: 'var(--ink-primary)' }}>{rp.name}</strong>
                    {meta && (
                      <span className="mono" style={{ color: 'var(--ink-muted)', fontSize: 11.5 }}>
                        {meta}
                      </span>
                    )}
                  </span>
                );
              })}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

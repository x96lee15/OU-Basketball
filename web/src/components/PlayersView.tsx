import { ArrowDown, ArrowUp, Search, UserCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  buildRosterLookup,
  canonicalPlayerKey,
  computePlayerSummaries,
  formatElapsed,
  formatRosterMeta,
} from '../analytics';
import type { CurrentRosterPayload, GameRecord, PlayerSummary } from '../types';

type SortKey = 'first3Count' | 'player' | 'winPct' | 'avgElapsedSec' | 'fastestSec';

interface PlayersViewProps {
  games: GameRecord[];
  currentRoster?: CurrentRosterPayload;
  onSelectPlayer: (player: string) => void;
}

export function PlayersView({ games, currentRoster, onSelectPlayer }: PlayersViewProps) {
  const players = useMemo(() => computePlayerSummaries(games), [games]);
  const rosterLookup = useMemo(() => buildRosterLookup(currentRoster), [currentRoster]);
  const rosterSeason = currentRoster?.season ?? '2026-27';

  const [search, setSearch] = useState('');
  const [minCount, setMinCount] = useState(1);
  const [onlyCurrentRoster, setOnlyCurrentRoster] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('first3Count');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const maxCount = players[0]?.first3Count || 1;

  const currentWithFirst3Count = useMemo(
    () => players.filter((p) => rosterLookup.has(canonicalPlayerKey(p.player))).length,
    [players, rosterLookup],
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

  return (
    <div className="panel-stack">
      <section className="panel" aria-label="First 3-Pointer Player Leaderboard">
        <div className="toolbar">
          <div className="toolbar-group">
            <div className="search-wrap">
              <Search size={14} className="search-icon" />
              <input
                type="search"
                className="search-input"
                placeholder="Filter player or season..."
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
                  <UserCheck size={12} /> Current {rosterSeason} Roster ({currentWithFirst3Count})
                </span>
              </button>

              {[1, 5, 10, 15].map((n) => (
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
            </div>
          </div>

          <span style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
            Showing <strong className="mono">{filtered.length}</strong> of{' '}
            <strong className="mono">{players.length}</strong> players
          </span>
        </div>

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
                    style={
                      rosterEntry
                        ? {
                            background: 'hsl(43 70% 97.5%)',
                          }
                        : undefined
                    }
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

        <div className="table-footer">
          <span>
            Click any player row to inspect every game where they hit Oakland&apos;s first 3-pointer. Gold badges mark
            active <strong>{rosterSeason}</strong> OU roster players.
          </span>
          <span>Normalized aliases: Kahlil Felder → Kay Felder · Tray Maddox → Tray Maddox Jr.</span>
        </div>
      </section>

      {onlyCurrentRoster && awaitingFirst3Roster.length > 0 && (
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
                  <span
                    key={rp.name}
                    className="meta-chip"
                    style={{ padding: '6px 12px', fontSize: 12.5, gap: 7 }}
                  >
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

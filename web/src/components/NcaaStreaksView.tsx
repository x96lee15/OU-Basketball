import { AlertTriangle, Calendar, CheckCircle2, Flame, ShieldAlert, Trophy } from 'lucide-react';
import { useState } from 'react';
import type { NcaaStreaksPayload, NcaaTrackedTeam } from '../types';

interface NcaaStreaksViewProps {
  data: NcaaStreaksPayload | undefined;
  showBubble?: boolean;
  onShowBubbleChange?: (show: boolean) => void;
  onSelectOaklandLatest?: () => void;
}

function formatLocationPrefix(location: string): string {
  if (location === 'Away') return '@';
  if (location === 'Neutral') return 'vs.';
  return 'vs.';
}

export function NcaaStreaksView({
  data,
  showBubble: controlledShowBubble,
  onShowBubbleChange,
  onSelectOaklandLatest,
}: NcaaStreaksViewProps) {
  const [internalShowBubble, setInternalShowBubble] = useState(false);
  const showBubble = controlledShowBubble ?? internalShowBubble;
  const setShowBubble = (v: boolean) => {
    setInternalShowBubble(v);
    onShowBubbleChange?.(v);
  };

  if (!data || data.top10.length === 0) {
    return (
      <section className="panel">
        <div className="panel-body" style={{ textAlign: 'center', padding: 48, color: 'var(--ink-secondary)' }}>
          NCAA active 3-point streak data has not been synced yet. Run{' '}
          <code className="mono">python main.py streaks</code> to populate the live leaderboard.
        </div>
      </section>
    );
  }

  const leader = data.top10[0];
  const oakland = data.activeTeams.find((t) => t.isOakland) ?? data.snappedTeams.find((t) => t.isOakland);
  const aheadOfOakland =
    oakland && oakland.rank && oakland.rank > 1 ? data.activeTeams[oakland.rank - 2] : null;
  const behindOakland =
    oakland && oakland.rank && oakland.rank < data.activeTeams.length ? data.activeTeams[oakland.rank] : null;

  const displayedTeams: NcaaTrackedTeam[] = showBubble ? data.activeTeams : data.top10;
  const bubbleCount = Math.max(0, data.activeTeams.length - data.top10.length);

  const allCloseCalls = data.recentGames.filter((g) => g.closeCall);
  const maxStreak = leader?.count || 1;
  const minDisplayed = displayedTeams[displayedTeams.length - 1]?.count ?? 0;

  return (
    <div className="panel-stack">
      {data.snappedTeams.length > 0 && (
        <div
          className="notice-banner"
          style={{
            background: 'var(--accent-red-soft)',
            borderColor: 'hsl(354 64% 78%)',
            color: 'var(--accent-red)',
            marginBottom: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <ShieldAlert size={16} />
            <strong>Streak Snapped Alert:</strong>
            {data.snappedTeams.map((st) => (
              <span key={st.school}>
                <strong>{st.school}</strong> ended at{' '}
                <span className="mono">{st.snappedAt?.toLocaleString() ?? '—'}</span> games on{' '}
                <span className="mono">{st.snappedDate}</span> vs. {st.snappedOpponent} ({st.snappedLine})
              </span>
            ))}
          </div>
        </div>
      )}

      <section className="summary-strip" style={{ marginBottom: 0 }} aria-label="NCAA active streak highlights">
        <div className="summary-cell">
          <div className="summary-label">#1 National Leader</div>
          <div className="summary-value">
            <span>{leader.school}</span>
            <span className="mono" style={{ color: 'var(--accent-gold)' }}>
              {leader.count.toLocaleString()}
            </span>
          </div>
          <div className="summary-sub">
            {leader.conference} · As of <span className="mono">{leader.asOfDate}</span>
          </div>
        </div>

        <div
          className="summary-cell"
          style={onSelectOaklandLatest ? { cursor: 'pointer' } : undefined}
          onClick={onSelectOaklandLatest}
        >
          <div className="summary-label">Oakland National Rank</div>
          <div className="summary-value">
            <span className="mono" style={{ color: 'var(--accent-gold)' }}>
              {data.oaklandRank ? `#${data.oaklandRank}` : '—'}
            </span>
            <span className="mono">{oakland ? oakland.count.toLocaleString() : '—'}</span>
          </div>
          <div className="summary-sub">
            {aheadOfOakland && oakland
              ? `${aheadOfOakland.count - oakland.count} behind ${aheadOfOakland.school}`
              : 'Leading NCAA Division I'}
            {behindOakland && oakland ? ` · +${oakland.count - behindOakland.count} ahead of ${behindOakland.school}` : ''}
          </div>
        </div>

        <div className="summary-cell">
          <div className="summary-label">Recent Close Calls (1–2 3PM)</div>
          <div className="summary-value">
            <span className="mono" style={{ color: allCloseCalls.length > 0 ? 'var(--accent-amber)' : 'var(--accent-green)' }}>
              {allCloseCalls.length}
            </span>
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-secondary)' }}>
              {allCloseCalls.length === 1 ? 'scare' : 'scares'}
            </span>
          </div>
          <div className="summary-sub">
            {allCloseCalls.length > 0
              ? allCloseCalls
                  .slice(0, 2)
                  .map((c) => `${c.school} (${c.threePm}–${c.threePa ?? '?'})`)
                  .join(' · ')
              : 'No recent 1–2 3PM scares'}
          </div>
        </div>

        <div className="summary-cell">
          <div className="summary-label">Tracked Status</div>
          <div className="summary-value">
            <span className="mono" style={{ color: data.snappedTeams.length > 0 ? 'var(--accent-red)' : 'var(--accent-green)' }}>
              {data.activeTeams.length}/{data.trackedCount}
            </span>
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-secondary)' }}>intact</span>
          </div>
          <div className="summary-sub">
            {data.syncedAt ? `Synced ${data.syncedAt.slice(0, 10)} via ESPN` : 'Baseline SID snapshot'}
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Trophy size={16} style={{ color: 'var(--accent-gold)' }} />
              NCAA Division I Longest Active 3-Point Streaks (Top 10)
            </h2>
            <p className="panel-desc">
              Live-checked against ESPN box scores after each game. Any program that goes 0-for-X drops off automatically.
            </p>
          </div>
          {bubbleCount > 0 && (
            <div className="segmented">
              <button
                type="button"
                className={`segmented-btn ${!showBubble ? 'active' : ''}`}
                onClick={() => setShowBubble(false)}
              >
                Top 10
              </button>
              <button
                type="button"
                className={`segmented-btn ${showBubble ? 'active' : ''}`}
                onClick={() => setShowBubble(true)}
              >
                All Tracked ({data.activeTeams.length})
              </button>
            </div>
          )}
        </div>

        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th className="num">Rk</th>
                <th>School</th>
                <th>Conference</th>
                <th className="num">Active Streak</th>
                <th className="num">vs. OU</th>
                <th>Latest Game</th>
                <th>Next Game</th>
                <th>Streak Origin</th>
              </tr>
            </thead>
            <tbody>
              {displayedTeams.map((t) => {
                const pctBar =
                  maxStreak > minDisplayed
                    ? 24 + ((t.count - minDisplayed) / (maxStreak - minDisplayed)) * 76
                    : 100;
                const lg = t.latestGame;
                const isClose = lg?.threePm !== null && lg?.threePm !== undefined && lg.threePm <= 2 && lg.threePm >= 1;
                const delta = t.deltaVsOakland ?? 0;

                return (
                  <tr
                    key={t.school}
                    className={t.isOakland && onSelectOaklandLatest ? 'clickable' : undefined}
                    onClick={t.isOakland ? onSelectOaklandLatest : undefined}
                    style={
                      t.isOakland
                        ? {
                            background: 'var(--accent-gold-soft)',
                            boxShadow: 'inset 4px 0 0 var(--accent-gold)',
                          }
                        : undefined
                    }
                  >
                    <td className="num mono" style={{ fontWeight: 800 }}>
                      {t.rank}
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontWeight: t.isOakland ? 800 : 700 }}>{t.school}</span>
                        {t.isOakland && <span className="badge gold">OU</span>}
                        {t.rank && t.rank > 10 && <span className="badge neutral">Bubble</span>}
                      </div>
                    </td>
                    <td style={{ color: 'var(--ink-secondary)', fontSize: 12.5 }}>{t.conference}</td>
                    <td className="num">
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                        <div className="bar-meter" style={{ width: 92 }}>
                          <div
                            className="bar-meter-fill"
                            style={{
                              width: `${pctBar.toFixed(1)}%`,
                              background: t.isOakland
                                ? 'linear-gradient(90deg, #8c6d1f, #d8b75c)'
                                : t.rank === 1
                                ? 'linear-gradient(90deg, #1d4ed8, #3b82f6)'
                                : undefined,
                            }}
                          />
                        </div>
                        <strong className="mono" style={{ fontSize: 14, minWidth: 48, textAlign: 'right' }}>
                          {t.count.toLocaleString()}
                        </strong>
                      </div>
                    </td>
                    <td className="num mono" style={{ fontSize: 12.5 }}>
                      {t.isOakland ? (
                        <span style={{ color: 'var(--accent-gold)', fontWeight: 700 }}>—</span>
                      ) : delta > 0 ? (
                        <span style={{ color: 'var(--ink-secondary)' }}>+{delta}</span>
                      ) : (
                        <span style={{ color: 'var(--accent-green)', fontWeight: 600 }}>{delta}</span>
                      )}
                    </td>
                    <td style={{ fontSize: 12.5 }}>
                      {lg && lg.threePm !== null ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span className="mono" style={{ color: 'var(--ink-muted)' }}>
                            {lg.date.slice(5)}
                          </span>
                          <span>
                            {formatLocationPrefix(lg.location)} {lg.opponent}
                          </span>
                          <span className={`badge ${isClose ? 'warn' : 'win'}`}>
                            {lg.threePm}–{lg.threePa ?? '?'}
                          </span>
                          {isClose && (
                            <span
                              title="Close call: made only 1 or 2 three-pointers"
                              style={{ color: 'var(--accent-amber)', display: 'inline-flex' }}
                            >
                              <AlertTriangle size={13} />
                            </span>
                          )}
                        </div>
                      ) : (
                        <span style={{ color: 'var(--ink-muted)' }}>
                          Through <span className="mono">{t.asOfDate}</span>
                        </span>
                      )}
                    </td>
                    <td style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                      {t.nextGame ? (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <Calendar size={12} style={{ color: 'var(--ink-muted)' }} />
                          <span className="mono">{t.nextGame.date.slice(5)}</span>{' '}
                          {formatLocationPrefix(t.nextGame.location)} {t.nextGame.opponent}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                      {t.lastZeroDate ? (
                        <>
                          Last 0-for: <span className="mono">{t.lastZeroDate}</span> {t.lastZeroNote}
                        </>
                      ) : (
                        t.lastZeroNote
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="table-footer">
          <span>{data.sourceNote}</span>
          <span className="mono">
            Updated {data.syncedAt ? data.syncedAt.replace('T', ' ').replace('+00:00', ' UTC') : 'offline'}
          </span>
        </div>
      </section>

      {data.recentGames.length > 0 && (
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <Flame size={15} style={{ color: 'var(--accent-gold)' }} />
                Recent Streak Watch Log ({data.recentGames.length} games verified)
              </h2>
              <p className="panel-desc">
                Every completed game across the tracked NCAA Top 12 since the baseline anchor — highlighting close calls and extensions
              </p>
            </div>
          </div>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Program</th>
                  <th>Opponent</th>
                  <th>Result</th>
                  <th className="num">3PT Made–Att</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.recentGames.map((item, idx) => (
                  <tr
                    key={`${item.school}-${item.date}-${idx}`}
                    style={item.isOakland ? { background: 'var(--accent-gold-soft)' } : undefined}
                  >
                    <td className="mono">{item.date}</td>
                    <td style={{ fontWeight: 700 }}>
                      {item.school}
                      {item.isOakland && (
                        <span className="badge gold" style={{ marginLeft: 6 }}>
                          OU
                        </span>
                      )}
                    </td>
                    <td>
                      <span className="loc-tag" style={{ marginRight: 6 }}>
                        {item.location}
                      </span>
                      {item.opponent}
                    </td>
                    <td>
                      {item.result && (
                        <span className={`badge ${item.result === 'W' ? 'win' : 'loss'}`} style={{ marginRight: 6 }}>
                          {item.result}
                        </span>
                      )}
                      <span className="mono">{item.score ?? '—'}</span>
                    </td>
                    <td className="num mono" style={{ fontWeight: 700 }}>
                      {item.threePm ?? '—'}–{item.threePa ?? '—'}
                    </td>
                    <td>
                      {item.snapped ? (
                        <span className="badge loss">SNAPPED</span>
                      ) : item.closeCall ? (
                        <span className="badge warn">Close Call</span>
                      ) : (
                        <span className="badge win" style={{ gap: 4 }}>
                          <CheckCircle2 size={11} /> Extended
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

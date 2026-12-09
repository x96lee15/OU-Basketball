import { Activity, ArrowDown, ArrowUp, Clock, Flame, Search, Shield, Sparkles, Target } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { DeepAnalyticsPayload, GameRecord, OpponentSplit, WinRateBucket } from '../types';

interface DeepAnalyticsViewProps {
  analytics: DeepAnalyticsPayload | undefined;
  games: GameRecord[];
  subView?: SubView;
  onSubViewChange?: (view: SubView) => void;
  onSelectGame: (game: GameRecord) => void;
  onSelectPlayer: (player: string) => void;
}

type SubView = 'formula' | 'clutch' | 'opponents';
type OppSortKey = 'games' | 'winPct' | 'oak3pmPerGame' | 'oak3pPct' | 'opp3pPct' | 'marginPerGame';

function WinRateTable({
  title,
  desc,
  buckets,
}: {
  title: string;
  desc: string;
  buckets: WinRateBucket[];
}) {
  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <h3 className="panel-title">{title}</h3>
          <p className="panel-desc">{desc}</p>
        </div>
      </div>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Bucket</th>
              <th className="num">Games</th>
              <th className="num">W–L</th>
              <th className="num">Win %</th>
              <th>Trend</th>
            </tr>
          </thead>
          <tbody>
            {buckets.map((b) => (
              <tr key={b.label}>
                <td style={{ fontWeight: 700 }}>{b.label}</td>
                <td className="num mono">{b.games}</td>
                <td className="num mono">
                  {b.wins}–{b.losses}
                </td>
                <td
                  className="num mono"
                  style={{
                    fontWeight: 700,
                    color: b.winPct >= 60 ? 'var(--accent-green)' : b.winPct < 45 ? 'var(--accent-red)' : 'var(--ink-primary)',
                  }}
                >
                  {b.winPct.toFixed(1)}%
                </td>
                <td>
                  <div className="bar-meter" style={{ width: 110 }}>
                    <div
                      className="bar-meter-fill"
                      style={{
                        width: `${Math.max(3, b.winPct)}%`,
                        background:
                          b.winPct >= 60
                            ? 'var(--accent-green)'
                            : b.winPct < 45
                            ? 'var(--accent-red)'
                            : 'linear-gradient(90deg, var(--accent-gold), var(--accent-gold-bright))',
                      }}
                    />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function DeepAnalyticsView({
  analytics,
  games,
  subView: controlledSubView,
  onSubViewChange,
  onSelectGame,
  onSelectPlayer,
}: DeepAnalyticsViewProps) {
  const [internalSubView, setInternalSubView] = useState<SubView>('clutch');
  const subView = controlledSubView ?? internalSubView;
  const setSubView = (v: SubView) => {
    setInternalSubView(v);
    onSubViewChange?.(v);
  };
  const [oppSearch, setOppSearch] = useState('');
  const [oppSort, setOppSort] = useState<OppSortKey>('games');
  const [oppDir, setOppDir] = useState<'asc' | 'desc'>('desc');

  const gameLookup = useMemo(() => {
    const map = new Map<string, GameRecord>();
    for (const g of games) {
      map.set(`${g.gameDate}:${g.gameId}`, g);
    }
    return map;
  }, [games]);

  const openGameByKey = (gameDate: string, gameId: string) => {
    const g = gameLookup.get(`${gameDate}:${gameId}`);
    if (g) onSelectGame(g);
  };

  const filteredOpponents = useMemo(() => {
    const list = analytics?.opponentBreakdown.opponents ?? [];
    const q = oppSearch.trim().toLowerCase();
    const matched = q ? list.filter((o) => o.opponent.toLowerCase().includes(q)) : list;
    const dir = oppDir === 'asc' ? 1 : -1;
    return [...matched].sort((a: OpponentSplit, b: OpponentSplit) => {
      const av = (a[oppSort] as number | null) ?? -999;
      const bv = (b[oppSort] as number | null) ?? -999;
      return (av - bv) * dir || a.opponent.localeCompare(b.opponent);
    });
  }, [analytics, oppSearch, oppSort, oppDir]);

  if (!analytics) {
    return (
      <section className="panel">
        <div className="panel-body" style={{ textAlign: 'center', padding: 48, color: 'var(--ink-secondary)' }}>
          Deep play-by-play analytics have not been generated yet. Run <code className="mono">python main.py report</code>.
        </div>
      </section>
    );
  }

  const { winningFormula, shotContext, clutch, droughts, passerCombos, opponentBreakdown } = analytics;
  const homeSplit = winningFormula.byLocation.find((l) => l.location.startsWith('Home'));
  const secondChanceDelta = (shotContext.secondChancePct - shotContext.regularPct).toFixed(1);

  const handleOppSort = (k: OppSortKey) => {
    if (oppSort === k) {
      setOppDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setOppSort(k);
      setOppDir('desc');
    }
  };

  const renderOppHeader = (label: string, key: OppSortKey) => {
    const active = oppSort === key;
    return (
      <th className={`sortable num ${active ? 'sorted' : ''}`} onClick={() => handleOppSort(key)}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          {label}
          {active && (oppDir === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
        </span>
      </th>
    );
  };

  // Segment chart scaling
  const segs = shotContext.segmentSplits;
  const maxSegPct = Math.max(...segs.map((s) => s.pct3p), 45);

  return (
    <div className="panel-stack">
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Activity size={16} style={{ color: 'var(--accent-gold)' }} />
              Deep Play-by-Play 3-Point Analytics (2008–09 through 2026–27)
            </h2>
            <p className="panel-desc">
              Derived from <span className="mono">{shotContext.total3pa.toLocaleString()}</span> Oakland 3-point attempts across all play-by-play games
            </p>
          </div>
          <div className="segmented" role="tablist" aria-label="Deep analytics sections">
            <button
              type="button"
              className={`segmented-btn ${subView === 'clutch' ? 'active' : ''}`}
              onClick={() => setSubView('clutch')}
            >
              Clutch, Duos &amp; Droughts
            </button>
            <button
              type="button"
              className={`segmented-btn ${subView === 'formula' ? 'active' : ''}`}
              onClick={() => setSubView('formula')}
            >
              Winning Formula &amp; Splits
            </button>
            <button
              type="button"
              className={`segmented-btn ${subView === 'opponents' ? 'active' : ''}`}
              onClick={() => setSubView('opponents')}
            >
              Opponents &amp; Rivals
            </button>
          </div>
        </div>
      </section>

      {subView === 'formula' && (
        <>
          <section className="summary-strip" style={{ marginBottom: 0 }}>
            <div className="summary-cell">
              <div className="summary-label">Assisted 3-Pointers</div>
              <div className="summary-value">
                <span className="mono" style={{ color: 'var(--accent-gold)' }}>
                  {shotContext.assistedPct.toFixed(1)}%
                </span>
              </div>
              <div className="summary-sub">
                <span className="mono">{shotContext.assisted3pm.toLocaleString()}</span> assisted ·{' '}
                <span className="mono">{shotContext.unassisted3pm.toLocaleString()}</span> self-created
              </div>
            </div>

            <div className="summary-cell">
              <div className="summary-label">2nd-Chance Kick-Out 3s</div>
              <div className="summary-value">
                <span className="mono" style={{ color: 'var(--accent-green)' }}>
                  {shotContext.secondChancePct.toFixed(1)}%
                </span>
                <span className="badge win">+{secondChanceDelta}%</span>
              </div>
              <div className="summary-sub">
                <span className="mono">
                  {shotContext.secondChance3pm}–{shotContext.secondChance3pa}
                </span>{' '}
                off OREB vs. <span className="mono">{shotContext.regularPct.toFixed(1)}%</span> regular
              </div>
            </div>

            <div className="summary-cell">
              <div className="summary-label">O&apos;rena Home Shooting</div>
              <div className="summary-value">
                <span className="mono" style={{ color: 'var(--accent-gold)' }}>
                  {homeSplit ? `${homeSplit.oak3pPct.toFixed(1)}%` : '—'}
                </span>
                {homeSplit && (
                  <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-secondary)' }}>
                    ({homeSplit.winPct.toFixed(1)}% W)
                  </span>
                )}
              </div>
              <div className="summary-sub">
                {homeSplit ? `${homeSplit.oak3pmPerGame} 3PM/g across ${homeSplit.games} home games` : '—'}
              </div>
            </div>

            <div className="summary-cell">
              <div className="summary-label">Clutch 3PT (5m ±5 pts)</div>
              <div className="summary-value">
                <span className="mono">{clutch.clutch3pPct.toFixed(1)}%</span>
              </div>
              <div className="summary-sub">
                <span className="mono">
                  {clutch.clutch3pm}–{clutch.clutch3pa}
                </span>{' '}
                · <span className="mono">{clutch.goAhead3pm}</span> go-ahead ·{' '}
                <span className="mono">{clutch.gameTying3pm}</span> game-tying
              </div>
            </div>
          </section>

          <div className="two-col">
            <WinRateTable
              title="Live by the Three: Win Rate by 3PM"
              desc="Oakland's W–L record grouped by total 3-pointers made in a game"
              buckets={winningFormula.by3pmTier}
            />
            <WinRateTable
              title="Win Rate by 3-Point Percentage"
              desc="How shooting efficiency from beyond the arc translates to victories"
              buckets={winningFormula.by3pPctTier}
            />
          </div>

          <div className="two-col">
            <WinRateTable
              title="Win Rate by 3PM Margin vs. Opponent"
              desc="Oakland's record when outshooting (or being outshot by) opponents from 3"
              buckets={winningFormula.by3pmDiff}
            />

            <section className="panel">
              <div className="panel-header">
                <div>
                  <h3 className="panel-title">Home vs. Away vs. Neutral Splits</h3>
                  <p className="panel-desc">Volume, efficiency, and opponent 3P% by venue</p>
                </div>
              </div>
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Venue</th>
                      <th className="num">W–L (Win%)</th>
                      <th className="num">OU 3PM/g</th>
                      <th className="num">OU 3P%</th>
                      <th className="num">Opp 3P%</th>
                    </tr>
                  </thead>
                  <tbody>
                    {winningFormula.byLocation.map((loc) => (
                      <tr key={loc.location}>
                        <td style={{ fontWeight: 700 }}>{loc.location}</td>
                        <td className="num mono">
                          {loc.wins}–{loc.losses}{' '}
                          <span style={{ color: 'var(--ink-muted)', fontSize: 11.5 }}>({loc.winPct.toFixed(1)}%)</span>
                        </td>
                        <td className="num mono" style={{ fontWeight: 700, color: 'var(--accent-gold)' }}>
                          {loc.oak3pmPerGame.toFixed(2)}
                        </td>
                        <td className="num mono">{loc.oak3pPct.toFixed(1)}%</td>
                        <td className="num mono" style={{ color: 'var(--ink-secondary)' }}>
                          {loc.opp3pPct !== null ? `${loc.opp3pPct.toFixed(1)}%` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="panel-header" style={{ borderTop: '1px solid var(--border-hairline)' }}>
                <h3 className="panel-title">Half-by-Half Shooting Splits</h3>
              </div>
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Period</th>
                      <th className="num">3PM–3PA</th>
                      <th className="num">3P%</th>
                      <th className="num">Attempt Share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shotContext.halfSplits.map((h) => (
                      <tr key={h.label}>
                        <td style={{ fontWeight: 700 }}>{h.label}</td>
                        <td className="num mono">
                          {h.threePm.toLocaleString()}–{h.threePa.toLocaleString()}
                        </td>
                        <td className="num mono" style={{ fontWeight: 700 }}>
                          {h.pct3p.toFixed(1)}%
                        </td>
                        <td className="num mono" style={{ color: 'var(--ink-secondary)' }}>
                          {h.sharePct.toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          <section className="panel">
            <div className="panel-header">
              <div>
                <h3 className="panel-title">4-Minute Media Timeout Segment Shooting</h3>
                <p className="panel-desc">
                  Oakland 3P% across each 4-minute game window (1st Half, 2nd Half, and Overtime)
                </p>
              </div>
            </div>
            <div className="panel-body">
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(92px, 1fr))',
                  gap: 10,
                }}
              >
                {segs.map((s) => {
                  const hPct = Math.max(12, (s.pct3p / maxSegPct) * 100);
                  const isHot = s.pct3p >= 36.5;
                  const isCold = s.pct3p < 32.5;
                  return (
                    <div
                      key={s.label}
                      style={{
                        border: '1px solid var(--border-hairline)',
                        borderRadius: 'var(--radius-sm)',
                        padding: '10px 8px',
                        background: 'hsl(42 22% 98.5%)',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-secondary)' }}>{s.label}</div>
                      <div
                        style={{
                          height: 76,
                          width: 28,
                          background: 'var(--bg-subtle)',
                          borderRadius: 5,
                          display: 'flex',
                          alignItems: 'flex-end',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            width: '100%',
                            height: `${hPct}%`,
                            background: isHot
                              ? 'var(--accent-green)'
                              : isCold
                              ? 'var(--accent-red)'
                              : 'var(--accent-gold-bright)',
                            borderRadius: 4,
                          }}
                        />
                      </div>
                      <div className="mono" style={{ fontWeight: 800, fontSize: 13 }}>
                        {s.pct3p.toFixed(1)}%
                      </div>
                      <div className="mono" style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>
                        {s.threePm}–{s.threePa}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </>
      )}

      {subView === 'clutch' && (
        <>
          <section className="summary-strip" style={{ marginBottom: 0 }}>
            <div className="summary-cell">
              <div className="summary-label">Clutch 3s (Final 5:00 ±5)</div>
              <div className="summary-value">
                <span className="mono" style={{ color: 'var(--accent-gold)' }}>
                  {clutch.clutch3pm}–{clutch.clutch3pa}
                </span>
                <span className="badge gold">{clutch.clutch3pPct.toFixed(1)}%</span>
              </div>
              <div className="summary-sub">2nd Half &amp; OT within 5 points</div>
            </div>

            <div className="summary-cell">
              <div className="summary-label">Final 2:00 (±5 pts)</div>
              <div className="summary-value">
                <span className="mono">
                  {clutch.final2Min3pm}–{clutch.final2Min3pa}
                </span>
                <span className="badge neutral">{clutch.final2Min3pPct.toFixed(1)}%</span>
              </div>
              <div className="summary-sub">Crunch-time 3-point shooting</div>
            </div>

            <div className="summary-cell">
              <div className="summary-label">Go-Ahead &amp; Game-Tying</div>
              <div className="summary-value">
                <span className="mono" style={{ color: 'var(--accent-green)' }}>
                  {clutch.goAhead3pm}
                </span>
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-secondary)' }}>go-ahead</span>
              </div>
              <div className="summary-sub">
                Plus <strong className="mono">{clutch.gameTying3pm}</strong> game-tying 2H/OT 3-pointers
              </div>
            </div>

            <div className="summary-cell">
              <div className="summary-label">Final 10-Second 3s</div>
              <div className="summary-value">
                <span className="mono" style={{ color: 'var(--accent-amber)' }}>
                  {clutch.final10Sec3pm}
                </span>
              </div>
              <div className="summary-sub">Made with ≤ 0:10 left in 1H, 2H, or OT</div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <div>
                <h3 className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  <Flame size={15} style={{ color: 'var(--accent-gold)' }} />
                  Most Dramatic Late-Game 3-Pointers
                </h3>
                <p className="panel-desc">
                  Go-ahead, game-tying, and final-10-second 3s in the closing 90 seconds of 2nd Half / OT (click any row for game shot log)
                </p>
              </div>
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Opponent</th>
                    <th>Shooter</th>
                    <th>Time</th>
                    <th>Score Swing</th>
                    <th>Type</th>
                    <th>Final</th>
                  </tr>
                </thead>
                <tbody>
                  {clutch.notableClutchShots.map((s, idx) => (
                    <tr
                      key={`${s.gameDate}-${s.clock}-${idx}`}
                      className="clickable"
                      onClick={() => openGameByKey(s.gameDate, s.gameId)}
                    >
                      <td className="mono">{s.gameDate}</td>
                      <td style={{ fontWeight: 700 }}>{s.opponent}</td>
                      <td>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectPlayer(s.player);
                          }}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            padding: 0,
                            color: 'var(--accent-gold)',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {s.player}
                        </button>
                        {s.assistedBy && (
                          <span style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginLeft: 5 }}>
                            (ast. {s.assistedBy})
                          </span>
                        )}
                      </td>
                      <td className="mono" style={{ fontWeight: 700 }}>
                        {s.period} {s.clock}
                      </td>
                      <td className="mono">
                        {s.scoreBefore} → <strong>{s.scoreAfter}</strong>
                      </td>
                      <td>
                        <span className={`badge ${s.tag === 'Go-Ahead' ? 'win' : s.tag === 'Game-Tying' ? 'gold' : 'warn'}`}>
                          {s.tag}
                        </span>
                      </td>
                      <td>
                        {s.result && (
                          <span className={`badge ${s.result === 'W' ? 'win' : 'loss'}`} style={{ marginRight: 5 }}>
                            {s.result}
                          </span>
                        )}
                        <span className="mono">{s.score}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <div className="two-col">
            <section className="panel">
              <div className="panel-header">
                <div>
                  <h3 className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    <Target size={15} style={{ color: 'var(--accent-gold)' }} />
                    Top Clutch 3-Point Shooters
                  </h3>
                  <p className="panel-desc">Final 5:00 of 2H/OT within ±5 points (min. 3 made)</p>
                </div>
              </div>
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th className="num">#</th>
                      <th>Player</th>
                      <th className="num">Clutch 3PT</th>
                      <th className="num">3P%</th>
                      <th className="num">Go-Ahead</th>
                      <th className="num">Tying</th>
                    </tr>
                  </thead>
                  <tbody>
                    {clutch.topClutchShooters.map((p, idx) => (
                      <tr key={p.player} className="clickable" onClick={() => onSelectPlayer(p.player)}>
                        <td className="num mono" style={{ color: 'var(--ink-muted)' }}>
                          {idx + 1}
                        </td>
                        <td style={{ fontWeight: 700, color: 'var(--accent-gold)' }}>{p.player}</td>
                        <td className="num mono" style={{ fontWeight: 700 }}>
                          {p.threePm}–{p.threePa}
                        </td>
                        <td className="num mono">{p.pct3p.toFixed(1)}%</td>
                        <td className="num mono">{p.goAhead}</td>
                        <td className="num mono">{p.tying}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="panel">
              <div className="panel-header">
                <div>
                  <h3 className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    <Sparkles size={15} style={{ color: 'var(--accent-gold)' }} />
                    Top Passer → Shooter Combos
                  </h3>
                  <p className="panel-desc">Most assisted 3-pointers between a single Oakland duo</p>
                </div>
              </div>
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th className="num">#</th>
                      <th>Passer</th>
                      <th>Shooter</th>
                      <th className="num">3s Connected</th>
                    </tr>
                  </thead>
                  <tbody>
                    {passerCombos.topDuos.map((d, idx) => (
                      <tr key={`${d.passer}-${d.shooter}`}>
                        <td className="num mono" style={{ color: 'var(--ink-muted)' }}>
                          {idx + 1}
                        </td>
                        <td style={{ fontWeight: 600 }}>{d.passer}</td>
                        <td
                          style={{ fontWeight: 700, color: 'var(--accent-gold)', cursor: 'pointer' }}
                          onClick={() => onSelectPlayer(d.shooter)}
                        >
                          {d.shooter}
                        </td>
                        <td className="num mono" style={{ fontWeight: 800 }}>
                          {d.count}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          <div className="two-col">
            <section className="panel">
              <div className="panel-header">
                <div>
                  <h3 className="panel-title">Top 3-Point Assisters (All-Time Archive)</h3>
                  <p className="panel-desc">Most assists directly leading to made Oakland 3-pointers</p>
                </div>
              </div>
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th className="num">#</th>
                      <th>Player</th>
                      <th className="num">Assists on 3s</th>
                      <th>Volume</th>
                    </tr>
                  </thead>
                  <tbody>
                    {passerCombos.topAssisters.map((a, idx) => {
                      const topAst = passerCombos.topAssisters[0]?.assistsOn3s || 1;
                      return (
                        <tr key={a.player}>
                          <td className="num mono" style={{ color: 'var(--ink-muted)' }}>
                            {idx + 1}
                          </td>
                          <td style={{ fontWeight: 700 }}>{a.player}</td>
                          <td className="num mono" style={{ fontWeight: 800, color: 'var(--accent-gold)' }}>
                            {a.assistsOn3s}
                          </td>
                          <td>
                            <div className="bar-meter">
                              <div
                                className="bar-meter-fill"
                                style={{ width: `${Math.max(5, (a.assistsOn3s / topAst) * 100)}%` }}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="panel">
              <div className="panel-header">
                <div>
                  <h3 className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    <Clock size={15} style={{ color: 'var(--accent-red)' }} />
                    Longest 3-Point Droughts (By Game Clock)
                  </h3>
                  <p className="panel-desc">Longest stretches of elapsed game time without a made 3</p>
                </div>
              </div>
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th className="num">Duration</th>
                      <th>Date</th>
                      <th>Opponent</th>
                      <th>Window</th>
                      <th className="num">3PT</th>
                    </tr>
                  </thead>
                  <tbody>
                    {droughts.longestClockDroughts.map((dr) => (
                      <tr
                        key={`${dr.gameDate}-${dr.gameId}`}
                        className="clickable"
                        onClick={() => openGameByKey(dr.gameDate, dr.gameId)}
                      >
                        <td className="num mono">
                          <span className="badge loss">{dr.durationFmt}</span>
                        </td>
                        <td className="mono">{dr.gameDate}</td>
                        <td style={{ fontWeight: 700 }}>{dr.opponent}</td>
                        <td className="mono" style={{ fontSize: 11.5, color: 'var(--ink-secondary)' }}>
                          {dr.window}
                        </td>
                        <td className="num mono">
                          {dr.oak3pm}–{dr.oak3pa}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </>
      )}

      {subView === 'opponents' && (
        <>
          <section className="panel">
            <div className="toolbar">
              <div className="toolbar-group">
                <div className="search-wrap">
                  <Search size={14} className="search-icon" />
                  <input
                    type="search"
                    className="search-input"
                    placeholder="Filter opponent..."
                    value={oppSearch}
                    onChange={(e) => setOppSearch(e.target.value)}
                  />
                </div>
                <span style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                  Opponents faced 3+ times (<strong className="mono">{filteredOpponents.length}</strong> schools)
                </span>
              </div>
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Opponent</th>
                    {renderOppHeader('Games', 'games')}
                    {renderOppHeader('Record', 'winPct')}
                    {renderOppHeader('OU 3PM/g', 'oak3pmPerGame')}
                    {renderOppHeader('OU 3P%', 'oak3pPct')}
                    <th className="num">Opp 3PM/g</th>
                    {renderOppHeader('Opp 3P%', 'opp3pPct')}
                    {renderOppHeader('3PM Margin', 'marginPerGame')}
                  </tr>
                </thead>
                <tbody>
                  {filteredOpponents.map((o) => (
                    <tr key={o.opponent}>
                      <td style={{ fontWeight: 700 }}>{o.opponent}</td>
                      <td className="num mono">{o.games}</td>
                      <td className="num mono">
                        {o.wins}–{o.losses}{' '}
                        <span style={{ color: 'var(--ink-muted)', fontSize: 11.5 }}>({o.winPct.toFixed(0)}%)</span>
                      </td>
                      <td className="num mono" style={{ fontWeight: 700, color: 'var(--accent-gold)' }}>
                        {o.oak3pmPerGame.toFixed(1)}
                      </td>
                      <td className="num mono">{o.oak3pPct.toFixed(1)}%</td>
                      <td className="num mono" style={{ color: 'var(--ink-secondary)' }}>
                        {o.opp3pmPerGame !== null ? o.opp3pmPerGame.toFixed(1) : '—'}
                      </td>
                      <td className="num mono" style={{ color: 'var(--ink-secondary)' }}>
                        {o.opp3pPct !== null ? `${o.opp3pPct.toFixed(1)}%` : '—'}
                      </td>
                      <td className="num mono">
                        {o.marginPerGame !== null ? (
                          <span className={`badge ${o.marginPerGame > 0 ? 'win' : o.marginPerGame < 0 ? 'loss' : 'neutral'}`}>
                            {o.marginPerGame > 0 ? `+${o.marginPerGame.toFixed(1)}` : o.marginPerGame.toFixed(1)}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <div>
                <h3 className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  <Shield size={15} style={{ color: 'var(--accent-red)' }} />
                  Most Opponent 3-Pointers Allowed in a Game
                </h3>
                <p className="panel-desc">Single-game opponent 3-point barrages against Oakland (click row for game shot log)</p>
              </div>
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="num">Opp 3PT</th>
                    <th className="num">Opp 3P%</th>
                    <th>Date</th>
                    <th>Opponent</th>
                    <th>Result</th>
                    <th className="num">OU 3PT</th>
                  </tr>
                </thead>
                <tbody>
                  {opponentBreakdown.mostOpp3pmGames.map((g) => (
                    <tr
                      key={`${g.gameDate}-${g.gameId}`}
                      className="clickable"
                      onClick={() => openGameByKey(g.gameDate, g.gameId)}
                    >
                      <td className="num mono" style={{ fontWeight: 800, color: 'var(--accent-red)' }}>
                        {g.opp3pm}–{g.opp3pa}
                      </td>
                      <td className="num mono">{g.opp3pPct.toFixed(1)}%</td>
                      <td className="mono">{g.gameDate}</td>
                      <td style={{ fontWeight: 700 }}>{g.opponent}</td>
                      <td>
                        {g.result && (
                          <span className={`badge ${g.result === 'W' ? 'win' : 'loss'}`} style={{ marginRight: 6 }}>
                            {g.result}
                          </span>
                        )}
                        <span className="mono">{g.score}</span>
                      </td>
                      <td className="num mono">
                        {g.oak3pm}–{g.oak3pa}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

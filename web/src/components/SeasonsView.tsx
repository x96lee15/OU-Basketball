import { useMemo, useState } from 'react';
import { computeHeadlineStats, computeSeasonSummaries, formatElapsed, formatScore } from '../analytics';
import { getLogoEraForSeason, OAKLAND_LOGO_ERAS } from '../logos';
import type { GameRecord, HistoricalRecordBookPayload, TeamSeasonRecord, TeamSeasonsPayload } from '../types';
import { SeasonLogoMark } from './SeasonLogoMark';

type MetricKey = 'avg3pm' | 'pct3p' | 'avg3pa' | 'threePtAttemptRate' | 'medianFirst3Sec';

interface SeasonsViewProps {
  games: GameRecord[];
  teamSeasons?: TeamSeasonsPayload;
  historicalRecordBook?: HistoricalRecordBookPayload;
  onSelectSeason: (season: string) => void;
  onSelectGame: (game: GameRecord) => void;
}

export function SeasonsView({
  games,
  teamSeasons,
  historicalRecordBook,
  onSelectSeason,
  onSelectGame,
}: SeasonsViewProps) {
  const stats = useMemo(() => computeHeadlineStats(games), [games]);
  const [preDiFilter, setPreDiFilter] = useState<'all' | 'milestones'>('all');

  const recordBookSeasonSet = useMemo(
    () => new Set((historicalRecordBook?.seasons ?? []).map((s) => s.season)),
    [historicalRecordBook],
  );

  const preDiSeasons = useMemo(
    () => (historicalRecordBook?.seasons ?? []).filter((s) => Number(s.season.slice(0, 4)) <= 1998),
    [historicalRecordBook],
  );

  const visiblePreDiSeasons = useMemo(
    () => (preDiFilter === 'milestones' ? preDiSeasons.filter((s) => s.total3pm !== null) : preDiSeasons),
    [preDiSeasons, preDiFilter],
  );

  const seasonsDesc: TeamSeasonRecord[] = useMemo(() => {
    if (teamSeasons?.seasons?.length) {
      return teamSeasons.seasons;
    }
    return computeSeasonSummaries(games).map((s) => ({
      season: s.season,
      division: 'D-I',
      conference: '',
      postseason: '',
      games: s.games,
      wins: s.wins,
      losses: s.losses,
      confWins: null,
      confLosses: null,
      total3pm: s.total3pm,
      total3pa: s.total3pa,
      pct3p: s.pct3p,
      avg3pm: s.avg3pm,
      avg3pa: s.avg3pa,
      fgm: null,
      fga: null,
      threePtAttemptRate: null,
      ppg: null,
      opp3pm: null,
      opp3pa: null,
      oppPct3p: null,
      ncaaRank3pmPerGame: null,
      ncaaRank3paPerGame: null,
      ncaaRank3pPct: null,
      hasGameLog: true,
      gameLogGames: s.games,
      pbpGames: s.medianFirst3Sec !== null ? s.games : 0,
      max3pm: s.max3pm,
      min3pm: s.min3pm,
      medianFirst3Sec: s.medianFirst3Sec,
      topFirst3Player: s.topFirst3Player,
      topFirst3Count: s.topFirst3Count,
      isLiveSeason: false,
      source: 'gamelog',
    }));
  }, [teamSeasons, games]);

  const seasonsAsc = useMemo(() => [...seasonsDesc].reverse(), [seasonsDesc]);
  const d2Milestones = teamSeasons?.d2Milestones ?? [];

  // D-I headline highlights (exclude partial live season for rate/total peaks unless it's the only one)
  const eraHighlights = useMemo(() => {
    const completed = seasonsDesc.filter((s) => !s.isLiveSeason && s.games >= 15);
    const pool = completed.length ? completed : seasonsDesc;
    const peakAvg3pm = [...pool].sort((a, b) => b.avg3pm - a.avg3pm)[0];
    const peakTotal3pm = [...pool].sort((a, b) => b.total3pm - a.total3pm)[0];
    const peakPct3p = [...pool].sort((a, b) => b.pct3p - a.pct3p)[0];
    const totals = teamSeasons?.totals ?? {
      games: seasonsDesc.reduce((sum, s) => sum + s.games, 0),
      wins: seasonsDesc.reduce((sum, s) => sum + s.wins, 0),
      losses: seasonsDesc.reduce((sum, s) => sum + s.losses, 0),
      total3pm: seasonsDesc.reduce((sum, s) => sum + s.total3pm, 0),
      total3pa: seasonsDesc.reduce((sum, s) => sum + s.total3pa, 0),
      pct3p: 0,
      avg3pm: 0,
      avg3pa: 0,
    };
    const pct3p = totals.total3pa > 0 ? totals.total3pm / totals.total3pa : 0;
    const avg3pm = totals.games > 0 ? totals.total3pm / totals.games : 0;
    return { totals: { ...totals, pct3p, avg3pm }, peakAvg3pm, peakTotal3pm, peakPct3p };
  }, [seasonsDesc, teamSeasons]);

  const [metric, setMetric] = useState<MetricKey>('avg3pm');
  const [hoveredSeason, setHoveredSeason] = useState<string | null>(null);

  const metricConfig: Record<
    MetricKey,
    {
      label: string;
      shortLabel: string;
      format: (v: number) => string;
      get: (s: TeamSeasonRecord) => number | null;
      minFloor?: number;
    }
  > = {
    avg3pm: { label: 'Avg 3PM / Game', shortLabel: '3PM / G', format: (v) => v.toFixed(1), get: (s) => s.avg3pm },
    pct3p: {
      label: 'Team 3P%',
      shortLabel: '3P%',
      format: (v) => `${(v * 100).toFixed(1)}%`,
      get: (s) => s.pct3p,
      minFloor: 0.24,
    },
    avg3pa: { label: 'Avg 3PA / Game', shortLabel: '3PA / G', format: (v) => v.toFixed(1), get: (s) => s.avg3pa },
    threePtAttemptRate: {
      label: '3-Point Attempt Rate (3PA / FGA)',
      shortLabel: '3PA Rate',
      format: (v) => `${(v * 100).toFixed(1)}%`,
      get: (s) => s.threePtAttemptRate,
      minFloor: 0.2,
    },
    medianFirst3Sec: {
      label: 'Median Time to 1st 3PT (PBP Era)',
      shortLabel: 'Median 1st 3',
      format: (v) => formatElapsed(Math.round(v)),
      get: (s) => s.medianFirst3Sec,
    },
  };

  const cfg = metricConfig[metric];
  const chartSeasons = useMemo(
    () => seasonsAsc.filter((s) => cfg.get(s) !== null),
    [seasonsAsc, metric],
  );
  const values = chartSeasons.map((s) => cfg.get(s)!);
  const rawMax = values.length ? Math.max(...values, 0.01) : 1;
  const rawMin =
    cfg.minFloor !== undefined && values.length
      ? Math.max(cfg.minFloor, Math.min(...values) - 0.025)
      : 0;
  const span = Math.max(0.01, rawMax * 1.1 - rawMin);

  const W = 960;
  const H = 264;
  const padL = 54;
  const padR = 26;
  const padT = 26;
  const padB = 42;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const stepX = plotW / Math.max(1, chartSeasons.length - 1);

  const points = chartSeasons.map((s, i) => {
    const v = cfg.get(s)!;
    const x = padL + i * stepX;
    const y = padT + plotH - ((v - rawMin) / span) * plotH;
    return { s, v, x, y };
  });

  const polyline = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPath =
    points.length > 0
      ? `M ${points[0].x},${padT + plotH} ` +
        points.map((p) => `L ${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ') +
        ` L ${points[points.length - 1].x},${padT + plotH} Z`
      : '';

  const firstGameLogIdx = points.findIndex((p) => p.s.hasGameLog);
  const hasPreGameLogPoints = firstGameLogIdx > 0;
  const hoveredPoint = hoveredSeason ? points.find((p) => p.s.season === hoveredSeason) ?? null : null;

  const firstSeasonLabel = chartSeasons[0]?.season ?? '1999-00';
  const lastSeasonLabel = chartSeasons[chartSeasons.length - 1]?.season ?? '2026-27';

  return (
    <div className="panel-stack">
      <div className="summary-strip" aria-label="Division I era three-point totals">
        <div className="summary-cell">
          <div className="summary-label">D-I Seasons Tracked</div>
          <div className="summary-value">
            <span className="mono">{seasonsDesc.length}</span>
            <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-secondary)' }}>
              ({seasonsAsc[0]?.season ?? '1999-00'} – {seasonsDesc[0]?.season ?? '2026-27'})
            </span>
          </div>
          <div className="summary-sub">
            <span className="mono">{eraHighlights.totals.games.toLocaleString()}</span> D-I games ·{' '}
            <span className="mono">
              {eraHighlights.totals.wins}–{eraHighlights.totals.losses}
            </span>{' '}
            overall
          </div>
        </div>

        <div className="summary-cell">
          <div className="summary-label">D-I Era 3-Pointers</div>
          <div className="summary-value">
            <span className="mono">{eraHighlights.totals.total3pm.toLocaleString()}</span>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--accent-gold)' }} className="mono">
              {(eraHighlights.totals.pct3p * 100).toFixed(1)}%
            </span>
          </div>
          <div className="summary-sub">
            <span className="mono">{eraHighlights.totals.total3pa.toLocaleString()}</span> attempts ·{' '}
            <span className="mono">{eraHighlights.totals.avg3pm.toFixed(2)}</span> 3PM / game
          </div>
        </div>

        <div className="summary-cell">
          <div className="summary-label">Peak D-I Volume</div>
          <div className="summary-value">
            <span className="mono">{eraHighlights.peakAvg3pm?.avg3pm.toFixed(2) ?? '—'}</span>
            <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-secondary)' }}>
              3PM / G ({eraHighlights.peakAvg3pm?.season ?? '—'})
            </span>
          </div>
          <div className="summary-sub">
            Most D-I 3PM: <strong className="mono">{eraHighlights.peakTotal3pm?.total3pm ?? '—'}</strong> in{' '}
            <span className="mono">{eraHighlights.peakTotal3pm?.season ?? '—'}</span>
          </div>
        </div>

        <div className="summary-cell">
          <div className="summary-label">Peak D-I Accuracy</div>
          <div className="summary-value">
            <span className="mono">
              {eraHighlights.peakPct3p ? `${(eraHighlights.peakPct3p.pct3p * 100).toFixed(1)}%` : '—'}
            </span>
            <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-secondary)' }}>
              ({eraHighlights.peakPct3p?.season ?? '—'})
            </span>
          </div>
          <div className="summary-sub">
            <span className="mono">
              {eraHighlights.peakPct3p
                ? `${eraHighlights.peakPct3p.total3pm}–${eraHighlights.peakPct3p.total3pa}`
                : '—'}
            </span>{' '}
            · All-time record: <span className="mono">41.4%</span> (1989-90)
          </div>
        </div>
      </div>

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              {chartSeasons.length}-Season Three-Point Trend ({firstSeasonLabel.replace('-', '–')} to{' '}
              {lastSeasonLabel.replace('-', '–')})
            </h2>
            <p className="panel-desc">
              {cfg.label} across Oakland&apos;s entire Division I era under Greg Kampe.
              {hasPreGameLogPoints
                ? ' Hollow markers (1999–00 to 2003–04) are official season totals; solid gold markers link directly to the Game Log.'
                : ' Click any season marker to filter the Game Log.'}
            </p>
          </div>
          <div className="segmented" role="group" aria-label="Trend metric">
            {(
              [
                ['avg3pm', '3PM / G'],
                ['pct3p', '3P%'],
                ['avg3pa', '3PA / G'],
                ['threePtAttemptRate', '3PA Rate'],
                ['medianFirst3Sec', 'Median 1st 3'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                className={`segmented-btn ${metric === k ? 'active' : ''}`}
                onClick={() => setMetric(k)}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div className="panel-body">
          <div
            style={{
              minHeight: 24,
              marginBottom: 8,
              fontSize: 12.5,
              color: 'var(--ink-secondary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 8,
            }}
          >
            {hoveredPoint ? (
              <span>
                <strong className="mono" style={{ color: 'var(--ink-primary)' }}>
                  {hoveredPoint.s.season}
                </strong>
                {hoveredPoint.s.conference ? ` · ${hoveredPoint.s.conference}` : ''} ·{' '}
                <span className="mono">
                  {hoveredPoint.s.wins}–{hoveredPoint.s.losses}
                </span>{' '}
                ·{' '}
                <strong className="mono" style={{ color: 'var(--accent-gold)' }}>
                  {hoveredPoint.s.total3pm}–{hoveredPoint.s.total3pa} ({(hoveredPoint.s.pct3p * 100).toFixed(1)}%)
                </strong>{' '}
                · <span className="mono">{hoveredPoint.s.avg3pm.toFixed(2)}</span> 3PM/g
                {hoveredPoint.s.threePtAttemptRate !== null
                  ? ` · 3PAr ${(hoveredPoint.s.threePtAttemptRate * 100).toFixed(1)}%`
                  : ''}
                {hoveredPoint.s.postseason ? ` · ${hoveredPoint.s.postseason}` : ''}
                {hoveredPoint.s.hasGameLog ? ' · Click to view Game Log' : ' · Official season totals only'}
              </span>
            ) : (
              <span>Hover any season marker for full breakdown.</span>
            )}
            {hasPreGameLogPoints && (
              <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                ○ Season totals only (1999–2004) &nbsp;·&nbsp; ● Game-by-game archive (2004–2027)
              </span>
            )}
          </div>

          <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
            {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
              const y = padT + plotH - frac * plotH;
              const val = rawMin + frac * span;
              return (
                <g key={frac}>
                  <line
                    x1={padL}
                    x2={W - padR}
                    y1={y}
                    y2={y}
                    stroke="var(--border-hairline)"
                    strokeDasharray={frac === 0 ? undefined : '2,3'}
                  />
                  <text
                    x={padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    fill="var(--ink-muted)"
                    fontSize={11}
                    fontFamily="var(--font-mono)"
                  >
                    {cfg.format(val)}
                  </text>
                </g>
              );
            })}

            {hasPreGameLogPoints && (
              <g>
                <line
                  x1={(points[firstGameLogIdx - 1].x + points[firstGameLogIdx].x) / 2}
                  x2={(points[firstGameLogIdx - 1].x + points[firstGameLogIdx].x) / 2}
                  y1={padT}
                  y2={padT + plotH}
                  stroke="var(--border-strong)"
                  strokeDasharray="4,4"
                />
                <text
                  x={(points[firstGameLogIdx - 1].x + points[firstGameLogIdx].x) / 2 + 5}
                  y={padT + 10}
                  fill="var(--ink-muted)"
                  fontSize={10}
                  fontFamily="var(--font-sans)"
                >
                  Game Log Archive →
                </text>
              </g>
            )}

            <path d={areaPath} fill="var(--accent-gold-soft)" opacity={0.62} />
            <polyline points={polyline} fill="none" stroke="var(--accent-gold)" strokeWidth={2.4} strokeLinejoin="round" />

            {points.map(({ s, v, x, y }, i) => {
              const isHover = hoveredSeason === s.season;
              const isPeak = v === Math.max(...values);
              const showXLabel =
                chartSeasons.length <= 20
                  ? i % 2 === 0 || i === points.length - 1
                  : i % 3 === 0 || i === points.length - 1;
              return (
                <g
                  key={s.season}
                  style={{ cursor: s.hasGameLog ? 'pointer' : 'default' }}
                  onMouseEnter={() => setHoveredSeason(s.season)}
                  onMouseLeave={() => setHoveredSeason(null)}
                  onClick={() => {
                    if (s.hasGameLog) onSelectSeason(s.season);
                  }}
                >
                  <circle
                    cx={x}
                    cy={y}
                    r={isHover ? 6 : 4}
                    fill={
                      isHover
                        ? 'var(--accent-black)'
                        : s.hasGameLog
                          ? 'var(--accent-gold)'
                          : '#ffffff'
                    }
                    stroke={s.hasGameLog ? '#ffffff' : 'var(--accent-gold)'}
                    strokeWidth={2}
                  />
                  {(isHover || i === 0 || i === points.length - 1 || isPeak) && (
                    <text
                      x={x}
                      y={y - 10}
                      textAnchor="middle"
                      fill="var(--ink-primary)"
                      fontSize={10.5}
                      fontWeight={700}
                      fontFamily="var(--font-mono)"
                    >
                      {cfg.format(v)}
                    </text>
                  )}
                  {showXLabel && (
                    <text
                      x={x}
                      y={padT + plotH + 18}
                      textAnchor="middle"
                      fill="var(--ink-muted)"
                      fontSize={10.5}
                      fontFamily="var(--font-mono)"
                    >
                      {s.season.slice(2)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Division I Team Season-by-Season Summary ({seasonsDesc.length} Seasons)</h2>
            <p className="panel-desc">
              Official full-season team totals from Oakland&apos;s D-I debut (1999–00) through {seasonsDesc[0]?.season ?? '2026-27'}.
              Click any season to jump into its Game Log (2004–27) or Official Record Book schedule (1999–2004).
            </p>
          </div>
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Season</th>
                <th>Conf</th>
                <th className="num">G</th>
                <th className="num">Record</th>
                <th className="num">3PM–3PA</th>
                <th className="num">3P%</th>
                <th className="num">3PM / G</th>
                <th className="num">3PA / G</th>
                <th className="num" title="3-Point Attempt Rate (3PA / FGA)">
                  3PAr
                </th>
                <th className="num">High / Low</th>
                <th className="num">Med 1st 3</th>
                <th>Top First-3 Shooter</th>
              </tr>
            </thead>
            <tbody>
              {seasonsDesc.map((s) => {
                const canOpenSchedule = s.hasGameLog || recordBookSeasonSet.has(s.season);
                return (
                <tr
                  key={s.season}
                  className={canOpenSchedule ? 'clickable' : undefined}
                  onClick={() => {
                    if (canOpenSchedule) onSelectSeason(s.season);
                  }}
                >
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <span className="season-with-logo">
                      <SeasonLogoMark season={s.season} size={22} />
                      <span className="mono" style={{ fontWeight: 700, lineHeight: 1 }}>
                        {s.season}
                      </span>
                      {s.isLiveSeason && (
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            lineHeight: 1.2,
                            padding: '2px 6px',
                            borderRadius: 4,
                            background: 'var(--accent-green-soft)',
                            color: 'var(--accent-green)',
                          }}
                        >
                          LIVE
                        </span>
                      )}
                      {!s.hasGameLog && (
                        <span
                          title="Click to view Official OU Record Book schedule & results (season 3PT totals only)"
                          style={{
                            fontSize: 10,
                            fontWeight: 600,
                            lineHeight: 1.2,
                            padding: '2px 6px',
                            borderRadius: 4,
                            background: 'var(--bg-subtle)',
                            color: 'var(--ink-muted)',
                          }}
                        >
                          Schedule
                        </span>
                      )}
                      {s.postseason && (
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            lineHeight: 1.2,
                            padding: '2px 6px',
                            borderRadius: 4,
                            background: s.postseason.startsWith('NCAA') ? 'var(--accent-gold-soft)' : 'var(--bg-subtle)',
                            color: s.postseason.startsWith('NCAA') ? 'var(--accent-gold)' : 'var(--ink-secondary)',
                          }}
                        >
                          {s.postseason}
                        </span>
                      )}
                    </span>
                  </td>
                  <td>
                    <span className="loc-tag">{s.conference || '—'}</span>
                  </td>
                  <td className="num mono">{s.games}</td>
                  <td className="num mono">
                    {s.wins}–{s.losses}
                  </td>
                  <td className="num mono">
                    {s.total3pm}–{s.total3pa}
                  </td>
                  <td className="num mono" style={{ fontWeight: 700 }}>
                    {(s.pct3p * 100).toFixed(1)}%
                  </td>
                  <td className="num mono" style={{ fontWeight: 700, color: 'var(--accent-gold)' }}>
                    {s.avg3pm.toFixed(1)}
                  </td>
                  <td className="num mono">{s.avg3pa.toFixed(1)}</td>
                  <td className="num mono" style={{ color: 'var(--ink-secondary)' }}>
                    {s.threePtAttemptRate !== null ? `${(s.threePtAttemptRate * 100).toFixed(1)}%` : '—'}
                  </td>
                  <td className="num mono" style={{ color: 'var(--ink-secondary)' }}>
                    {s.max3pm !== null && s.min3pm !== null ? `${s.max3pm} / ${s.min3pm}` : '—'}
                  </td>
                  <td className="num mono">{formatElapsed(s.medianFirst3Sec)}</td>
                  <td>
                    {s.topFirst3Count > 0 ? (
                      <>
                        <strong>{s.topFirst3Player}</strong>{' '}
                        <span className="mono" style={{ color: 'var(--ink-muted)', fontSize: 12 }}>
                          ({s.topFirst3Count})
                        </span>
                      </>
                    ) : (
                      <span style={{ color: 'var(--ink-muted)' }}>—</span>
                    )}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {teamSeasons?.sourceNote && (
          <div style={{ padding: '10px 18px', borderTop: '1px solid var(--border-hairline)', fontSize: 12, color: 'var(--ink-muted)' }}>
            {teamSeasons.sourceNote}
          </div>
        )}
      </section>

      {preDiSeasons.length > 0 ? (
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Pre-Division I Program History (1967–68 to 1998–99 · {preDiSeasons.length} Seasons)</h2>
              <p className="panel-desc">
                Complete Pioneer &amp; D-II Transition archive from the Official OU Record Book (pp. 2–3, 5–9 &amp; 39). Click any season to view its full schedule &amp; results.
              </p>
            </div>
            <div className="segmented" role="group" aria-label="Filter pre-D-I seasons">
              <button
                type="button"
                className={`segmented-btn ${preDiFilter === 'all' ? 'active' : ''}`}
                onClick={() => setPreDiFilter('all')}
              >
                All Seasons ({preDiSeasons.length})
              </button>
              <button
                type="button"
                className={`segmented-btn ${preDiFilter === 'milestones' ? 'active' : ''}`}
                onClick={() => setPreDiFilter('milestones')}
              >
                3PT Record Book ({preDiSeasons.filter((s) => s.total3pm !== null).length})
              </button>
            </div>
          </div>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Season</th>
                  <th>Head Coach</th>
                  <th>Era / Conf</th>
                  <th className="num">Record</th>
                  <th className="num">Conf</th>
                  <th className="num">3PM–3PA</th>
                  <th className="num">3P%</th>
                  <th className="num">3PM / G</th>
                  <th>Notes / Milestones</th>
                </tr>
              </thead>
              <tbody>
                {visiblePreDiSeasons.map((s) => (
                  <tr
                    key={s.season}
                    className="clickable"
                    onClick={() => onSelectSeason(s.season)}
                  >
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <span className="season-with-logo">
                        <SeasonLogoMark season={s.season} size={22} />
                        <span className="mono" style={{ fontWeight: 700, lineHeight: 1 }}>
                          {s.season}
                        </span>
                        {s.postseason && (
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 700,
                              lineHeight: 1.2,
                              padding: '2px 6px',
                              borderRadius: 4,
                              background: 'var(--accent-gold-soft)',
                              color: 'var(--accent-gold)',
                            }}
                          >
                            {s.postseason}
                          </span>
                        )}
                      </span>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>{s.coach}</td>
                    <td>
                      <span className="loc-tag">
                        {s.division === 'Transition' ? 'D-I Transition' : `${s.division} · ${s.conference}`}
                      </span>
                    </td>
                    <td className="num mono" style={{ fontWeight: 700 }}>
                      {s.wins}–{s.losses}
                    </td>
                    <td className="num mono" style={{ color: 'var(--ink-secondary)' }}>
                      {s.confWins !== null && s.confLosses !== null ? `${s.confWins}–${s.confLosses}` : '—'}
                    </td>
                    <td className="num mono">
                      {s.total3pm !== null
                        ? s.total3pa !== null
                          ? `${s.total3pm}–${s.total3pa.toLocaleString()}`
                          : `${s.total3pm} made`
                        : '—'}
                    </td>
                    <td className="num mono" style={{ fontWeight: s.pct3p !== null ? 700 : 400 }}>
                      {s.pct3p !== null ? `${(s.pct3p * 100).toFixed(1)}%` : '—'}
                    </td>
                    <td
                      className="num mono"
                      style={{
                        fontWeight: s.avg3pm !== null ? 700 : 400,
                        color: s.avg3pm !== null ? 'var(--accent-gold)' : 'var(--ink-muted)',
                      }}
                    >
                      {s.avg3pm !== null ? s.avg3pm.toFixed(2) : '—'}
                    </td>
                    <td style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                      {s.milestoneNote ||
                        (s.season === '1984-85'
                          ? 'Greg Kampe debut season as head coach'
                          : s.season === '1967-68'
                            ? 'Inaugural Oakland University varsity season'
                            : s.confFinish || '—')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {historicalRecordBook?.sourceNote && (
            <div style={{ padding: '10px 18px', borderTop: '1px solid var(--border-hairline)', fontSize: 12, color: 'var(--ink-muted)' }}>
              {historicalRecordBook.sourceNote} The NCAA introduced the 3-point line in 1986–87.
            </div>
          )}
        </section>
      ) : (
        d2Milestones.length > 0 && (
          <section className="panel">
            <div className="panel-header">
              <div>
                <h2 className="panel-title">Pre-Division I &amp; Transition 3-Point Milestones (1987–88 to 1998–99)</h2>
                <p className="panel-desc">
                  Verified Greg Kampe D-II &amp; Transition seasons from the Official Oakland Men&apos;s Basketball Record Book (p. 39).
                </p>
              </div>
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Season</th>
                    <th>Era</th>
                    <th className="num">G</th>
                    <th className="num">Record</th>
                    <th className="num">3PM–3PA</th>
                    <th className="num">3P%</th>
                    <th className="num">3PM / G</th>
                    <th>Record Book Milestone</th>
                  </tr>
                </thead>
                <tbody>
                  {d2Milestones.map((m) => (
                    <tr key={m.season}>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <span className="season-with-logo">
                          <SeasonLogoMark season={m.season} size={22} />
                          <span className="mono" style={{ fontWeight: 700 }}>
                            {m.season}
                          </span>
                        </span>
                      </td>
                      <td>
                        <span className="loc-tag">{m.era}</span>
                      </td>
                      <td className="num mono">{m.games}</td>
                      <td className="num mono">{m.record.replace('-', '–')}</td>
                      <td className="num mono">
                        {m.total3pa !== null ? `${m.total3pm}–${m.total3pa.toLocaleString()}` : `${m.total3pm} made`}
                      </td>
                      <td className="num mono" style={{ fontWeight: 700 }}>
                        {m.pct3p !== null ? `${(m.pct3p * 100).toFixed(1)}%` : '—'}
                      </td>
                      <td className="num mono" style={{ fontWeight: 700, color: 'var(--accent-gold)' }}>
                        {m.avg3pm.toFixed(2)}
                      </td>
                      <td style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>{m.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )
      )}

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Most 3-Pointers Made in a Single Game (Top 10)</h2>
            <p className="panel-desc">Click any game for the full 3-point shot log</p>
          </div>
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th className="num">3PM–3PA</th>
                <th className="num">3P%</th>
                <th>Date</th>
                <th>Season</th>
                <th>Location</th>
                <th>Opponent</th>
                <th>Score</th>
              </tr>
            </thead>
            <tbody>
              {stats.most3Top10.map((g) => (
                <tr key={`${g.gameDate}-${g.gameId}`} className="clickable" onClick={() => onSelectGame(g)}>
                  <td className="num mono" style={{ fontWeight: 800, color: 'var(--accent-gold)' }}>
                    {g.oakland3pm}–{g.oakland3pa}
                  </td>
                  <td className="num mono">
                    {g.oakland3pPct !== null ? `${(g.oakland3pPct * 100).toFixed(1)}%` : '—'}
                  </td>
                  <td className="mono">{g.gameDate}</td>
                  <td className="mono">{g.season}</td>
                  <td>
                    <span className="loc-tag">{g.location}</span>
                  </td>
                  <td style={{ fontWeight: 700 }}>
                    {g.opponentRank !== null && <span className="rank-pill">#{g.opponentRank}</span>}
                    {g.opponent}
                  </td>
                  <td>
                    <span className={`badge ${g.result === 'W' ? 'win' : 'loss'}`} style={{ marginRight: 6 }}>
                      {g.result}
                    </span>
                    <span className="mono">{formatScore(g.oaklandScore, g.opponentScore)}</span>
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
            <h2 className="panel-title">Oakland Athletics Logo Evolution (1967–Present)</h2>
            <p className="panel-desc">
              How Oakland&apos;s primary basketball identity evolved from the D-II Pioneers through three Golden Grizzlies eras.
            </p>
          </div>
        </div>
        <div className="panel-body">
          <div className="logo-evolution-grid">
            {OAKLAND_LOGO_ERAS.map((era) => {
              const isActive = hoveredSeason !== null && getLogoEraForSeason(hoveredSeason).id === era.id;
              return (
                <div key={era.id} className={`logo-era-card ${isActive ? 'active' : ''}`}>
                  <span className="logo-era-years">{era.yearsLabel}</span>
                  <div className="logo-era-media">
                    <SeasonLogoMark era={era} size={68} />
                  </div>
                  <div className="logo-era-name">{era.name}</div>
                  <div className="logo-era-seasons">{era.seasonsLabel}</div>
                  <p className="logo-era-desc">{era.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}

import { getLogoEraForSeason, type OaklandLogoEra } from '../logos';

interface SeasonLogoMarkProps {
  season?: string;
  era?: OaklandLogoEra;
  size?: number;
}

export function SeasonLogoMark({ season, era: explicitEra, size = 22 }: SeasonLogoMarkProps) {
  const era = explicitEra ?? getLogoEraForSeason(season ?? '2026-27');
  const title = `${era.name} (${era.yearsLabel})`;

  if (!era.imageUrl) {
    return (
      <span
        className="pioneers-emblem"
        title={title}
        style={{
          width: size,
          height: size,
          fontSize: Math.max(8, Math.round(size * 0.36)),
        }}
        aria-label={title}
      >
        OU
      </span>
    );
  }

  return (
    <img
      src={era.imageUrl}
      alt={title}
      title={title}
      width={size}
      height={size}
      loading="lazy"
      className="season-logo-img"
      style={{ width: size, height: size }}
    />
  );
}

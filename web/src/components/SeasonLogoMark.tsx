import { getLogoEraForSeason, type OaklandLogoEra } from '../logos';

interface SeasonLogoMarkProps {
  season?: string;
  era?: OaklandLogoEra;
  size?: number;
}

export function SeasonLogoMark({ season, era: explicitEra, size = 22 }: SeasonLogoMarkProps) {
  const era = explicitEra ?? getLogoEraForSeason(season ?? '2026-27');
  const title = `${era.name} (${era.yearsLabel})`;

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

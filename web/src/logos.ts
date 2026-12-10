export type LogoEraId = 'pioneers' | 'grizzlies-1998' | 'grizzlies-2013' | 'grizzlies-2021';

export interface OaklandLogoEra {
  id: LogoEraId;
  name: string;
  shortName: string;
  yearsLabel: string;
  seasonsLabel: string;
  description: string;
  imageUrl: string;
}

const BASE = import.meta.env.BASE_URL || '/';

export const OAKLAND_LOGO_ERAS: OaklandLogoEra[] = [
  {
    id: 'pioneers',
    name: 'Oakland Pioneers (Pioneer Pete)',
    shortName: 'Pioneers',
    yearsLabel: '1967–1998',
    seasonsLabel: 'Through 1997–98',
    description: 'Division II (GLIAC) & Transition Year 1 before adopting the Golden Grizzlies nickname.',
    imageUrl: `${BASE}logos/oakland-pioneers.png`,
  },
  {
    id: 'grizzlies-1998',
    name: 'Classic Full-Body Grizzly',
    shortName: '1998–2013 Logo',
    yearsLabel: '1998–2013',
    seasonsLabel: '1998–99 to 2012–13',
    description: 'Original Golden Grizzlies primary mark across the Mid-Continent & Summit League eras.',
    imageUrl: `${BASE}logos/oakland-1998-2013.png`,
  },
  {
    id: 'grizzlies-2013',
    name: 'Horizon League Rebrand',
    shortName: '2013–2021 Logo',
    yearsLabel: '2013–2021',
    seasonsLabel: '2013–14 to 2020–21',
    description: 'Forward-facing Grizzly head unveiled alongside Oakland’s move to the Horizon League.',
    imageUrl: `${BASE}logos/oakland-2013-2021.png`,
  },
  {
    id: 'grizzlies-2021',
    name: 'Modern Golden Grizzly',
    shortName: '2021–Present Logo',
    yearsLabel: '2021–Present',
    seasonsLabel: '2021–22 to Present',
    description: 'Refined gold-and-black Grizzly head worn through the 2024 NCAA Tournament run and today.',
    imageUrl: `${BASE}logos/oakland-2021-present.png`,
  },
];

export function getLogoEraForSeason(season: string): OaklandLogoEra {
  const match = /^(\d{4})/.exec(season.trim());
  const startYear = match ? Number(match[1]) : 2025;
  if (startYear <= 1997) return OAKLAND_LOGO_ERAS[0];
  if (startYear <= 2012) return OAKLAND_LOGO_ERAS[1];
  if (startYear <= 2020) return OAKLAND_LOGO_ERAS[2];
  return OAKLAND_LOGO_ERAS[3];
}

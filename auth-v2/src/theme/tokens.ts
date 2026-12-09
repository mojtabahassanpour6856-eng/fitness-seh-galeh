import brandIcon from '../../../icon.svg';

// The original owner-approved portraits are stored at the app root.
// Resolve them from the deployed GitHub Pages project root, not from the JS chunk.
const authEntryScript = Array.from(document.scripts).find((script) =>
  script.src.includes('/auth-v2/dist/assets/auth-v2.js'),
);
const appRootUrl = new URL('../../../', authEntryScript?.src || import.meta.url);
const assetUrl = (asset: string) => new URL(asset, appRootUrl).href;

const traineeEntryImage = assetUrl('assets/auth/trainee-entry.png');
const coachEntryImage = assetUrl('assets/auth/coach-entry.png');

export const THEME_TOKENS = {
  brand: {
    nameFa: 'باشگاه فیتنس سه‌قلعه',
    nameEn: 'Fitness Seh Galeh',
    taglineFa: 'پلتفرم تخصصی مربیگری بدنسازی و فیتنس',
  },
  colors: {
    canvas: '#09090B',
    surface: '#121216',
    surfaceElevated: '#18181D',
    goldPrimary: '#D4AF37',
    goldHover: '#E2C15A',
    goldMuted: '#A8892C',
    goldSubtleBorder: 'rgba(212, 175, 55, 0.32)',
    hairlineBorder: 'rgba(255, 255, 255, 0.09)',
    textPrimary: '#F4F4F5',
    textSecondary: '#A1A1AA',
    textMuted: '#71717A',
    errorText: '#F87171',
    errorBorder: 'rgba(248, 113, 113, 0.4)',
    errorSurface: 'rgba(248, 113, 113, 0.08)',
    successText: '#E2C15A',
    successSurface: 'rgba(212, 175, 55, 0.08)',
  },
  assets: {
    traineeEntryImage,
    traineeEntryImageFallback: traineeEntryImage,
    coachEntryImage,
    coachEntryImageFallback: coachEntryImage,
    brandIcon: assetUrl(brandIcon),
  },
} as const;

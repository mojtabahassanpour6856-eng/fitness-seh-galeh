import traineeEntryImage from '../assets/images/trainee_entry_1796475961687.jpg';
import coachEntryImage from '../assets/images/coach_entry_1796475961756.jpg';
import brandIcon from '../../../icon.svg';

// Resolve entry portraits from the app root, not the generated JS chunk's directory.
// This remains stable on GitHub Pages project paths and when the bundle is cache-busted.
const authEntryScript = Array.from(document.scripts).find((script) =>
  script.src.includes('/auth-v2/dist/assets/auth-v2.js'),
);
const appRootUrl = new URL('../../../', authEntryScript?.src || import.meta.url);
const assetUrl = (asset: string) => new URL(asset, appRootUrl).href;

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
    // Prefer the Vite-bundled portraits: their URLs are resolved beside the loaded JS chunk.
    // Keep the repository-root PNGs as a secondary fallback only.
    traineeEntryImage: traineeEntryImage,
    traineeEntryImageFallback: assetUrl('assets/auth/trainee-entry.png'),
    coachEntryImage: coachEntryImage,
    coachEntryImageFallback: assetUrl('assets/auth/coach-entry.png'),
    brandIcon: assetUrl(brandIcon),
  },
} as const;

import type { PaperSettings, QuestionKind } from '../types';

export type DefaultablePaperSettingKey =
  | 'size'
  | 'orientation'
  | 'marginMm'
  | 'fontSizePt'
  | 'lineSpacing'
  | 'questionGapPx'
  | 'headerTemplate'
  | 'columns'
  | 'columnScope'
  | 'useLocalDigits'
  | 'numberingStyle';

export type DefaultPaperSettingsPatch = Partial<Pick<PaperSettings, DefaultablePaperSettingKey>>;

export interface UserDefaults {
  version: 1;
  remember: boolean;
  perContext: Record<string, DefaultPaperSettingsPatch>;
  lastQuestionKind?: QuestionKind;
}

export const USER_DEFAULTS_LS_KEY = 'qpm_user_defaults_v1';

const DEFAULTABLE_KEYS: DefaultablePaperSettingKey[] = [
  'size',
  'orientation',
  'marginMm',
  'fontSizePt',
  'lineSpacing',
  'questionGapPx',
  'headerTemplate',
  'columns',
  'columnScope',
  'useLocalDigits',
  'numberingStyle',
];

export function createEmptyUserDefaults(): UserDefaults {
  return {
    version: 1,
    remember: false,
    perContext: {},
  };
}

export function makeDefaultsContextKey(className: string, subject: string): string {
  const cls = String(className ?? '').trim().toLowerCase().slice(0, 40) || '*';
  const sub = String(subject ?? '').trim().toLowerCase().slice(0, 40) || '*';
  return `${cls}::${sub}`;
}

export function loadUserDefaults(): UserDefaults {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return createEmptyUserDefaults();
    const raw = window.localStorage.getItem(USER_DEFAULTS_LS_KEY);
    if (!raw) return createEmptyUserDefaults();
    const parsed = JSON.parse(raw) as Partial<UserDefaults>;
    if (!parsed || typeof parsed !== 'object') return createEmptyUserDefaults();
    return {
      version: 1,
      remember: Boolean(parsed.remember),
      perContext:
        parsed.perContext && typeof parsed.perContext === 'object' && !Array.isArray(parsed.perContext)
          ? parsed.perContext
          : {},
      lastQuestionKind: parsed.lastQuestionKind,
    };
  } catch {
    return createEmptyUserDefaults();
  }
}

export function saveUserDefaults(defaults: UserDefaults): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.setItem(USER_DEFAULTS_LS_KEY, JSON.stringify(defaults));
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves saved defaults deterministically by context precedence:
 *   exact (class::subject) > wildcard subject (class::*) > wildcard global (*::*)
 * Returns an empty object when opt-in `remember` is false.
 */
export function resolveDefaultsForContext(
  defaults: UserDefaults,
  className: string,
  subject: string
): DefaultPaperSettingsPatch {
  if (!defaults.remember) return {};
  const globalPatch = defaults.perContext['*::*'] ?? {};
  const classPatch = defaults.perContext[makeDefaultsContextKey(className, '')] ?? {};
  const exactPatch = defaults.perContext[makeDefaultsContextKey(className, subject)] ?? {};
  return {
    ...globalPatch,
    ...classPatch,
    ...exactPatch,
  };
}

/**
 * Captures only the explicit defaultable settings fields for a context when opted in.
 */
export function recordContextDefaults(
  defaults: UserDefaults,
  className: string,
  subject: string,
  settings: PaperSettings
): UserDefaults {
  if (!defaults.remember) return defaults;
  const patch: DefaultPaperSettingsPatch = {};
  for (const key of DEFAULTABLE_KEYS) {
    if (settings[key] !== undefined) {
      (patch as Record<string, unknown>)[key] = settings[key];
    }
  }
  const key = makeDefaultsContextKey(className, subject);
  return {
    ...defaults,
    perContext: {
      ...defaults.perContext,
      [key]: patch,
    },
  };
}

export type RegionGroup = 'Global' | 'Asia & Pacific' | 'Europe' | 'Middle East & Africa' | 'Americas';

export type CoverageStatus = 'complete' | 'partial' | 'fallback_only';

export interface LanguageCoverage {
  translatedKeys: number;
  totalKeys: number;
  percent: number;
  status: CoverageStatus;
  inheritedFrom?: string;
}

export interface LanguageOption {
  code: string;
  nativeName: string;
  englishName: string;
  regionHint: string;
  regionGroup: RegionGroup;
  script: string;
  locale: string;
  dir: 'ltr' | 'rtl';
  providerCode?: string;
  isCustomResolved?: boolean;
  coverage?: LanguageCoverage;
}

const RTL_LANGUAGE_SUBTAGS = new Set([
  'ar',
  'arc',
  'azb',
  'ckb',
  'dv',
  'fa',
  'glk',
  'he',
  'iw',
  'ks',
  'ku-arab',
  'lrc',
  'ms-arab',
  'mzn',
  'nqo',
  'pa-arab',
  'pnb',
  'prs',
  'ps',
  'sd',
  'sdh',
  'syr',
  'ug',
  'ur',
  'yi',
]);

const RTL_SCRIPTS = new Set(['Arab', 'Hebr', 'Syrc', 'Thaa', 'Nkoo', 'Adlm', 'Tfng']);

export const WORLDWIDE_LANGUAGES: LanguageOption[] = [
  // Global / Major & Bundled 15 first for ergonomic browsing, followed by comprehensive worldwide registry
  { code: 'en', nativeName: 'English', englishName: 'English', regionHint: 'Global', regionGroup: 'Global', script: 'Latin', locale: 'en-US', dir: 'ltr' },
  { code: 'ne', nativeName: 'नेपाली', englishName: 'Nepali', regionHint: 'Nepal', regionGroup: 'Asia & Pacific', script: 'Devanagari', locale: 'ne-NP', dir: 'ltr' },
  { code: 'ja', nativeName: '日本語', englishName: 'Japanese', regionHint: 'Japan', regionGroup: 'Asia & Pacific', script: 'Japanese', locale: 'ja-JP', dir: 'ltr' },
  { code: 'ko', nativeName: '한국어', englishName: 'Korean', regionHint: 'South Korea', regionGroup: 'Asia & Pacific', script: 'Hangul', locale: 'ko-KR', dir: 'ltr' },
  { code: 'th', nativeName: 'ภาษาไทย', englishName: 'Thai', regionHint: 'Thailand', regionGroup: 'Asia & Pacific', script: 'Thai', locale: 'th-TH', dir: 'ltr' },
  { code: 'zh-CN', nativeName: '简体中文', englishName: 'Chinese (Simplified)', regionHint: 'China / Singapore', regionGroup: 'Asia & Pacific', script: 'Han (Simplified)', locale: 'zh-CN', dir: 'ltr' },
  { code: 'zh-TW', nativeName: '繁體中文', englishName: 'Chinese (Traditional)', regionHint: 'Taiwan / Hong Kong', regionGroup: 'Asia & Pacific', script: 'Han (Traditional)', locale: 'zh-TW', dir: 'ltr' },
  { code: 'fr', nativeName: 'Français', englishName: 'French', regionHint: 'France / Francophonie', regionGroup: 'Europe', script: 'Latin', locale: 'fr-FR', dir: 'ltr' },
  { code: 'de', nativeName: 'Deutsch', englishName: 'German', regionHint: 'Germany / DACH', regionGroup: 'Europe', script: 'Latin', locale: 'de-DE', dir: 'ltr' },
  { code: 'es', nativeName: 'Español', englishName: 'Spanish', regionHint: 'Spain / Latin America', regionGroup: 'Europe', script: 'Latin', locale: 'es-ES', dir: 'ltr' },
  { code: 'it', nativeName: 'Italiano', englishName: 'Italian', regionHint: 'Italy', regionGroup: 'Europe', script: 'Latin', locale: 'it-IT', dir: 'ltr' },
  { code: 'ar', nativeName: 'العربية', englishName: 'Arabic', regionHint: 'Middle East & N. Africa', regionGroup: 'Middle East & Africa', script: 'Arabic', locale: 'ar-SA', dir: 'rtl' },
  { code: 'hi', nativeName: 'हिन्दी', englishName: 'Hindi', regionHint: 'India', regionGroup: 'Asia & Pacific', script: 'Devanagari', locale: 'hi-IN', dir: 'ltr' },
  { code: 'id', nativeName: 'Bahasa Indonesia', englishName: 'Indonesian', regionHint: 'Indonesia', regionGroup: 'Asia & Pacific', script: 'Latin', locale: 'id-ID', dir: 'ltr' },
  { code: 'pt', nativeName: 'Português', englishName: 'Portuguese', regionHint: 'Portugal / Lusophonie', regionGroup: 'Europe', script: 'Latin', locale: 'pt-PT', dir: 'ltr' },

  // Regional & Multi-Script Variants of Major World Languages
  { code: 'en-US', nativeName: 'English (US)', englishName: 'English (United States)', regionHint: 'United States', regionGroup: 'Americas', script: 'Latin', locale: 'en-US', dir: 'ltr' },
  { code: 'en-GB', nativeName: 'English (UK)', englishName: 'English (United Kingdom)', regionHint: 'United Kingdom', regionGroup: 'Europe', script: 'Latin', locale: 'en-GB', dir: 'ltr' },
  { code: 'en-AU', nativeName: 'English (Australia)', englishName: 'English (Australia)', regionHint: 'Australia', regionGroup: 'Asia & Pacific', script: 'Latin', locale: 'en-AU', dir: 'ltr' },
  { code: 'en-IN', nativeName: 'English (India)', englishName: 'English (India)', regionHint: 'India', regionGroup: 'Asia & Pacific', script: 'Latin', locale: 'en-IN', dir: 'ltr' },
  { code: 'pt-BR', nativeName: 'Português (Brasil)', englishName: 'Portuguese (Brazil)', regionHint: 'Brazil', regionGroup: 'Americas', script: 'Latin', locale: 'pt-BR', dir: 'ltr', providerCode: 'pt' },
  { code: 'pt-PT', nativeName: 'Português (Portugal)', englishName: 'Portuguese (Portugal)', regionHint: 'Portugal', regionGroup: 'Europe', script: 'Latin', locale: 'pt-PT', dir: 'ltr', providerCode: 'pt' },
  { code: 'es-MX', nativeName: 'Español (México)', englishName: 'Spanish (Mexico)', regionHint: 'Mexico', regionGroup: 'Americas', script: 'Latin', locale: 'es-MX', dir: 'ltr', providerCode: 'es' },
  { code: 'es-419', nativeName: 'Español (Latinoamérica)', englishName: 'Spanish (Latin America)', regionHint: 'Latin America', regionGroup: 'Americas', script: 'Latin', locale: 'es-419', dir: 'ltr', providerCode: 'es' },
  { code: 'es-AR', nativeName: 'Español (Argentina)', englishName: 'Spanish (Argentina)', regionHint: 'Argentina', regionGroup: 'Americas', script: 'Latin', locale: 'es-AR', dir: 'ltr', providerCode: 'es' },
  { code: 'fr-CA', nativeName: 'Français (Canada)', englishName: 'French (Canada)', regionHint: 'Canada', regionGroup: 'Americas', script: 'Latin', locale: 'fr-CA', dir: 'ltr', providerCode: 'fr' },
  { code: 'de-AT', nativeName: 'Deutsch (Österreich)', englishName: 'German (Austria)', regionHint: 'Austria', regionGroup: 'Europe', script: 'Latin', locale: 'de-AT', dir: 'ltr', providerCode: 'de' },
  { code: 'de-CH', nativeName: 'Deutsch (Schweiz)', englishName: 'German (Switzerland)', regionHint: 'Switzerland', regionGroup: 'Europe', script: 'Latin', locale: 'de-CH', dir: 'ltr', providerCode: 'de' },
  { code: 'zh-HK', nativeName: '繁體中文（香港）', englishName: 'Chinese (Hong Kong)', regionHint: 'Hong Kong', regionGroup: 'Asia & Pacific', script: 'Han (Traditional)', locale: 'zh-HK', dir: 'ltr', providerCode: 'zh-TW' },
  { code: 'yue', nativeName: '粵語', englishName: 'Cantonese', regionHint: 'Hong Kong / Guangdong', regionGroup: 'Asia & Pacific', script: 'Han (Traditional)', locale: 'yue-HK', dir: 'ltr', providerCode: 'zh-TW' },
  { code: 'ar-SA', nativeName: 'العربية (السعودية)', englishName: 'Arabic (Saudi Arabia)', regionHint: 'Saudi Arabia', regionGroup: 'Middle East & Africa', script: 'Arabic', locale: 'ar-SA', dir: 'rtl', providerCode: 'ar' },
  { code: 'ar-EG', nativeName: 'العربية (مصر)', englishName: 'Arabic (Egypt)', regionHint: 'Egypt', regionGroup: 'Middle East & Africa', script: 'Arabic', locale: 'ar-EG', dir: 'rtl', providerCode: 'ar' },
  { code: 'ar-MA', nativeName: 'العربية (المغرب)', englishName: 'Arabic (Morocco)', regionHint: 'Morocco', regionGroup: 'Middle East & Africa', script: 'Arabic', locale: 'ar-MA', dir: 'rtl', providerCode: 'ar' },
  { code: 'ar-AE', nativeName: 'العربية (الإمارات)', englishName: 'Arabic (UAE)', regionHint: 'United Arab Emirates', regionGroup: 'Middle East & Africa', script: 'Arabic', locale: 'ar-AE', dir: 'rtl', providerCode: 'ar' },

  // South Asia
  { code: 'bn', nativeName: 'বাংলা', englishName: 'Bengali', regionHint: 'Bangladesh / India', regionGroup: 'Asia & Pacific', script: 'Bengali', locale: 'bn-BD', dir: 'ltr' },
  { code: 'ur', nativeName: 'اردو', englishName: 'Urdu', regionHint: 'Pakistan / India', regionGroup: 'Asia & Pacific', script: 'Arabic', locale: 'ur-PK', dir: 'rtl' },
  { code: 'pa', nativeName: 'ਪੰਜਾਬੀ', englishName: 'Punjabi (Gurmukhi)', regionHint: 'India', regionGroup: 'Asia & Pacific', script: 'Gurmukhi', locale: 'pa-IN', dir: 'ltr' },
  { code: 'pa-Arab', nativeName: 'پنجابی (شاہ مکھی)', englishName: 'Punjabi (Shahmukhi)', regionHint: 'Pakistan', regionGroup: 'Asia & Pacific', script: 'Arabic', locale: 'pa-Arab-PK', dir: 'rtl', providerCode: 'pa' },
  { code: 'ta', nativeName: 'தமிழ்', englishName: 'Tamil', regionHint: 'India / Sri Lanka / SG', regionGroup: 'Asia & Pacific', script: 'Tamil', locale: 'ta-IN', dir: 'ltr' },
  { code: 'te', nativeName: 'తెలుగు', englishName: 'Telugu', regionHint: 'India', regionGroup: 'Asia & Pacific', script: 'Telugu', locale: 'te-IN', dir: 'ltr' },
  { code: 'mr', nativeName: 'मराठी', englishName: 'Marathi', regionHint: 'India', regionGroup: 'Asia & Pacific', script: 'Devanagari', locale: 'mr-IN', dir: 'ltr' },
  { code: 'gu', nativeName: 'ગુજરાતી', englishName: 'Gujarati', regionHint: 'India', regionGroup: 'Asia & Pacific', script: 'Gujarati', locale: 'gu-IN', dir: 'ltr' },
  { code: 'kn', nativeName: 'ಕನ್ನಡ', englishName: 'Kannada', regionHint: 'India', regionGroup: 'Asia & Pacific', script: 'Kannada', locale: 'kn-IN', dir: 'ltr' },
  { code: 'ml', nativeName: 'മലയാളം', englishName: 'Malayalam', regionHint: 'India', regionGroup: 'Asia & Pacific', script: 'Malayalam', locale: 'ml-IN', dir: 'ltr' },
  { code: 'or', nativeName: 'ଓଡ଼ିଆ', englishName: 'Odia', regionHint: 'India', regionGroup: 'Asia & Pacific', script: 'Odia', locale: 'or-IN', dir: 'ltr' },
  { code: 'as', nativeName: 'অসমীয়া', englishName: 'Assamese', regionHint: 'India', regionGroup: 'Asia & Pacific', script: 'Bengali', locale: 'as-IN', dir: 'ltr' },
  { code: 'mai', nativeName: 'मैथिली', englishName: 'Maithili', regionHint: 'Nepal / India', regionGroup: 'Asia & Pacific', script: 'Devanagari', locale: 'mai-IN', dir: 'ltr' },
  { code: 'bho', nativeName: 'भोजपुरी', englishName: 'Bhojpuri', regionHint: 'India / Nepal', regionGroup: 'Asia & Pacific', script: 'Devanagari', locale: 'bho-IN', dir: 'ltr' },
  { code: 'sa', nativeName: 'संस्कृतम्', englishName: 'Sanskrit', regionHint: 'India', regionGroup: 'Asia & Pacific', script: 'Devanagari', locale: 'sa-IN', dir: 'ltr' },
  { code: 'sd', nativeName: 'سنڌي', englishName: 'Sindhi', regionHint: 'Pakistan / India', regionGroup: 'Asia & Pacific', script: 'Arabic', locale: 'sd-PK', dir: 'rtl' },
  { code: 'ks', nativeName: 'کٲشُر', englishName: 'Kashmiri', regionHint: 'Kashmir', regionGroup: 'Asia & Pacific', script: 'Arabic', locale: 'ks-IN', dir: 'rtl' },
  { code: 'si', nativeName: 'සිංහල', englishName: 'Sinhala', regionHint: 'Sri Lanka', regionGroup: 'Asia & Pacific', script: 'Sinhala', locale: 'si-LK', dir: 'ltr' },
  { code: 'dv', nativeName: 'ދިވެހි', englishName: 'Dhivehi', regionHint: 'Maldives', regionGroup: 'Asia & Pacific', script: 'Thaana', locale: 'dv-MV', dir: 'rtl' },
  { code: 'bo', nativeName: 'བོད་སྐད་', englishName: 'Tibetan', regionHint: 'Tibet / Himalayas', regionGroup: 'Asia & Pacific', script: 'Tibetan', locale: 'bo-CN', dir: 'ltr' },
  { code: 'dz', nativeName: 'རྫོང་ཁ', englishName: 'Dzongkha', regionHint: 'Bhutan', regionGroup: 'Asia & Pacific', script: 'Tibetan', locale: 'dz-BT', dir: 'ltr' },

  // Southeast Asia, East Asia, Central Asia & Pacific
  { code: 'vi', nativeName: 'Tiếng Việt', englishName: 'Vietnamese', regionHint: 'Vietnam', regionGroup: 'Asia & Pacific', script: 'Latin', locale: 'vi-VN', dir: 'ltr' },
  { code: 'ms', nativeName: 'Bahasa Melayu', englishName: 'Malay', regionHint: 'Malaysia / Brunei', regionGroup: 'Asia & Pacific', script: 'Latin', locale: 'ms-MY', dir: 'ltr' },
  { code: 'ms-Arab', nativeName: 'بهاس ملايو (جاوي)', englishName: 'Malay (Jawi)', regionHint: 'Brunei / Malaysia', regionGroup: 'Asia & Pacific', script: 'Arabic', locale: 'ms-Arab-MY', dir: 'rtl', providerCode: 'ms' },
  { code: 'fil', nativeName: 'Filipino', englishName: 'Filipino (Tagalog)', regionHint: 'Philippines', regionGroup: 'Asia & Pacific', script: 'Latin', locale: 'fil-PH', dir: 'ltr', providerCode: 'tl' },
  { code: 'ceb', nativeName: 'Bisaya / Sinugbuanon', englishName: 'Cebuano', regionHint: 'Philippines', regionGroup: 'Asia & Pacific', script: 'Latin', locale: 'ceb-PH', dir: 'ltr' },
  { code: 'ilo', nativeName: 'Ilokano', englishName: 'Ilocano', regionHint: 'Philippines', regionGroup: 'Asia & Pacific', script: 'Latin', locale: 'ilo-PH', dir: 'ltr' },
  { code: 'jv', nativeName: 'Basa Jawa', englishName: 'Javanese', regionHint: 'Indonesia', regionGroup: 'Asia & Pacific', script: 'Latin', locale: 'jv-ID', dir: 'ltr' },
  { code: 'su', nativeName: 'Basa Sunda', englishName: 'Sundanese', regionHint: 'Indonesia', regionGroup: 'Asia & Pacific', script: 'Latin', locale: 'su-ID', dir: 'ltr' },
  { code: 'my', nativeName: 'မြန်မာဘာသာ', englishName: 'Burmese', regionHint: 'Myanmar', regionGroup: 'Asia & Pacific', script: 'Myanmar', locale: 'my-MM', dir: 'ltr' },
  { code: 'km', nativeName: 'ភាសាខ្មែរ', englishName: 'Khmer', regionHint: 'Cambodia', regionGroup: 'Asia & Pacific', script: 'Khmer', locale: 'km-KH', dir: 'ltr' },
  { code: 'lo', nativeName: 'ພາສາລາວ', englishName: 'Lao', regionHint: 'Laos', regionGroup: 'Asia & Pacific', script: 'Lao', locale: 'lo-LA', dir: 'ltr' },
  { code: 'hmn', nativeName: 'Hmoob', englishName: 'Hmong', regionHint: 'Southeast Asia', regionGroup: 'Asia & Pacific', script: 'Latin', locale: 'hmn', dir: 'ltr' },
  { code: 'mn', nativeName: 'Монгол', englishName: 'Mongolian', regionHint: 'Mongolia', regionGroup: 'Asia & Pacific', script: 'Cyrillic', locale: 'mn-MN', dir: 'ltr' },
  { code: 'kk', nativeName: 'Қазақ тілі', englishName: 'Kazakh', regionHint: 'Kazakhstan', regionGroup: 'Asia & Pacific', script: 'Cyrillic', locale: 'kk-KZ', dir: 'ltr' },
  { code: 'uz', nativeName: 'Oʻzbekcha', englishName: 'Uzbek (Latin)', regionHint: 'Uzbekistan', regionGroup: 'Asia & Pacific', script: 'Latin', locale: 'uz-Latn-UZ', dir: 'ltr' },
  { code: 'uz-Cyrl', nativeName: 'Ўзбекча', englishName: 'Uzbek (Cyrillic)', regionHint: 'Uzbekistan', regionGroup: 'Asia & Pacific', script: 'Cyrillic', locale: 'uz-Cyrl-UZ', dir: 'ltr', providerCode: 'uz' },
  { code: 'ky', nativeName: 'Кыргызча', englishName: 'Kyrgyz', regionHint: 'Kyrgyzstan', regionGroup: 'Asia & Pacific', script: 'Cyrillic', locale: 'ky-KG', dir: 'ltr' },
  { code: 'tg', nativeName: 'Тоҷикӣ', englishName: 'Tajik', regionHint: 'Tajikistan', regionGroup: 'Asia & Pacific', script: 'Cyrillic', locale: 'tg-TJ', dir: 'ltr' },
  { code: 'tk', nativeName: 'Türkmençe', englishName: 'Turkmen', regionHint: 'Turkmenistan', regionGroup: 'Asia & Pacific', script: 'Latin', locale: 'tk-TM', dir: 'ltr' },
  { code: 'ug', nativeName: 'ئۇيغۇرچە', englishName: 'Uyghur', regionHint: 'Central Asia', regionGroup: 'Asia & Pacific', script: 'Arabic', locale: 'ug-CN', dir: 'rtl' },
  { code: 'mi', nativeName: 'Te Reo Māori', englishName: 'Māori', regionHint: 'New Zealand', regionGroup: 'Asia & Pacific', script: 'Latin', locale: 'mi-NZ', dir: 'ltr' },
  { code: 'sm', nativeName: 'Gagana Sāmoa', englishName: 'Samoan', regionHint: 'Samoa', regionGroup: 'Asia & Pacific', script: 'Latin', locale: 'sm-WS', dir: 'ltr' },
  { code: 'to', nativeName: 'Lea faka-Tonga', englishName: 'Tongan', regionHint: 'Tonga', regionGroup: 'Asia & Pacific', script: 'Latin', locale: 'to-TO', dir: 'ltr' },
  { code: 'fj', nativeName: 'Na Vosa Vakaviti', englishName: 'Fijian', regionHint: 'Fiji', regionGroup: 'Asia & Pacific', script: 'Latin', locale: 'fj-FJ', dir: 'ltr' },
  { code: 'haw', nativeName: 'ʻŌlelo Hawaiʻi', englishName: 'Hawaiian', regionHint: 'Hawaii', regionGroup: 'Asia & Pacific', script: 'Latin', locale: 'haw-US', dir: 'ltr' },

  // Middle East, West Asia & Caucasus
  { code: 'fa', nativeName: 'فارسی', englishName: 'Persian (Farsi)', regionHint: 'Iran', regionGroup: 'Middle East & Africa', script: 'Arabic', locale: 'fa-IR', dir: 'rtl' },
  { code: 'prs', nativeName: 'دری', englishName: 'Dari', regionHint: 'Afghanistan', regionGroup: 'Middle East & Africa', script: 'Arabic', locale: 'prs-AF', dir: 'rtl', providerCode: 'fa' },
  { code: 'ps', nativeName: 'پښتو', englishName: 'Pashto', regionHint: 'Afghanistan / Pakistan', regionGroup: 'Middle East & Africa', script: 'Arabic', locale: 'ps-AF', dir: 'rtl' },
  { code: 'he', nativeName: 'עברית', englishName: 'Hebrew', regionHint: 'Israel', regionGroup: 'Middle East & Africa', script: 'Hebrew', locale: 'he-IL', dir: 'rtl' },
  { code: 'tr', nativeName: 'Türkçe', englishName: 'Turkish', regionHint: 'Türkiye', regionGroup: 'Middle East & Africa', script: 'Latin', locale: 'tr-TR', dir: 'ltr' },
  { code: 'ku', nativeName: 'Kurdî (Kurmancî)', englishName: 'Kurdish (Kurmanji)', regionHint: 'Kurdistan / Middle East', regionGroup: 'Middle East & Africa', script: 'Latin', locale: 'ku-TR', dir: 'ltr' },
  { code: 'ckb', nativeName: 'کوردیی ناوەندی (سۆرانی)', englishName: 'Kurdish (Sorani)', regionHint: 'Iraq / Iran', regionGroup: 'Middle East & Africa', script: 'Arabic', locale: 'ckb-IQ', dir: 'rtl' },
  { code: 'az', nativeName: 'Azərbaycanca', englishName: 'Azerbaijani', regionHint: 'Azerbaijan', regionGroup: 'Middle East & Africa', script: 'Latin', locale: 'az-Latn-AZ', dir: 'ltr' },
  { code: 'hy', nativeName: 'Հայերեն', englishName: 'Armenian', regionHint: 'Armenia', regionGroup: 'Middle East & Africa', script: 'Armenian', locale: 'hy-AM', dir: 'ltr' },
  { code: 'ka', nativeName: 'ქართული', englishName: 'Georgian', regionHint: 'Georgia', regionGroup: 'Middle East & Africa', script: 'Georgian', locale: 'ka-GE', dir: 'ltr' },

  // Europe
  { code: 'nl', nativeName: 'Nederlands', englishName: 'Dutch', regionHint: 'Netherlands / Belgium', regionGroup: 'Europe', script: 'Latin', locale: 'nl-NL', dir: 'ltr' },
  { code: 'nl-BE', nativeName: 'Nederlands (België)', englishName: 'Dutch (Flemish)', regionHint: 'Belgium', regionGroup: 'Europe', script: 'Latin', locale: 'nl-BE', dir: 'ltr', providerCode: 'nl' },
  { code: 'pl', nativeName: 'Polski', englishName: 'Polish', regionHint: 'Poland', regionGroup: 'Europe', script: 'Latin', locale: 'pl-PL', dir: 'ltr' },
  { code: 'ru', nativeName: 'Русский', englishName: 'Russian', regionHint: 'Russia / Eastern Europe', regionGroup: 'Europe', script: 'Cyrillic', locale: 'ru-RU', dir: 'ltr' },
  { code: 'uk', nativeName: 'Українська', englishName: 'Ukrainian', regionHint: 'Ukraine', regionGroup: 'Europe', script: 'Cyrillic', locale: 'uk-UA', dir: 'ltr' },
  { code: 'be', nativeName: 'Беларуская', englishName: 'Belarusian', regionHint: 'Belarus', regionGroup: 'Europe', script: 'Cyrillic', locale: 'be-BY', dir: 'ltr' },
  { code: 'cs', nativeName: 'Čeština', englishName: 'Czech', regionHint: 'Czechia', regionGroup: 'Europe', script: 'Latin', locale: 'cs-CZ', dir: 'ltr' },
  { code: 'sk', nativeName: 'Slovenčina', englishName: 'Slovak', regionHint: 'Slovakia', regionGroup: 'Europe', script: 'Latin', locale: 'sk-SK', dir: 'ltr' },
  { code: 'hu', nativeName: 'Magyar', englishName: 'Hungarian', regionHint: 'Hungary', regionGroup: 'Europe', script: 'Latin', locale: 'hu-HU', dir: 'ltr' },
  { code: 'ro', nativeName: 'Română', englishName: 'Romanian', regionHint: 'Romania / Moldova', regionGroup: 'Europe', script: 'Latin', locale: 'ro-RO', dir: 'ltr' },
  { code: 'bg', nativeName: 'Български', englishName: 'Bulgarian', regionHint: 'Bulgaria', regionGroup: 'Europe', script: 'Cyrillic', locale: 'bg-BG', dir: 'ltr' },
  { code: 'sr', nativeName: 'Српски', englishName: 'Serbian', regionHint: 'Serbia', regionGroup: 'Europe', script: 'Cyrillic', locale: 'sr-RS', dir: 'ltr' },
  { code: 'sr-Cyrl', nativeName: 'Српски (ћирилица)', englishName: 'Serbian (Cyrillic)', regionHint: 'Serbia', regionGroup: 'Europe', script: 'Cyrillic', locale: 'sr-Cyrl-RS', dir: 'ltr', providerCode: 'sr' },
  { code: 'sr-Latn', nativeName: 'Srpski (latinica)', englishName: 'Serbian (Latin)', regionHint: 'Serbia / Montenegro', regionGroup: 'Europe', script: 'Latin', locale: 'sr-Latn-RS', dir: 'ltr', providerCode: 'sr' },
  { code: 'hr', nativeName: 'Hrvatski', englishName: 'Croatian', regionHint: 'Croatia', regionGroup: 'Europe', script: 'Latin', locale: 'hr-HR', dir: 'ltr' },
  { code: 'bs', nativeName: 'Bosanski', englishName: 'Bosnian', regionHint: 'Bosnia & Herzegovina', regionGroup: 'Europe', script: 'Latin', locale: 'bs-BA', dir: 'ltr' },
  { code: 'sl', nativeName: 'Slovenščina', englishName: 'Slovenian', regionHint: 'Slovenia', regionGroup: 'Europe', script: 'Latin', locale: 'sl-SI', dir: 'ltr' },
  { code: 'mk', nativeName: 'Македонски', englishName: 'Macedonian', regionHint: 'North Macedonia', regionGroup: 'Europe', script: 'Cyrillic', locale: 'mk-MK', dir: 'ltr' },
  { code: 'sq', nativeName: 'Shqip', englishName: 'Albanian', regionHint: 'Albania / Kosovo', regionGroup: 'Europe', script: 'Latin', locale: 'sq-AL', dir: 'ltr' },
  { code: 'el', nativeName: 'Ελληνικά', englishName: 'Greek', regionHint: 'Greece / Cyprus', regionGroup: 'Europe', script: 'Greek', locale: 'el-GR', dir: 'ltr' },
  { code: 'sv', nativeName: 'Svenska', englishName: 'Swedish', regionHint: 'Sweden', regionGroup: 'Europe', script: 'Latin', locale: 'sv-SE', dir: 'ltr' },
  { code: 'no', nativeName: 'Norsk', englishName: 'Norwegian', regionHint: 'Norway', regionGroup: 'Europe', script: 'Latin', locale: 'nb-NO', dir: 'ltr' },
  { code: 'nb', nativeName: 'Norsk bokmål', englishName: 'Norwegian Bokmål', regionHint: 'Norway', regionGroup: 'Europe', script: 'Latin', locale: 'nb-NO', dir: 'ltr', providerCode: 'no' },
  { code: 'nn', nativeName: 'Norsk nynorsk', englishName: 'Norwegian Nynorsk', regionHint: 'Norway', regionGroup: 'Europe', script: 'Latin', locale: 'nn-NO', dir: 'ltr', providerCode: 'no' },
  { code: 'da', nativeName: 'Dansk', englishName: 'Danish', regionHint: 'Denmark', regionGroup: 'Europe', script: 'Latin', locale: 'da-DK', dir: 'ltr' },
  { code: 'fi', nativeName: 'Suomi', englishName: 'Finnish', regionHint: 'Finland', regionGroup: 'Europe', script: 'Latin', locale: 'fi-FI', dir: 'ltr' },
  { code: 'is', nativeName: 'Íslenska', englishName: 'Icelandic', regionHint: 'Iceland', regionGroup: 'Europe', script: 'Latin', locale: 'is-IS', dir: 'ltr' },
  { code: 'et', nativeName: 'Eesti', englishName: 'Estonian', regionHint: 'Estonia', regionGroup: 'Europe', script: 'Latin', locale: 'et-EE', dir: 'ltr' },
  { code: 'lv', nativeName: 'Latviešu', englishName: 'Latvian', regionHint: 'Latvia', regionGroup: 'Europe', script: 'Latin', locale: 'lv-LV', dir: 'ltr' },
  { code: 'lt', nativeName: 'Lietuvių', englishName: 'Lithuanian', regionHint: 'Lithuania', regionGroup: 'Europe', script: 'Latin', locale: 'lt-LT', dir: 'ltr' },
  { code: 'ga', nativeName: 'Gaeilge', englishName: 'Irish', regionHint: 'Ireland', regionGroup: 'Europe', script: 'Latin', locale: 'ga-IE', dir: 'ltr' },
  { code: 'cy', nativeName: 'Cymraeg', englishName: 'Welsh', regionHint: 'Wales (UK)', regionGroup: 'Europe', script: 'Latin', locale: 'cy-GB', dir: 'ltr' },
  { code: 'gd', nativeName: 'Gàidhlig', englishName: 'Scottish Gaelic', regionHint: 'Scotland (UK)', regionGroup: 'Europe', script: 'Latin', locale: 'gd-GB', dir: 'ltr' },
  { code: 'eu', nativeName: 'Euskara', englishName: 'Basque', regionHint: 'Basque Country', regionGroup: 'Europe', script: 'Latin', locale: 'eu-ES', dir: 'ltr' },
  { code: 'ca', nativeName: 'Català', englishName: 'Catalan', regionHint: 'Catalonia / Andorra', regionGroup: 'Europe', script: 'Latin', locale: 'ca-ES', dir: 'ltr' },
  { code: 'gl', nativeName: 'Galego', englishName: 'Galician', regionHint: 'Galicia (Spain)', regionGroup: 'Europe', script: 'Latin', locale: 'gl-ES', dir: 'ltr' },
  { code: 'mt', nativeName: 'Malti', englishName: 'Maltese', regionHint: 'Malta', regionGroup: 'Europe', script: 'Latin', locale: 'mt-MT', dir: 'ltr' },
  { code: 'lb', nativeName: 'Lëtzebuergesch', englishName: 'Luxembourgish', regionHint: 'Luxembourg', regionGroup: 'Europe', script: 'Latin', locale: 'lb-LU', dir: 'ltr' },
  { code: 'fy', nativeName: 'Frysk', englishName: 'Western Frisian', regionHint: 'Netherlands', regionGroup: 'Europe', script: 'Latin', locale: 'fy-NL', dir: 'ltr' },
  { code: 'co', nativeName: 'Corsu', englishName: 'Corsican', regionHint: 'Corsica (France)', regionGroup: 'Europe', script: 'Latin', locale: 'co-FR', dir: 'ltr' },
  { code: 'yi', nativeName: 'ייִדיש', englishName: 'Yiddish', regionHint: 'Eastern Europe / Global', regionGroup: 'Europe', script: 'Hebrew', locale: 'yi', dir: 'rtl' },

  // Africa
  { code: 'sw', nativeName: 'Kiswahili', englishName: 'Swahili', regionHint: 'East Africa', regionGroup: 'Middle East & Africa', script: 'Latin', locale: 'sw-KE', dir: 'ltr' },
  { code: 'am', nativeName: 'አማርኛ', englishName: 'Amharic', regionHint: 'Ethiopia', regionGroup: 'Middle East & Africa', script: 'Ethiopic', locale: 'am-ET', dir: 'ltr' },
  { code: 'ti', nativeName: 'ትግርኛ', englishName: 'Tigrinya', regionHint: 'Eritrea / Ethiopia', regionGroup: 'Middle East & Africa', script: 'Ethiopic', locale: 'ti-ER', dir: 'ltr' },
  { code: 'om', nativeName: 'Oromoo', englishName: 'Oromo', regionHint: 'Ethiopia / Kenya', regionGroup: 'Middle East & Africa', script: 'Latin', locale: 'om-ET', dir: 'ltr' },
  { code: 'so', nativeName: 'Soomaali', englishName: 'Somali', regionHint: 'Somalia / Horn of Africa', regionGroup: 'Middle East & Africa', script: 'Latin', locale: 'so-SO', dir: 'ltr' },
  { code: 'yo', nativeName: 'Èdè Yorùbá', englishName: 'Yoruba', regionHint: 'Nigeria / Benin', regionGroup: 'Middle East & Africa', script: 'Latin', locale: 'yo-NG', dir: 'ltr' },
  { code: 'ig', nativeName: 'Igbo', englishName: 'Igbo', regionHint: 'Nigeria', regionGroup: 'Middle East & Africa', script: 'Latin', locale: 'ig-NG', dir: 'ltr' },
  { code: 'ha', nativeName: 'Hausa', englishName: 'Hausa', regionHint: 'Nigeria / Niger', regionGroup: 'Middle East & Africa', script: 'Latin', locale: 'ha-NG', dir: 'ltr' },
  { code: 'zu', nativeName: 'isiZulu', englishName: 'Zulu', regionHint: 'South Africa', regionGroup: 'Middle East & Africa', script: 'Latin', locale: 'zu-ZA', dir: 'ltr' },
  { code: 'xh', nativeName: 'isiXhosa', englishName: 'Xhosa', regionHint: 'South Africa', regionGroup: 'Middle East & Africa', script: 'Latin', locale: 'xh-ZA', dir: 'ltr' },
  { code: 'af', nativeName: 'Afrikaans', englishName: 'Afrikaans', regionHint: 'South Africa / Namibia', regionGroup: 'Middle East & Africa', script: 'Latin', locale: 'af-ZA', dir: 'ltr' },
  { code: 'st', nativeName: 'Sesotho', englishName: 'Sesotho', regionHint: 'Lesotho / South Africa', regionGroup: 'Middle East & Africa', script: 'Latin', locale: 'st-ZA', dir: 'ltr' },
  { code: 'sn', nativeName: 'chiShona', englishName: 'Shona', regionHint: 'Zimbabwe', regionGroup: 'Middle East & Africa', script: 'Latin', locale: 'sn-ZW', dir: 'ltr' },
  { code: 'ny', nativeName: 'Chichewa', englishName: 'Chichewa (Nyanja)', regionHint: 'Malawi / Zambia', regionGroup: 'Middle East & Africa', script: 'Latin', locale: 'ny-MW', dir: 'ltr' },
  { code: 'rw', nativeName: 'Ikinyarwanda', englishName: 'Kinyarwanda', regionHint: 'Rwanda', regionGroup: 'Middle East & Africa', script: 'Latin', locale: 'rw-RW', dir: 'ltr' },
  { code: 'lg', nativeName: 'Luganda', englishName: 'Luganda', regionHint: 'Uganda', regionGroup: 'Middle East & Africa', script: 'Latin', locale: 'lg-UG', dir: 'ltr' },
  { code: 'mg', nativeName: 'Malagasy', englishName: 'Malagasy', regionHint: 'Madagascar', regionGroup: 'Middle East & Africa', script: 'Latin', locale: 'mg-MG', dir: 'ltr' },
  { code: 'wo', nativeName: 'Wolof', englishName: 'Wolof', regionHint: 'Senegal / Gambia', regionGroup: 'Middle East & Africa', script: 'Latin', locale: 'wo-SN', dir: 'ltr' },
  { code: 'ln', nativeName: 'Lingála', englishName: 'Lingala', regionHint: 'DR Congo / Congo', regionGroup: 'Middle East & Africa', script: 'Latin', locale: 'ln-CD', dir: 'ltr' },
  { code: 'ak', nativeName: 'Twi / Akan', englishName: 'Twi (Akan)', regionHint: 'Ghana', regionGroup: 'Middle East & Africa', script: 'Latin', locale: 'ak-GH', dir: 'ltr' },
  { code: 'ee', nativeName: 'Eʋegbe', englishName: 'Ewe', regionHint: 'Ghana / Togo', regionGroup: 'Middle East & Africa', script: 'Latin', locale: 'ee-GH', dir: 'ltr' },
  { code: 'bm', nativeName: 'Bamanankan', englishName: 'Bambara', regionHint: 'Mali', regionGroup: 'Middle East & Africa', script: 'Latin', locale: 'bm-ML', dir: 'ltr' },
  { code: 'ts', nativeName: 'Xitsonga', englishName: 'Tsonga', regionHint: 'South Africa / Mozambique', regionGroup: 'Middle East & Africa', script: 'Latin', locale: 'ts-ZA', dir: 'ltr' },

  // Americas & Indigenous
  { code: 'ht', nativeName: 'Kreyòl Ayisyen', englishName: 'Haitian Creole', regionHint: 'Haiti', regionGroup: 'Americas', script: 'Latin', locale: 'ht-HT', dir: 'ltr' },
  { code: 'qu', nativeName: 'Runasimi', englishName: 'Quechua', regionHint: 'Peru / Bolivia / Ecuador', regionGroup: 'Americas', script: 'Latin', locale: 'qu-PE', dir: 'ltr' },
  { code: 'gn', nativeName: "Avañe'ẽ", englishName: 'Guarani', regionHint: 'Paraguay', regionGroup: 'Americas', script: 'Latin', locale: 'gn-PY', dir: 'ltr' },
  { code: 'ay', nativeName: 'Aymar aru', englishName: 'Aymara', regionHint: 'Bolivia / Peru', regionGroup: 'Americas', script: 'Latin', locale: 'ay-BO', dir: 'ltr' },
  { code: 'kl', nativeName: 'Kalaallisut', englishName: 'Greenlandic', regionHint: 'Greenland', regionGroup: 'Americas', script: 'Latin', locale: 'kl-GL', dir: 'ltr' },
  { code: 'chr', nativeName: 'ᏣᎳᎩ', englishName: 'Cherokee', regionHint: 'North America', regionGroup: 'Americas', script: 'Cherokee', locale: 'chr-US', dir: 'ltr' },

  // Additional Global / Auxiliary
  { code: 'eo', nativeName: 'Esperanto', englishName: 'Esperanto', regionHint: 'International', regionGroup: 'Global', script: 'Latin', locale: 'eo', dir: 'ltr' },
  { code: 'la', nativeName: 'Latina', englishName: 'Latin', regionHint: 'Classical', regionGroup: 'Global', script: 'Latin', locale: 'la', dir: 'ltr' },
];

export const REGISTRY_BY_LOWER = new Map<string, LanguageOption>(
  WORLDWIDE_LANGUAGES.map((entry) => [entry.code.toLowerCase(), entry])
);

const ALIAS_MAP: Record<string, string> = {
  jp: 'ja',
  kr: 'ko',
  zh: 'zh-CN',
  'zh-hans': 'zh-CN',
  'zh-sg': 'zh-CN',
  'zh-cn': 'zh-CN',
  'zh-hant': 'zh-TW',
  'zh-tw': 'zh-TW',
  'zh-mo': 'zh-TW',
  iw: 'he',
  in: 'id',
  jw: 'jv',
  mo: 'ro',
  tl: 'fil',
  'pa-guru': 'pa',
  'uz-latn': 'uz',
  'az-latn': 'az',
};

// Broad worldwide ISO-3166 country -> primary local language code (for initial fallback only, never overrides explicit user choice)
export const COUNTRY_TO_LANGUAGE: Record<string, string> = {
  NP: 'ne',
  JP: 'ja',
  KR: 'ko',
  TH: 'th',
  CN: 'zh-CN',
  SG: 'zh-CN',
  TW: 'zh-TW',
  HK: 'zh-HK',
  MO: 'zh-TW',
  VN: 'vi',
  ID: 'id',
  MY: 'ms',
  BN: 'ms',
  PH: 'fil',
  MM: 'my',
  KH: 'km',
  LA: 'lo',
  IN: 'hi',
  BD: 'bn',
  PK: 'ur',
  LK: 'si',
  MV: 'dv',
  BT: 'dz',
  MN: 'mn',
  KZ: 'kk',
  UZ: 'uz',
  KG: 'ky',
  TJ: 'tg',
  TM: 'tk',
  AF: 'prs',
  IR: 'fa',
  TR: 'tr',
  IL: 'he',
  AZ: 'az',
  AM: 'hy',
  GE: 'ka',
  SA: 'ar-SA',
  AE: 'ar-AE',
  EG: 'ar-EG',
  MA: 'ar-MA',
  QA: 'ar',
  KW: 'ar',
  OM: 'ar',
  BH: 'ar',
  JO: 'ar',
  LB: 'ar',
  IQ: 'ar',
  TN: 'ar',
  DZ: 'ar',
  FR: 'fr',
  BE: 'nl-BE',
  CH: 'de-CH',
  AT: 'de-AT',
  DE: 'de',
  ES: 'es',
  MX: 'es-MX',
  AR: 'es-AR',
  CO: 'es-419',
  CL: 'es-419',
  PE: 'es-419',
  EC: 'es-419',
  VE: 'es-419',
  UY: 'es-419',
  PY: 'gn',
  BO: 'es-419',
  CR: 'es-419',
  PA: 'es-419',
  DO: 'es-419',
  CU: 'es-419',
  GT: 'es-419',
  HT: 'ht',
  PT: 'pt-PT',
  BR: 'pt-BR',
  IT: 'it',
  NL: 'nl',
  PL: 'pl',
  RU: 'ru',
  UA: 'uk',
  BY: 'be',
  CZ: 'cs',
  SK: 'sk',
  HU: 'hu',
  RO: 'ro',
  MD: 'ro',
  BG: 'bg',
  RS: 'sr',
  HR: 'hr',
  BA: 'bs',
  SI: 'sl',
  MK: 'mk',
  AL: 'sq',
  XK: 'sq',
  GR: 'el',
  CY: 'el',
  SE: 'sv',
  NO: 'no',
  DK: 'da',
  FI: 'fi',
  IS: 'is',
  EE: 'et',
  LV: 'lv',
  LT: 'lt',
  IE: 'en',
  GB: 'en-GB',
  US: 'en-US',
  CA: 'en',
  AU: 'en-AU',
  NZ: 'en',
  LU: 'lb',
  MT: 'mt',
  KE: 'sw',
  TZ: 'sw',
  UG: 'sw',
  ET: 'am',
  ER: 'ti',
  SO: 'so',
  NG: 'en',
  GH: 'en',
  SN: 'fr',
  ZA: 'en',
  RW: 'rw',
  MG: 'mg',
  ZW: 'sn',
  MW: 'ny',
};

const BCP47_LOOSE_RE = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;

export function normalizeWorldwideLanguageCode(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/_/g, '-');
  if (!cleaned || cleaned.length > 35 || !BCP47_LOOSE_RE.test(cleaned)) {
    return null;
  }

  const lower = cleaned.toLowerCase();
  if (ALIAS_MAP[lower]) {
    return ALIAS_MAP[lower];
  }

  const registryHit = REGISTRY_BY_LOWER.get(lower);
  if (registryHit) {
    return registryHit.code;
  }

  try {
    const loc = new Intl.Locale(cleaned);
    const canonical = loc.toString();
    const canonicalLower = canonical.toLowerCase();
    if (ALIAS_MAP[canonicalLower]) return ALIAS_MAP[canonicalLower];
    const hit = REGISTRY_BY_LOWER.get(canonicalLower);
    if (hit) return hit.code;

    // Validate language subtag is recognized by Intl.DisplayNames if available
    if (typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function') {
      const dn = new Intl.DisplayNames(['en'], { type: 'language' });
      const label = dn.of(loc.language);
      if (!label || label.toLowerCase() === loc.language.toLowerCase()) {
        // Fallback check on full tag before rejecting bogus 2-3 letter strings like "xyz"
        const fullLabel = dn.of(canonical);
        if (!fullLabel || fullLabel.toLowerCase() === canonicalLower) {
          return null;
        }
      }
    }
    return canonical;
  } catch {
    return null;
  }
}

function detectRtlFromTag(tag: string, script?: string): boolean {
  const lower = tag.toLowerCase();
  const base = lower.split('-')[0];
  if (RTL_LANGUAGE_SUBTAGS.has(lower) || RTL_LANGUAGE_SUBTAGS.has(base)) return true;
  if (script && RTL_SCRIPTS.has(script)) return true;
  try {
    const loc = new Intl.Locale(tag) as Intl.Locale & { getTextInfo?: () => { direction: string }; textInfo?: { direction: string } };
    const dir = loc.getTextInfo?.()?.direction || loc.textInfo?.direction;
    if (dir === 'rtl') return true;
  } catch {}
  return false;
}

function capitalizeFirst(val: string): string {
  if (!val) return val;
  return val.charAt(0).toUpperCase() + val.slice(1);
}

export function resolveLanguageMeta(rawCode?: string | null): LanguageOption {
  const normalized = normalizeWorldwideLanguageCode(rawCode) || 'en';
  const exact = REGISTRY_BY_LOWER.get(normalized.toLowerCase());
  if (exact) return exact;

  // Dynamic synthesis for any valid BCP 47 tag worldwide (e.g., es-PE, fr-CH, kok, new, sat)
  try {
    const loc = new Intl.Locale(normalized);
    const enLangNames = new Intl.DisplayNames(['en'], { type: 'language' });
    const nativeLangNames = new Intl.DisplayNames([normalized], { type: 'language' });
    const enRegionNames = new Intl.DisplayNames(['en'], { type: 'region' });
    const enScriptNames = new Intl.DisplayNames(['en'], { type: 'script' });

    const englishName = capitalizeFirst(enLangNames.of(normalized) || enLangNames.of(loc.language) || normalized);
    const nativeRaw = nativeLangNames.of(normalized) || nativeLangNames.of(loc.language) || englishName;
    const nativeName = capitalizeFirst(nativeRaw);
    const regionHint = loc.region ? enRegionNames.of(loc.region) || loc.region : 'Regional / Custom';
    const scriptName = loc.script ? enScriptNames.of(loc.script) || loc.script : 'Unicode';
    const isRtl = detectRtlFromTag(normalized, loc.script);

    const baseHit = REGISTRY_BY_LOWER.get(loc.language.toLowerCase());

    return {
      code: normalized,
      nativeName,
      englishName,
      regionHint,
      regionGroup: baseHit?.regionGroup || 'Global',
      script: scriptName,
      locale: normalized,
      dir: isRtl ? 'rtl' : 'ltr',
      providerCode: baseHit?.providerCode || loc.language,
      isCustomResolved: true,
    };
  } catch {
    return WORLDWIDE_LANGUAGES[0];
  }
}

export function getProviderLanguageCode(rawCode?: string | null): string {
  const meta = resolveLanguageMeta(rawCode);
  return meta.providerCode || meta.code;
}

export function flattenTranslationKeys(obj: unknown, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  if (!obj || typeof obj !== 'object') return out;
  for (const [key, val] of Object.entries(obj as Record<string, unknown>)) {
    const nextKey = prefix ? `${prefix}.${key}` : key;
    if (typeof val === 'string') {
      out[nextKey] = val;
    } else if (val && typeof val === 'object' && !Array.isArray(val)) {
      Object.assign(out, flattenTranslationKeys(val, nextKey));
    }
  }
  return out;
}

export function computeLocaleCoverage(
  baseEnglishBundle: Record<string, unknown>,
  targetBundle?: Record<string, unknown> | null,
  inheritedFrom?: string
): LanguageCoverage {
  const baseFlat = flattenTranslationKeys(baseEnglishBundle);
  const allKeys = Object.keys(baseFlat);
  const totalKeys = allKeys.length;

  if (!targetBundle || totalKeys === 0) {
    return {
      translatedKeys: 0,
      totalKeys,
      percent: 0,
      status: 'fallback_only',
      ...(inheritedFrom ? { inheritedFrom } : {}),
    };
  }

  const targetFlat = flattenTranslationKeys(targetBundle);
  let translatedKeys = 0;
  for (const k of allKeys) {
    const val = targetFlat[k];
    if (typeof val === 'string' && val.trim().length > 0) {
      translatedKeys += 1;
    }
  }

  const percent = Math.round((translatedKeys / totalKeys) * 100);
  const status: CoverageStatus =
    translatedKeys >= totalKeys ? 'complete' : translatedKeys > 0 ? 'partial' : 'fallback_only';

  return {
    translatedKeys,
    totalKeys,
    percent,
    status,
    ...(inheritedFrom ? { inheritedFrom } : {}),
  };
}

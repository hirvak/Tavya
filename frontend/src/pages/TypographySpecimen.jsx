import { ArrowRight, Sparkles } from 'lucide-react';
import { CountBadge, Pill } from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import { useTheme } from '../hooks/useTheme';

const THEME_MODES = [
  { id: 'teal-light', label: 'Deep Teal Light', palette: 'teal', dark: false },
  { id: 'teal-dark', label: 'Deep Teal Dark', palette: 'teal', dark: true },
  { id: 'paper-light', label: 'Paper Light', palette: 'paper', dark: false },
  { id: 'paper-dark', label: 'Paper Dark', palette: 'paper', dark: true },
];

const SPECIMEN_ROLES = [
  {
    role: 'display',
    className: 'type-display text-ink',
    meta: 'Fraunces 600 · 56/60 desktop, 36/42 phone · -0.01em',
    rule: 'Logo wordmark, login/register hero headline (with italic), first-run empty states only.',
    sampleEn: (
      <>
        Turn spoken ideas into <em className="italic text-accent">structured</em> clarity.
      </>
    ),
    sampleHi: 'बोले गए विचारों को स्पष्ट रूप दें।',
    sampleGu: 'બોલેલા વિચારોને સ્પષ્ટ સ્વરૂપ આપો.',
  },
  {
    role: 'brand',
    className: 'type-brand text-ink',
    meta: 'Fraunces 600 · 20/24 · -0.01em',
    rule: 'Sidebar / header VoiceNote logo wordmark only.',
    sampleEn: 'VoiceNote',
    sampleHi: 'वॉइसनोट',
    sampleGu: 'વૉઇસનોટ',
  },
  {
    role: 'empty-title',
    className: 'type-empty-title text-ink',
    meta: 'Fraunces 600 · 20/28 · -0.01em',
    rule: 'First-run empty-state card titles only.',
    sampleEn: 'Nothing written yet',
    sampleHi: 'अभी तक कोई नोट नहीं लिखा गया',
    sampleGu: 'હજી સુધી કોઈ નોંધ લખાઈ નથી',
  },
  {
    role: 'page-title',
    className: 'type-page-title text-ink',
    meta: 'Inter 600 · 28/36 · -0.01em',
    rule: 'Main page heading on every application screen.',
    sampleEn: 'AI Workspace & Transcript Studio',
    sampleHi: 'एआई कार्यक्षेत्र और ट्रांसक्रिप्ट स्टूडियो',
    sampleGu: 'એઆઈ વર્કસ્પેસ અને ટ્રાન્સક્રિપ્ટ સ્ટુડિયો',
  },
  {
    role: 'section-title',
    className: 'type-section-title text-ink',
    meta: 'Inter 600 · 18/26 · 0em',
    rule: 'Section headings such as Action items, Recent activity, Recent notes.',
    sampleEn: 'Recent activity',
    sampleHi: 'हाल की गतिविधि',
    sampleGu: 'તાજેતરની પ્રવૃત્તિ',
  },
  {
    role: 'card-title',
    className: 'type-card-title text-ink',
    meta: 'Inter 600 · 15/22 · 0em',
    rule: 'Titles inside recording rows, note cards, and action cards.',
    sampleEn: 'Weekly Bilingual Product Sync Recording',
    sampleHi: 'साप्ताहिक द्विभाषी उत्पाद समीक्षा बैठक',
    sampleGu: 'સાપ્તાહિક દ્વિભાષી ઉત્પાદન સમીક્ષા બેઠક',
  },
  {
    role: 'body',
    className: 'type-body text-ink',
    meta: 'Inter 400 · 15/24 · 0em',
    rule: 'Primary body copy and form descriptions.',
    sampleEn: 'Capture voice memos, translate speaker-labelled segments, and save grounded AI notes.',
    sampleHi: 'वॉइस मेमो रिकॉर्ड करें और वक्ता लेबल के साथ सटीक नोट्स सहेजें।',
    sampleGu: 'વૉઇસ મેમો રેકોર્ડ કરો અને સ્પીકર લેબલ સાથે ચોક્કસ નોંધ સાચવો.',
  },
  {
    role: 'body-sm',
    className: 'type-body-sm text-ink-secondary',
    meta: 'Inter 400 · 14/20 · 0em',
    rule: 'Secondary paragraphs, card previews, and subtitles.',
    sampleEn: 'Overview of your voice studio, completed transcripts, and open action items.',
    sampleHi: 'आपके वॉइस स्टूडियो, पूर्ण ट्रांसक्रिप्ट और खुले कार्यों का सारांश।',
    sampleGu: 'તમારા વૉઇસ સ્ટુડિયો, પૂર્ણ ટ્રાન્સક્રિપ્ટ અને ખુલ્લા કાર્યોની ઝાંખી.',
  },
  {
    role: 'label',
    className: 'type-label text-ink',
    meta: 'Inter 500 · 13/18 · 0em',
    rule: 'Form field labels, stat card labels, tool labels.',
    sampleEn: 'Target translation language',
    sampleHi: 'लक्षित अनुवाद भाषा',
    sampleGu: 'લક્ષિત ભાષાંતર ભાષા',
  },
  {
    role: 'caption',
    className: 'type-caption',
    meta: 'Inter 400 · 12/16 · muted ink',
    rule: 'Helper text, relative dates, word/segment counts.',
    sampleEn: 'English · Updated 2h ago · 24 notes in library',
    sampleHi: 'हिन्दी · 2 घंटे पहले अपडेट · 24 नोट्स उपलब्ध',
    sampleGu: 'ગુજરાતી · 2 કલાક પહેલાં અપડેટ · 24 નોંધ ઉપલબ્ધ',
  },
  {
    role: 'eyebrow',
    className: 'type-eyebrow text-ink-muted',
    meta: 'Inter 600 · 11/16 · UPPERCASE · +0.08em',
    rule: 'Sidebar group labels, date greeting line, LATEST TRANSCRIPT tag.',
    sampleEn: 'Workspace · Latest Transcript',
    sampleHi: 'कार्यक्षेत्र · नवीनतम ट्रांसक्रिप्ट',
    sampleGu: 'વર્કસ્પેસ · નવીનતમ ટ્રાન્સક્રિપ્ટ',
  },
  {
    role: 'stat',
    className: 'type-stat text-ink',
    meta: 'Inter 600 · 36/40 · tabular digits',
    rule: 'Numeric KPIs and stat card counts.',
    sampleEn: '16 / 248 / 98.4%',
    sampleHi: '16 · कुल रिकॉर्डिंग',
    sampleGu: '16 · કુલ રેકોર્ડિંગ',
  },
  {
    role: 'stat-hero',
    className: 'type-stat-hero text-ink',
    meta: 'Inter 600 · 44/48 · tabular digits',
    rule: 'Optional single hero metric per page.',
    sampleEn: '1,240',
    sampleHi: '1,240 मिनट',
    sampleGu: '1,240 મિનિટ',
  },
  {
    role: 'nav-item',
    className: 'type-nav-item text-ink',
    meta: 'Inter 500 · 14/20 · 0em',
    rule: 'Sidebar and tab navigation links.',
    sampleEn: 'Audio Library · AI Workspace · Settings',
    sampleHi: 'ऑडियो लाइब्रेरी · एआई कार्यक्षेत्र',
    sampleGu: 'ઑડિયો લાઇબ્રેરી · એઆઈ વર્કસ્પેસ',
  },
  {
    role: 'transcript',
    className: 'type-transcript text-ink max-w-[68ch]',
    meta: 'Inter 400 · 17/28 · 0em',
    rule: 'Full transcript and timestamped segment reading scale.',
    sampleEn: 'Please share the updated milestone timeline with the bilingual team.',
    sampleHi: 'आज की बैठक में हमने हिंदी और अंग्रेज़ी ट्रांसक्रिप्शन की गुणवत्ता पर चर्चा की।',
    sampleGu: 'આજની બેઠકમાં આપણે ગુજરાતી અને અંગ્રેજી ટ્રાન્સક્રિપ્શનની ગુણવત્તા વિશે ચર્ચા કરી.',
  },
  {
    role: 'mono',
    className: 'type-mono text-ink',
    meta: 'JetBrains Mono 400 · 13/18 · tabular digits',
    rule: 'Strictly timestamps, durations (01:04), keyboard shortcuts (Ctrl+K), file sizes, technical IDs.',
    sampleEn: '01:04 · Ctrl+K · 14.2 MB · #228',
    sampleHi: '01:04 · 14.2 MB',
    sampleGu: '01:04 · 14.2 MB',
  },
];

export default function TypographySpecimen() {
  const { palette, setPalette, isDark, setTheme } = useTheme();

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <header className="border-b border-border pb-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="type-eyebrow text-ink-muted">
              Development Only · Type Specimen
            </p>
            <h1 className="type-page-title text-ink">
              VoiceNote Typography System
            </h1>
            <p className="type-body-sm text-ink-secondary max-w-2xl">
              Strict Inter, Fraunces (600 only), and JetBrains Mono (400 only)
              type roles with Devanagari &amp; Gujarati fallbacks across all four
              theme combinations.
            </p>
          </div>

          <div
            role="group"
            aria-label="Preview palette and theme mode"
            className="flex flex-wrap items-center gap-1.5"
          >
            {THEME_MODES.map((mode) => {
              const active = palette === mode.palette && isDark === mode.dark;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => {
                    setPalette(mode.palette);
                    setTheme(mode.dark ? 'dark' : 'light');
                  }}
                  aria-pressed={active}
                  className={[
                    'px-3 py-1.5 rounded-lg border type-button-sm transition-[background-color,color,border-color] duration-150 cursor-pointer',
                    active
                      ? 'bg-accent text-on-accent border-accent'
                      : 'bg-surface text-ink-secondary border-border hover:text-ink',
                  ].join(' ')}
                >
                  {mode.label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Interactive Controls Sample */}
      <Card variant="standard" className="space-y-5">
        <div className="space-y-1">
          <h2 className="type-section-title text-ink">
            Controls, Links, Pills, Count Badges &amp; Inputs
          </h2>
          <p className="type-caption">
            Minimum heights with explicit line-heights keep English, Hindi, and
            Gujarati text unclipped.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" size="sm">
            Small · सहेजें
          </Button>
          <Button variant="primary" size="md">
            Medium · सहेजें · સાચવો
          </Button>
          <Button variant="record" size="lg">
            Large Action · रिकॉर्ड करें
          </Button>
          <a
            href="#specimen-roles"
            className="inline-flex items-center gap-1 type-link text-accent hover:text-accent-hover"
          >
            <span>All roles · सभी भूमिकाएँ</span>
            <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
          </a>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-border/70">
          <Pill variant="success" dot>
            Ready · तैयार · તૈયાર
          </Pill>
          <Pill variant="ai" dot>
            <Sparkles size={12} strokeWidth={1.75} aria-hidden="true" />
            <span>AI Summary · सारांश · સારાંશ</span>
          </Pill>
          <CountBadge>16</CountBadge>
          <CountBadge>0 open</CountBadge>
          <CountBadge>24</CountBadge>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-border/70">
          <label className="flex flex-col gap-1.5">
            <span className="type-label text-ink">
              Input role (16px phone / 15px desktop)
            </span>
            <input
              type="text"
              readOnly
              value="Bilingual input · हिन्दी लिखें · ગુજરાતી લખો"
              className="w-full min-h-11 py-2 px-3.5 rounded-[12px] border border-border bg-surface text-ink type-input"
            />
          </label>
        </div>
      </Card>

      {/* Complete Role Matrix */}
      <section id="specimen-roles" className="space-y-3">
        <div className="flex items-center gap-2.5">
          <h2 className="type-section-title text-ink">All Type Roles</h2>
          <CountBadge>{SPECIMEN_ROLES.length}</CountBadge>
        </div>

        <div className="space-y-3">
          {SPECIMEN_ROLES.map((item) => (
            <Card key={item.role} variant="standard" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Pill variant="accent">.type-{item.role}</Pill>
                  <span className="type-caption">{item.meta}</span>
                </div>
                <span className="type-caption">{item.rule}</span>
              </div>

              <div className="space-y-2">
                <p className={item.className}>{item.sampleEn}</p>
                <p className={item.className}>{item.sampleHi}</p>
                <p className={item.className}>{item.sampleGu}</p>
              </div>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}

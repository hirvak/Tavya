import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SRC_DIR = path.resolve(__dirname, '../src');
const CSS_FILE = path.join(SRC_DIR, 'styles', 'index.css');

const ALLOWED_SERIF_ROLE_FILES = new Set([
  'components/layout/BrandMark.jsx',
  'components/layout/AuthSplitLayout.jsx',
  'components/ui/EmptyState.jsx',
  'pages/DesignSystemPreview.jsx',
  'pages/TypographySpecimen.jsx',
]);

const CODE_RULES = [
  {
    name: 'forbidden font-bold / font-extrabold',
    regex: /\bfont-(?:bold|extrabold)\b/g,
  },
  {
    name: 'forbidden arbitrary pixel/rem/em font size',
    regex: /\btext-\[[^\]]*(?:px|rem|em)[^\]]*\]/g,
  },
  {
    name: 'forbidden inline fontFamily or fontSize style',
    regex: /\b(?:fontFamily|fontSize)\s*:/g,
  },
  {
    name: 'raw font-mono class (use type-mono or type-mono-hero)',
    regex: /\bfont-mono\b/g,
  },
  {
    name: 'raw font-serif class (use type-display, type-brand, or type-empty-title)',
    regex: /\bfont-serif\b/g,
  },
  {
    name: 'ad-hoc tracking-* utility (use type-display, type-page-title, or type-eyebrow)',
    regex: /\btracking-(?:tighter|tight|normal|wide|wider|widest|\[[^\]]+\])\b/g,
  },
  {
    name: 'ad-hoc uppercase utility (use type-eyebrow)',
    regex: /\buppercase\b/g,
  },
];

function collectFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(full, out);
    } else if (entry.isFile() && /\.(js|jsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const errors = [];

for (const filePath of collectFiles(SRC_DIR)) {
  const rel = path.relative(SRC_DIR, filePath).split(path.sep).join('/');
  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split(/\r?\n/);

  lines.forEach((line, idx) => {
    for (const rule of CODE_RULES) {
      rule.regex.lastIndex = 0;
      const matches = line.match(rule.regex);
      if (matches) {
        errors.push(`${rel}:${idx + 1} [${rule.name}] -> ${matches.join(', ')}`);
      }
    }

    const serifRoles = line.match(/\btype-(?:display|brand|empty-title)\b/g);
    if (serifRoles && !ALLOWED_SERIF_ROLE_FILES.has(rel)) {
      errors.push(
        `${rel}:${idx + 1} [Fraunces role used outside allowed components] -> ${serifRoles.join(', ')}`
      );
    }
  });
}

if (fs.existsSync(CSS_FILE)) {
  const cssLines = fs.readFileSync(CSS_FILE, 'utf8').split(/\r?\n/);
  cssLines.forEach((line, idx) => {
    if (/font-weight:\s*(?:700|800|bold|bolder)\b/i.test(line)) {
      errors.push(`styles/index.css:${idx + 1} [forbidden CSS weight >=700] -> ${line.trim()}`);
    }
  });
}

if (errors.length > 0) {
  console.error(`lint:type failed with ${errors.length} violation(s):\n`);
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log('lint:type passed: 0 typography rule violations found.');

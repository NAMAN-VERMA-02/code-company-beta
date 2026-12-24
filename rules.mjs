// "Look at this" and "can skip". Plain word lists, no model: they can be wrong, so every answer carries its reason.
const set = s => new Set(s.split(' '));
const MONEY = set('payment payments price prices pricing tax invoice invoices refund refunds billing checkout coupon discount salary wallet');
const ACCESS = set('auth login logout password passwords permission permissions secret secrets credential credentials oauth jwt admin role roles');
const DATA = set('migration migrations schema');
const DANGER = /\brm\s+-\w*[rf]|\bRemove-Item\b|\brmdir\b|\bdel\s|\bdrop\s+(table|database)\b|\btruncate\s+table\b|\bdelete\s+from\b|\bgit\s+(push|reset\s+--hard|clean\s+-\w*f|checkout\s+--)|\bpublish\b|\bdeploy\b/i;
const CONFIG = /(^|\/)(\.env[^/]*|package\.json|settings[^/]*\.json|tsconfig[^/]*\.json|dockerfile|docker-compose[^/]*|pyproject\.toml|requirements[^/]*\.txt|[^/]*\.config\.[cm]?[jt]s)$|(^|\/)\.github\/workflows\//i;
const GENERATED = /(^|\/)(node_modules|dist|build|out|coverage|\.next|__pycache__|__snapshots__)\/|\.min\.\w+$|\.map$|(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|poetry\.lock|uv\.lock|cargo\.lock)$/i;
const SAMPLE = /(^|\/)(fixtures?|samples?|mocks?|__mocks__|testdata|seeds?)\/|\.(csv|tsv|parquet)$/i;
const TEST = /(^|\/)(tests?|__tests__|spec)\/|(^|\/)test_[^/]+$|[._-](test|spec)\.\w+$/i;
const DOCS = /\.(md|mdx|txt|rst)$|(^|\/)(license|changelog)[^/]*$/i;

const words = text => text.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z]+/);
const has = (list, text) => words(text).some(w => list.has(w));
export const isTest = file => TEST.test(file);

/** step: { kind: 'read' | 'edit' | 'run' | 'other', target, changed, failed }, codeTouched: was non-test code edited in this job */
export function judge({ kind, target = '', changed = '', failed = false }, codeTouched = false) {
  const look = why => ({ level: 'look', why }), skip = why => ({ level: 'skip', why });
  if (kind === 'run') {
    if (DANGER.test(target)) return look('This can delete or publish something.');
    return failed ? look('This command failed.') : { level: '', why: '' };
  }
  if (kind !== 'read' && kind !== 'edit') return { level: '', why: '' };
  if (GENERATED.test(target)) return skip('Made by a tool.');
  if (SAMPLE.test(target)) return skip('Sample data.');
  if (failed) return { level: '', why: 'This did not work.' };
  const text = `${target} ${changed}`, verb = kind === 'edit' ? 'Changes' : 'Reads';
  if (kind === 'edit' && isTest(target)) return codeTouched ? { level: '', why: '' } : look('Changed a test, not the code.');
  if (has(MONEY, text)) return look(`${verb} something about money.`);
  if (has(ACCESS, text)) return look(`${verb} login or access.`);
  if (CONFIG.test(target)) return look(`${verb} settings for the whole project.`);
  if (has(DATA, target)) return look(`${verb} how data is stored.`);
  if (DOCS.test(target)) return skip('Text, not code.');
  return { level: '', why: '' };
}

/** The app's translator, bound to the current language. Pure: safe under node --test. */
import { getLang } from './current.ts';
import type { Lang } from './locale.ts';
import { createTranslator, type Vars } from './translate.ts';
import { strings } from './strings/en.ts';
import zh from './strings/zh-Hans.json' with { type: 'json' };
import ru from './strings/ru.json' with { type: 'json' };
import el from './strings/el.json' with { type: 'json' };
import es from './strings/es.json' with { type: 'json' };

const tables = { 'zh-Hans': zh, ru, el, es };

export function t(key: string, vars?: Vars): string {
  return tFor(getLang())(key, vars);
}

/** A translator for a given language, for text built in a language other than (or before) the current one. */
export function tFor(lang: Lang): (key: string, vars?: Vars) => string {
  return createTranslator(lang, tables, strings);
}

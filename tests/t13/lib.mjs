// Общие помощники статических проверок t13. Тесты запускаются из корня репозитория.
// Проверяется только то, что видно в тексте при любой форме записи; структуру YAML и
// Dockerfile проверяют Docker и прогон CI (поле manual в манифесте).
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../../', import.meta.url);

export const exists = (path) => existsSync(fileURLToPath(new URL(path, root)));
export const read = (path) =>
  readFileSync(fileURLToPath(new URL(path, root)), 'utf8').replace(/\r\n/g, '\n');

/** Текст без строк-комментариев `#`. */
export const uncomment = (text) =>
  text
    .split('\n')
    .filter((line) => !/^\s*#/.test(line))
    .join('\n');

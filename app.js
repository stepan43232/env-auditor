'use strict';

const SAMPLE_ENV = `# Основные настройки сервера
NODE_ENV=production
PORT=3000
appName=MyService
BACKUP_PORT=70000

# Сеть и контакты
API_URL=https://api.myapp.ru
WRONG_URL=ftp://files.local
ADMIN_EMAIL=dev@company.ru
SUPPORT_EMAIL=broken-mail@site

# Секреты и ключи
JWT_SECRET=Str0ng!Pass99
DB_PASSWORD=qwerty
STRIPE_API_KEY="Sk_Live_987654321"
NODE_ENV=staging
BROKEN LINE WITHOUT EQUALS`;

// Шаблоны для .test() и .match() объявлены без флага g,
// чтобы lastIndex не менял результат от вызова к вызову.
const SKIP_LINE_RE = /^\s*(?:#|$)/; // пустая строка или комментарий
const PAIR_RE = /^\s*(?<key>[^\s=]+)\s*=(?<value>.*)$/; // КЛЮЧ=ЗНАЧЕНИЕ
const KEY_RE = /^[A-Z][A-Z0-9_]*$/; // UPPER_SNAKE_CASE
const PORT_KEY_RE = /PORT$/;
const URL_KEY_RE = /URL$/;
const EMAIL_KEY_RE = /EMAIL/;
const SECRET_KEY_RE = /(?:SECRET|PASSWORD|TOKEN|KEY)$/;
const DIGITS_RE = /^\d+$/;
// http(s)://, затем localhost или домен с зоной от 2 букв, затем порт и путь (необязательны)
const URL_RE = /^https?:\/\/(?:localhost|(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?\.)+[a-zA-Z]{2,})(?::\d{1,5})?(?:[/?#]\S*)?$/;
const EMAIL_RE = /^[\w.%+-]+@(?:[a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}$/;
// lookahead: есть a-z, A-Z и цифра; \S{10,}: не короче 10 символов и без пробелов
const SECRET_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)\S{10,}$/;

const envInput = document.getElementById('env-input');
const report = document.getElementById('report');
const reportBody = document.getElementById('report-body');
const example = document.getElementById('example');
const exampleOutput = document.getElementById('example-output');
const copyStatus = document.getElementById('copy-status');

let results = [];

/* ---------- Разбор и проверка ---------- */

function isValidPort(value) {
  return DIGITS_RE.test(value) && Number(value) >= 1 && Number(value) <= 65535;
}

function validate(key, value) {
  const errors = [];

  if (!KEY_RE.test(key)) {
    errors.push('Ключ не в формате UPPER_SNAKE_CASE');
  }
  if (value.trim() === '') {
    errors.push('Пустое значение');
    return errors;
  }
  if (PORT_KEY_RE.test(key) && !isValidPort(value)) {
    errors.push('Порт должен быть числом от 1 до 65535');
  }
  if (URL_KEY_RE.test(key) && !URL_RE.test(value)) {
    errors.push('Некорректный URL: нужен http(s):// и домен или localhost');
  }
  if (EMAIL_KEY_RE.test(key) && !EMAIL_RE.test(value)) {
    errors.push('Некорректный email');
  }
  if (SECRET_KEY_RE.test(key) && !SECRET_RE.test(value)) {
    errors.push('Слабый секрет: нужно от 10 символов, a-z, A-Z, цифра, без пробелов');
  }
  return errors;
}

function parseEnv(text) {
  const seenKeys = new Set();
  const parsed = [];

  text.split(/\r?\n/).forEach((line, index) => {
    if (SKIP_LINE_RE.test(line)) return;

    const lineNumber = index + 1;
    const match = line.match(PAIR_RE);

    if (!match) {
      parsed.push({
        lineNumber,
        key: '—',
        value: line.trim(),
        errors: ['Синтаксическая ошибка'],
        isSyntaxError: true,
      });
      return;
    }

    const { key } = match.groups;
    const value = match.groups.value.trim().replace(/^["']|["']$/g, '');
    const errors = validate(key, value);

    if (seenKeys.has(key)) errors.unshift('Дубликат ключа');
    seenKeys.add(key);

    parsed.push({ lineNumber, key, value, errors, isSyntaxError: false });
  });

  return parsed;
}

/* ---------- Вывод в DOM (только textContent) ---------- */

function createCell(text) {
  const cell = document.createElement('td');
  cell.textContent = text;
  return cell;
}

function renderStats() {
  const syntax = results.filter((r) => r.isSyntaxError).length;
  const valid = results.filter((r) => r.errors.length === 0).length;

  document.getElementById('stat-total').textContent = results.length;
  document.getElementById('stat-valid').textContent = valid;
  document.getElementById('stat-errors').textContent = results.length - valid - syntax;
  document.getElementById('stat-syntax').textContent = syntax;
}

function renderTable() {
  const filter = document.querySelector('input[name="filter"]:checked').value;
  const visible = filter === 'errors' ? results.filter((r) => r.errors.length > 0) : results;

  reportBody.replaceChildren();

  if (visible.length === 0) {
    const row = document.createElement('tr');
    const cell = createCell(results.length ? 'Ошибок нет' : 'Нет строк с настройками');
    cell.colSpan = 4;
    row.append(cell);
    reportBody.append(row);
    return;
  }

  visible.forEach((item) => {
    const row = document.createElement('tr');

    if (item.isSyntaxError) row.className = 'row-syntax';
    else row.className = item.errors.length ? 'row-error' : 'row-ok';

    row.append(
      createCell(item.lineNumber),
      createCell(item.key),
      createCell(item.value),
      createCell(item.errors.length ? item.errors.join('; ') : 'OK'),
    );
    reportBody.append(row);
  });
}

/* ---------- Генерация .env.example ---------- */

function buildExample(text) {
  // Сначала email, потом секреты: для ключа вроде EMAIL_PASSWORD должно победить CHANGE_ME.
  // [^#\n=]* не даёт захватить строки-комментарии.
  // Флаг i: лучше замаскировать лишнее, чем пропустить секрет с ключом в нижнем регистре.
  return text
    .replace(/^([^#\n=]*EMAIL[^#\n=]*=).*$/gim, '$1admin@example.com')
    .replace(/^([^#\n=]*(?:SECRET|PASSWORD|TOKEN|KEY)[ \t]*=).*$/gim, '$1CHANGE_ME');
}

/* ---------- Обработчики ---------- */

document.getElementById('btn-sample').addEventListener('click', () => {
  envInput.value = SAMPLE_ENV;
});

document.getElementById('btn-check').addEventListener('click', () => {
  results = parseEnv(envInput.value);
  renderStats();
  renderTable();
  report.hidden = false;
});

document.querySelectorAll('input[name="filter"]').forEach((radio) => {
  radio.addEventListener('change', renderTable);
});

document.getElementById('btn-generate').addEventListener('click', () => {
  exampleOutput.textContent = buildExample(envInput.value);
  copyStatus.textContent = '';
  example.hidden = false;
});

document.getElementById('btn-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(exampleOutput.textContent);
    copyStatus.textContent = 'Скопировано в буфер обмена';
  } catch {
    copyStatus.textContent = 'Не удалось скопировать: выделите текст и нажмите Ctrl+C';
  }
});

document.getElementById('btn-download').addEventListener('click', () => {
  const blob = new Blob([exampleOutput.textContent], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = '.env.example';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
});

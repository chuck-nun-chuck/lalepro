import { randomUUID } from 'node:crypto';
import { StoreError } from './store.mjs';

const ERROR_TEXT = {
  AUTH_REQUIRED: 'Авторизуйте подключение к LaLePro заново.',
  NO_PROFILE: 'Учебного профиля нет или у этого подключения нет доступа к нему.',
  CATALOG_NOT_FOUND: 'Версия учебного каталога не найдена.',
  UPSTREAM_ERROR: 'Хранилище отклонило запрос к LaLePro.',
  UPSTREAM_UNAVAILABLE: 'Хранилище временно недоступно, повторите запрос позже.',
  PILOT_ACCESS_DENIED: 'У этого подключения нет доступа к записи занятий.',
  INVALID_SESSION: 'Данные занятия имеют неверный формат.',
  INVALID_SESSION_ID: 'У занятия неверный идентификатор.',
  INVALID_DATE: 'У занятия неверная дата.',
  INVALID_REVISION: 'У занятия неверная ревизия прогресса.',
  INVALID_EVENTS: 'Результаты занятия не прошли проверку.',
  INVALID_CAP: 'Лимит попыток должен быть целым числом от 5 до 100.',
  LEARNING_NOT_FOUND: 'Учебный профиль для записи занятия не найден.',
  SESSION_ID_CONFLICT: 'Занятие с этим идентификатором уже записано с другими данными.',
  SNAPSHOT_CONFLICT: 'Настройки или каталог изменились, начните новое занятие.',
  STALE_REVISION: 'Прогресс изменился, начните новое занятие.',
  FUTURE_REVIEW_DATE: 'Нельзя сохранить занятие с датой в будущем.',
  LOAD_EXCEEDED: 'Превышен лимит попыток за занятие.',
  INVALID_EVENT: 'Одна из оценок не соответствует плану занятия.',
  DUPLICATE_FIRST_PASS: 'Карточка оценена дважды в первом проходе.',
  OUT_OF_ORDER_REVIEW: 'По карточке уже записана оценка более поздней датой.',
  INVALID_REMEDIAL: 'Повторная попытка по карточке не соответствует правилам занятия.',
  INTERNAL: 'Внутренняя ошибка сервера, попробуйте позже.',
};

const RULES = 'Показывайте по одной карточке в порядке плана и открывайте ответ по просьбе ученика. ' +
  'Записывайте оценку как known («Знаю»), hard («Сложно») или unknown («Не знаю»). ' +
  'У каждой оценки укажите card_id, direction, rating и pass: 1 для первого прохода, 2 для повтора. ' +
  'После первого прохода в пределах лимита повторите по одному разу сначала unknown, затем hard. ' +
  'При завершении передайте исходный session и фактически полученные оценки в finish_session.';

export class ToolError extends Error {
  constructor(code, message = Object.hasOwn(ERROR_TEXT, code) ? ERROR_TEXT[code] : ERROR_TEXT.UPSTREAM_ERROR) {
    super(message);
    this.name = 'ToolError';
    this.code = code;
  }
}

function withToolErrors(operation) {
  return async (token, args) => {
    try {
      return await operation(token, args);
    } catch (error) {
      if (error instanceof ToolError) throw error;
      if (error instanceof StoreError) throw new ToolError(error.code);
      throw new ToolError('INTERNAL');
    }
  };
}

function localDay(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  return ['year', 'month', 'day'].map((type) => parts.find((part) => part.type === type).value).join('-');
}

function addDays(day, days) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const validCap = (cap) => Number.isSafeInteger(cap) && cap >= 5 && cap <= 100;
const validRevision = (value) => Number.isSafeInteger(value) && value >= 0;
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const settingsForCap = (settings, cap) => cap == null ? settings : { ...settings, cards_per_session: cap };

function validSession(session) {
  return isObject(session) &&
    ['session_id', 'date', 'base_revision', 'catalog_version', 'settings_revision', 'cap']
      .every((key) => Object.hasOwn(session, key)) &&
    typeof session.session_id === 'string' && session.session_id.length > 0 &&
    typeof session.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(session.date) &&
    validRevision(session.base_revision) && validRevision(session.catalog_version) &&
    validRevision(session.settings_revision) && (session.cap === null || validCap(session.cap));
}

export function createTools({ engine, store, now = () => new Date(), newId = () => `mcp-${randomUUID()}` }) {
  async function startSession(token, args = {}) {
    if (!isObject(args) || (args.cap !== undefined && !validCap(args.cap))) {
      throw new ToolError('INVALID_ARGUMENTS', ERROR_TEXT.INVALID_CAP);
    }
    const cap = args.cap ?? null;
    const snap = await store.loadSnapshot(token);
    const { settings, progress } = snap;
    const date = localDay(now(), settings.timezone);
    const sessionId = newId();
    const plan = engine.plan(snap.cards, settingsForCap(settings, cap), progress, date, sessionId);
    const session = {
      session_id: sessionId,
      date,
      base_revision: snap.revision,
      catalog_version: snap.catalogVersion,
      settings_revision: settings.revision,
      cap,
    };

    const catalog = new Map(snap.cards.cards.map((card) => [card.id, card]));
    const cards = Array.from(plan.first_pass, ({ card_id, direction }, index) => {
      const card = catalog.get(card_id);
      const reverse = direction === 'ru-es';
      return {
        n: index + 1,
        card_id,
        direction,
        type: card.type,
        front: reverse ? card.meaning : card.text,
        back: reverse ? card.text : card.meaning,
        examples: settings.show_examples ? (card.examples ?? []) : [],
      };
    });
    const structuredContent = {
      session,
      attempt_cap: plan.attempt_cap,
      due_count: plan.due_count,
      new_count: plan.new_count,
      show_examples: settings.show_examples,
      speech_locale: 'es-ES',
      rules: RULES,
      cards,
    };
    const lines = cards.map(({ n, card_id, direction, front, back }) =>
      `${n}. ${card_id} (${direction})\nВопрос: ${front}\nОтвет: ${back}`);
    const text = [
      `Данные занятия\n${JSON.stringify(session)}`,
      cards.length ? `Лимит попыток — ${plan.attempt_cap}. ${RULES}` : 'На сегодня карточек нет.',
      ...lines,
    ].join('\n\n');
    return { structuredContent, text };
  }

  async function finishSession(token, args) {
    if (!isObject(args) || !validSession(args.session) || !Array.isArray(args.events)) {
      throw new ToolError('INVALID_ARGUMENTS', 'Передайте данные занятия и массив оценок.');
    }
    const { session_id, date, base_revision, catalog_version, settings_revision, cap } = args.session;
    const session = { session_id, date, base_revision, events: args.events };
    const snap = await store.loadSnapshot(token);
    const { settings, progress } = snap;

    // A replay still goes through apply, which compares its events with the saved session.
    if (!progress.sessions.some((saved) => saved.session_id === session_id)) {
      if (catalog_version !== snap.catalogVersion || settings_revision !== settings.revision) {
        throw new ToolError('SNAPSHOT_CONFLICT');
      }
      if (base_revision !== snap.revision) throw new ToolError('STALE_REVISION');
    }
    const planSettings = settingsForCap(settings, cap);
    try {
      engine.apply(snap.cards, planSettings, progress, session);
    } catch (error) {
      const message = typeof error?.message === 'string'
        ? `${ERROR_TEXT.INVALID_EVENTS} ${error.message}`
        : ERROR_TEXT.INVALID_EVENTS;
      throw new ToolError('INVALID_EVENTS', message);
    }
    const receipt = await store.commit(token, {
      catalogVersion: catalog_version,
      settingsRevision: settings_revision,
      session,
      cap,
    });

    const status = receipt.status === 'applied' ? 'committed' : 'already_applied';
    const first_pass_counts = { known: 0, hard: 0, unknown: 0 };
    for (const { pass, rating } of session.events) {
      if (pass === 1) first_pass_counts[rating]++;
    }
    const tomorrow = addDays(date, 1);
    const week = addDays(date, 7);
    const states = Object.values(receipt.progress.states);
    const due_tomorrow = states.filter(({ due }) => due <= tomorrow).length;
    const due_week = states.filter(({ due }) => due <= week).length;
    const structuredContent = { status, first_pass_counts, due_tomorrow, due_week };
    const saved = status === 'committed' ? 'Занятие сохранено.' : 'Занятие уже было сохранено.';
    const { known, hard, unknown } = first_pass_counts;
    const text = `${saved} Первый проход — знаю ${known}, сложно ${hard}, не знаю ${unknown}. ` +
      `К повторению к завтрашнему дню — ${due_tomorrow}, в ближайшие семь дней — ${due_week}.`;
    return { structuredContent, text };
  }

  async function learningReport(token) {
    const { cards, settings, progress } = await store.loadSnapshot(token);
    const day = localDay(now(), settings.timezone);
    const analytics = engine.teacherAnalytics(cards, settings, progress, day);
    const adaptive = engine.teacherAdaptive(cards, settings, progress, day);
    const assignments = engine.teacherAssignments(cards, settings, progress, day);
    const week = engine.teacherCalendarWeek(cards, settings, progress, day);
    const structuredContent = { analytics, adaptive, assignments, week };
    const { known, hard, unknown } = week.first_pass;
    const text = `Учебный отчёт на ${day}. Занятий за календарную неделю — ${week.sessions}. ` +
      `Первый проход за неделю — знаю ${known}, сложно ${hard}, не знаю ${unknown}. ` +
      `Карточек в первом проходе следующего занятия — ${analytics.next_lesson.first_pass_count}.`;
    return { structuredContent, text };
  }

  return {
    startSession: withToolErrors(startSession),
    finishSession: withToolErrors(finishSession),
    learningReport: withToolErrors(learningReport),
  };
}

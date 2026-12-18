import { ToolError, fail } from "./errors.js";
import { normalizeDate, parseDateTime } from "./date.js";

const ROLES = new Set(["teen", "parent", "coach"]);
const MONTHLY_RESCHEDULE_LIMIT = 3;
const RESCHEDULE_NOTICE_MS = 12 * 60 * 60 * 1000;
const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "can",
  "do",
  "does",
  "for",
  "how",
  "i",
  "is",
  "it",
  "me",
  "my",
  "of",
  "on",
  "the",
  "to",
  "we",
  "what",
  "when",
  "where",
  "who",
  "with",
]);

const clean = (value) => value.trim();
const canonicalId = (value) =>
  typeof value === "string" ? value.trim().toUpperCase() : "";
const lower = (value) => value.toLocaleLowerCase("en-IN");

function validateString(
  args,
  key,
  { required = false, maxLength = Infinity } = {},
) {
  const value = args[key];
  if (value === undefined && !required) return undefined;
  if (typeof value !== "string" || !value.trim() || value.length > maxLength) {
    fail(
      "invalid_request",
      `"${key}" must be a non-empty string${Number.isFinite(maxLength) ? ` of at most ${maxLength} characters` : ""}.`,
    );
  }
  return clean(value);
}

function validateArgs(args, allowedKeys) {
  if (!args || typeof args !== "object" || Array.isArray(args))
    fail("invalid_request", "args must be a JSON object.");
  const unexpected = Object.keys(args).filter(
    (key) => !allowedKeys.includes(key),
  );
  if (unexpected.length)
    fail("invalid_request", `Unsupported argument: ${unexpected[0]}.`);
}

function tokens(value) {
  return (
    lower(value)
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .match(/[\p{L}\p{N}]+/gu)
      ?.filter((part) => part.length > 1 && !STOP_WORDS.has(part)) ?? []
  );
}

function publicSession(session) {
  return {
    session_id: session.session_id,
    student_id: session.student_id,
    type: session.type,
    mentor_name: session.mentor_name,
    start: session.start,
    duration_min: session.duration_min,
    status: session.status,
    summary: session.summary_for_family || null,
  };
}

function dateInTimezone(timestamp, timezone) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(timestamp);
  const values = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );
  return `${values.year}-${values.month}-${values.day}`;
}

function isWinterBreak(timestamp, timezone) {
  const day = dateInTimezone(timestamp, timezone).slice(5);
  return day >= "12-30" || day <= "01-03";
}

export class ToolService {
  constructor(store) {
    this.store = store;
    this.now = Date.parse(store.data.meta.now);
  }

  run(toolName, request) {
    if (
      ![
        "list_students",
        "get_roadmap",
        "list_sessions",
        "get_progress",
        "search_faqs",
        "reschedule_session",
        "escalate_to_coach",
        "log_feedback",
      ].includes(toolName)
    ) {
      fail("not_found", `Unknown tool "${toolName}".`);
    }
    if (!request || typeof request !== "object" || Array.isArray(request))
      fail("invalid_request", "Request body must be a JSON object.");
    const extra = Object.keys(request).filter(
      (key) => !["caller_id", "role", "args"].includes(key),
    );
    if (extra.length)
      fail("invalid_request", `Unsupported request field: ${extra[0]}.`);
    const callerId = validateString(request, "caller_id", {
      required: true,
      maxLength: 120,
    });
    const role = validateString(request, "role", {
      required: true,
      maxLength: 20,
    });
    if (!ROLES.has(role))
      fail("invalid_request", "role must be teen, parent, or coach.");
    const actor = this.resolveActor(callerId, role);

    switch (toolName) {
      case "list_students":
        return this.listStudents(actor, request.args);
      case "get_roadmap":
        return this.getRoadmap(actor, request.args);
      case "list_sessions":
        return this.listSessions(actor, request.args);
      case "get_progress":
        return this.getProgress(actor, request.args);
      case "search_faqs":
        return this.searchFaqs(actor, request.args);
      case "reschedule_session":
        return this.rescheduleSession(actor, request.args);
      case "escalate_to_coach":
        return this.escalateToCoach(actor, request.args);
      case "log_feedback":
        return this.logFeedback(actor, request.args);
      default:
        fail("not_found", `Unknown tool "${toolName}".`);
    }
  }

  resolveActor(callerId, role) {
    const id = callerId.trim();
    if (role === "teen") {
      const student = this.store.data.students.find(
        (item) => item.student_id === id,
      );
      if (!student)
        fail("forbidden", "This caller is not registered as a student.");
      return { id, role, studentIds: [student.student_id] };
    }
    if (role === "parent") {
      const parent = this.store.data.parents.find(
        (item) => item.parent_id === id,
      );
      if (!parent)
        fail("forbidden", "This caller is not registered as a parent.");
      const ids = new Set(parent.student_ids.map(canonicalId));
      return {
        id,
        role,
        studentIds: this.store.data.students
          .filter((student) => ids.has(canonicalId(student.student_id)))
          .map((student) => student.student_id),
      };
    }
    const coach = this.store.data.coaches.find((item) => item.coach_id === id);
    if (!coach) fail("forbidden", "This caller is not registered as a coach.");
    const ids = new Set(coach.student_ids.map(canonicalId));
    return {
      id,
      role,
      studentIds: this.store.data.students
        .filter(
          (student) =>
            ids.has(canonicalId(student.student_id)) &&
            student.coach_id === coach.coach_id,
        )
        .map((student) => student.student_id),
    };
  }

  accessibleStudent(actor, value) {
    const studentId = validateString({ student_id: value }, "student_id", {
      required: true,
      maxLength: 120,
    });
    const student = this.store.data.students.find(
      (item) => canonicalId(item.student_id) === canonicalId(studentId),
    );
    if (!student) fail("not_found", "No student exists with that ID.");
    if (!actor.studentIds.includes(student.student_id))
      fail("forbidden", "This caller is not allowed to access that student.");
    return student;
  }

  listStudents(actor, args) {
    validateArgs(args, ["name"]);
    const name = validateString(args, "name", { maxLength: 120 });
    const query = name ? lower(name) : null;
    const students = this.store.data.students
      .filter((student) => actor.studentIds.includes(student.student_id))
      .filter((student) => !query || lower(student.name.trim()).includes(query))
      .map(({ student_id, name: studentName, grade, coach_id, status }) => ({
        student_id,
        name: studentName.trim(),
        grade,
        coach_id,
        status,
      }));
    return { students };
  }

  getRoadmap(actor, args) {
    validateArgs(args, ["student_id"]);
    const student = this.accessibleStudent(actor, args.student_id);
    const roadmap = this.store.data.roadmaps.find(
      (item) =>
        canonicalId(item.student_id) === canonicalId(student.student_id),
    );
    if (!roadmap)
      fail("not_found", "No roadmap is available for this student.");
    return roadmap;
  }

  listSessions(actor, args) {
    validateArgs(args, ["student_id", "status"]);
    const student = this.accessibleStudent(actor, args.student_id);
    const status = args.status;
    if (status !== undefined && !["upcoming", "past"].includes(status)) {
      fail("invalid_request", "status must be upcoming or past when provided.");
    }
    const sessions = this.store.data.sessions
      .filter(
        (session) =>
          canonicalId(session.student_id) === canonicalId(student.student_id),
      )
      .filter((session) => {
        const start = parseDateTime(session.start);
        if (status === "upcoming")
          return (
            session.status === "scheduled" && start !== null && start > this.now
          );
        if (status === "past")
          return (
            start !== null &&
            start <= this.now &&
            session.status !== "cancelled"
          );
        return true;
      })
      .sort(
        (a, b) => (parseDateTime(a.start) ?? 0) - (parseDateTime(b.start) ?? 0),
      )
      .map(publicSession);
    return { sessions };
  }

  getProgress(actor, args) {
    validateArgs(args, ["student_id", "from", "to"]);
    const student = this.accessibleStudent(actor, args.student_id);
    const from = this.validateRangeDate(args, "from");
    const to = this.validateRangeDate(args, "to");
    if (from && to && from > to)
      fail("invalid_request", "from must be on or before to.");
    const entries = this.store.data.progress
      .filter(
        (entry) =>
          canonicalId(entry.student_id) === canonicalId(student.student_id),
      )
      .map((entry) => ({ entry, date: normalizeDate(entry.date) }))
      .filter(({ date }) => date !== null)
      .filter(({ date }) => (!from || date >= from) && (!to || date <= to))
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          a.entry.log_id.localeCompare(b.entry.log_id, undefined, {
            numeric: true,
          }),
      )
      .map(({ entry, date }) => ({
        log_id: entry.log_id,
        student_id: student.student_id,
        date,
        text: entry.text,
      }));
    return { entries };
  }

  validateRangeDate(args, key) {
    if (args[key] === undefined) return null;
    const date = validateString(args, key, { required: true, maxLength: 10 });
    if (normalizeDate(date) !== date)
      fail(
        "invalid_request",
        `${key} must be a valid date in YYYY-MM-DD format.`,
      );
    return date;
  }

  searchFaqs(actor, args) {
    validateArgs(args, ["query"]);
    const query = validateString(args, "query", {
      required: true,
      maxLength: 300,
    });
    const queryTokens = [...new Set(tokens(query))];
    if (queryTokens.length === 0) return { results: [] };

    const visible = this.store.data.faqs.filter(
      (faq) =>
        faq.audience === "all" ||
        (faq.audience === "internal" && actor.role === "coach"),
    );
    const newestByQuestion = new Map();
    for (const faq of visible) {
      const key = lower(faq.question.trim())
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim();
      const existing = newestByQuestion.get(key);
      if (!existing || faq.updated_at > existing.updated_at)
        newestByQuestion.set(key, faq);
    }

    const querySet = new Set(queryTokens);
    const ranked = [...newestByQuestion.values()]
      .map((faq) => {
        const questionTokens = new Set(tokens(faq.question));
        const allTokens = new Set([
          ...questionTokens,
          ...tokens(faq.answer),
          ...tokens(faq.category),
        ]);
        const overlapQuestion = [...querySet].filter((token) =>
          questionTokens.has(token),
        ).length;
        const overlap = [...querySet].filter((token) =>
          allTokens.has(token),
        ).length;
        const coverage = overlap / querySet.size;
        const exactPhrase =
          lower(query)
            .replace(/[^\p{L}\p{N}]+/gu, " ")
            .trim() ===
          lower(faq.question)
            .replace(/[^\p{L}\p{N}]+/gu, " ")
            .trim();
        return { faq, overlap, overlapQuestion, coverage, exactPhrase };
      })
      .filter(
        (item) =>
          item.overlap > 0 && (item.exactPhrase || item.coverage >= 0.34),
      );

    ranked.sort(
      (a, b) =>
        Number(b.exactPhrase) - Number(a.exactPhrase) ||
        b.overlapQuestion - a.overlapQuestion ||
        b.coverage - a.coverage ||
        b.overlap - a.overlap ||
        b.faq.updated_at.localeCompare(a.faq.updated_at) ||
        a.faq.faq_id.localeCompare(b.faq.faq_id, undefined, { numeric: true }),
    );
    return {
      results: ranked.map(({ faq }) => ({
        faq_id: faq.faq_id,
        question: faq.question,
        answer: faq.answer,
        updated_at: faq.updated_at,
      })),
    };
  }

  rescheduleSession(actor, args) {
    validateArgs(args, ["session_id", "new_datetime"]);
    const sessionId = validateString(args, "session_id", {
      required: true,
      maxLength: 120,
    });
    const newDateTime = validateString(args, "new_datetime", {
      required: true,
      maxLength: 40,
    });
    const newTime = parseDateTime(newDateTime);
    if (newTime === null)
      fail(
        "invalid_request",
        "new_datetime must be a valid ISO 8601 date-time with a timezone.",
      );
    const matches = this.store.data.sessions.filter(
      (item) => item.session_id === sessionId,
    );
    if (!matches.length) fail("not_found", "No session exists with that ID.");
    if (matches.length > 1)
      fail(
        "needs_clarification",
        "That session ID matches more than one record; ask the caller to clarify.",
      );
    const session = matches[0];
    const student = this.accessibleStudent(actor, session.student_id);
    const oldTime = parseDateTime(session.start);
    if (
      session.status !== "scheduled" ||
      oldTime === null ||
      oldTime <= this.now
    ) {
      fail(
        "invalid_request",
        "Only future scheduled sessions can be rescheduled.",
      );
    }
    if (newTime <= this.now)
      fail("invalid_request", "The new session time must be in the future.");
    if (newTime === oldTime)
      fail(
        "invalid_request",
        "The new time must differ from the current session time.",
      );
    if (oldTime - this.now < RESCHEDULE_NOTICE_MS) {
      fail(
        "invalid_request",
        "Rescheduling requires at least 12 hours of notice before the current session.",
      );
    }
    if (isWinterBreak(newTime, this.store.data.meta.timezone))
      fail(
        "invalid_request",
        "Sessions cannot be scheduled during the winter break from 30 December through 3 January.",
      );

    const monthKey = this.store.data.meta.now.slice(0, 7);
    const reschedulesThisMonth = this.store.actions.filter(
      (action) =>
        action.action === "reschedule_session" &&
        canonicalId(action.data?.student_id) ===
          canonicalId(student.student_id) &&
        typeof action.created_at === "string" &&
        action.created_at.slice(0, 7) === monthKey,
    ).length;
    if (reschedulesThisMonth >= MONTHLY_RESCHEDULE_LIMIT) {
      fail(
        "invalid_request",
        "This student has reached the monthly reschedule limit of 3.",
      );
    }

    const end = newTime + session.duration_min * 60_000;
    const overlaps = this.store.data.sessions.some((other) => {
      if (
        other.session_id === session.session_id ||
        canonicalId(other.student_id) !== canonicalId(student.student_id) ||
        other.status !== "scheduled"
      )
        return false;
      const start = parseDateTime(other.start);
      return (
        start !== null &&
        newTime < start + other.duration_min * 60_000 &&
        start < end
      );
    });
    if (overlaps)
      fail(
        "invalid_request",
        "The new time overlaps another scheduled session for this student.",
      );

    const nextSession = { ...session, start: newDateTime };
    this.store.appendAction({
      action: "reschedule_session",
      caller_id: actor.id,
      role: actor.role,
      created_at: this.store.data.meta.now,
      data: {
        session_id: session.session_id,
        student_id: student.student_id,
        new_datetime: newDateTime,
      },
    });
    session.start = newDateTime;
    return { session: publicSession(nextSession) };
  }

  escalateToCoach(actor, args) {
    validateArgs(args, ["student_id", "reason", "summary"]);
    const student = this.accessibleStudent(actor, args.student_id);
    const reason = validateString(args, "reason", {
      required: true,
      maxLength: 80,
    });
    const summary = validateString(args, "summary", {
      required: true,
      maxLength: 1200,
    });
    const coach = this.store.data.coaches.find(
      (item) => item.coach_id === student.coach_id,
    );
    if (
      !coach ||
      !coach.student_ids.some(
        (id) => canonicalId(id) === canonicalId(student.student_id),
      )
    ) {
      fail("not_found", "No assigned coach is available for this student.");
    }
    const taskId = `T-${String(1 + this.store.actions.filter((action) => action.action === "escalate_to_coach").length).padStart(4, "0")}`;
    this.store.appendAction({
      action: "escalate_to_coach",
      caller_id: actor.id,
      role: actor.role,
      created_at: this.store.data.meta.now,
      data: {
        task_id: taskId,
        student_id: student.student_id,
        coach_id: coach.coach_id,
        reason,
        summary,
      },
    });
    return {
      task: {
        task_id: taskId,
        student_id: student.student_id,
        coach_id: coach.coach_id,
        reason,
      },
    };
  }

  logFeedback(actor, args) {
    validateArgs(args, ["student_id", "text"]);
    const student = this.accessibleStudent(actor, args.student_id);
    const text = validateString(args, "text", {
      required: true,
      maxLength: 2000,
    });
    const feedbackId = `FB-${String(1 + this.store.actions.filter((action) => action.action === "log_feedback").length).padStart(4, "0")}`;
    this.store.appendAction({
      action: "log_feedback",
      caller_id: actor.id,
      role: actor.role,
      created_at: this.store.data.meta.now,
      data: { feedback_id: feedbackId, student_id: student.student_id, text },
    });
    return {
      feedback: { feedback_id: feedbackId, student_id: student.student_id },
    };
  }
}

export function asToolError(error) {
  if (error instanceof ToolError) return error;
  return new ToolError(
    "invalid_request",
    "The request could not be completed.",
  );
}

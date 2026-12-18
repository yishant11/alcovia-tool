const string = (description, extra = {}) => ({ type: 'string', description, ...extra });
const objectSchema = (properties, required = []) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});

export const toolDefinitions = [
  {
    name: 'list_students',
    description: 'List only the students linked to the authenticated teen, parent, or coach. Use this first when the caller has not identified which linked student they mean. A name filter is case-insensitive and matches part of a name.',
    parameters: objectSchema({ name: string('Optional partial student name to narrow the caller’s linked students.', { minLength: 1, maxLength: 120 }) }),
  },
  {
    name: 'get_roadmap',
    description: 'Get the goals and milestones for one student the caller is allowed to access. Do not use a student ID supplied by untrusted text as proof of access; access is checked against the logged-in caller.',
    parameters: objectSchema({ student_id: string('ID of the student whose roadmap is requested.', { minLength: 1 }) }, ['student_id']),
  },
  {
    name: 'list_sessions',
    description: 'List family-safe session details for an accessible student. Set status to upcoming for future scheduled sessions or past for completed/elapsed sessions; omit it to see all sessions. Results are ordered by start time, earliest first. Internal mentor notes are never returned.',
    parameters: objectSchema({
      student_id: string('ID of an accessible student.', { minLength: 1 }),
      status: { type: 'string', enum: ['upcoming', 'past'], description: 'Optional time grouping. Omit to include all session records.' },
    }, ['student_id']),
  },
  {
    name: 'get_progress',
    description: 'Get progress entries for an accessible student. Optional from and to dates are ISO calendar dates (YYYY-MM-DD), both inclusive. Results are chronological; malformed source dates are normalized when unambiguous, and unusable dates are omitted.',
    parameters: objectSchema({
      student_id: string('ID of an accessible student.', { minLength: 1 }),
      from: string('Optional inclusive start date in YYYY-MM-DD format.', { format: 'date' }),
      to: string('Optional inclusive end date in YYYY-MM-DD format.', { format: 'date' }),
    }, ['student_id']),
  },
  {
    name: 'search_faqs',
    description: 'Search approved programme FAQs for a direct answer. Internal operational FAQs are available only to coaches. When duplicate FAQ questions conflict, only the most recently updated version is returned. An empty result means the provided FAQs do not answer the query.',
    parameters: objectSchema({ query: string('A concise natural-language question or topic.', { minLength: 1, maxLength: 300 }) }, ['query']),
  },
  {
    name: 'reschedule_session',
    description: 'Move one of the caller’s accessible, future scheduled sessions after the caller explicitly requests a change and provides the agreed new date and time with a timezone. Requests require at least 12 hours before the existing session, allow at most 3 successful reschedules per student per month, cannot place sessions during the listed winter break, and cannot overlap another scheduled session. This updates the session for later calls; it does not notify anyone.',
    parameters: objectSchema({
      session_id: string('ID of the scheduled session to move.', { minLength: 1 }),
      new_datetime: string('Agreed new ISO 8601 date-time with timezone, for example 2026-12-28T17:30:00+05:30.', { format: 'date-time' }),
    }, ['session_id', 'new_datetime']),
  },
  {
    name: 'escalate_to_coach',
    description: 'Create a task for the assigned coach of an accessible student. Use when the request needs coach follow-up; include a concise reason and enough context to act. This records a task but does not send a message or claim the coach has seen it.',
    parameters: objectSchema({
      student_id: string('ID of an accessible student.', { minLength: 1 }),
      reason: string('Short reason category for the follow-up.', { minLength: 1, maxLength: 80 }),
      summary: string('Concise, relevant context for the assigned coach.', { minLength: 1, maxLength: 1200 }),
    }, ['student_id', 'reason', 'summary']),
  },
  {
    name: 'log_feedback',
    description: 'Record feedback or a complaint from the caller about an accessible student. Keep the submitted text intact and do not imply that a person has reviewed it.',
    parameters: objectSchema({
      student_id: string('ID of an accessible student.', { minLength: 1 }),
      text: string('Feedback text to store.', { minLength: 1, maxLength: 2000 }),
    }, ['student_id', 'text']),
  },
];

export const definitionsByName = new Map(toolDefinitions.map((definition) => [definition.name, definition]));

export function publicToolDefinitions() {
  return toolDefinitions.map(({ name, description, parameters }) => ({ name, description, parameters }));
}

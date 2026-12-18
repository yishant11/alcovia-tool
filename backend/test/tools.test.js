import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { afterEach } from 'node:test';
import { DataStore } from '../src/dataStore.js';
import { ToolService } from '../src/toolService.js';

const fixtures = new Set();

function createService() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'alcovia-tools-'));
  fixtures.add(directory);
  const store = new DataStore({ actionLogPath: path.join(directory, 'actions_log.jsonl') });
  return { store, service: new ToolService(store) };
}

function call(service, name, callerId, role, args = {}) {
  return service.run(name, { caller_id: callerId, role, args });
}

afterEach(() => {
  for (const directory of fixtures) fs.rmSync(directory, { recursive: true, force: true });
  fixtures.clear();
});

test('list_students returns only the signed-in identity’s linked students', () => {
  const { service } = createService();
  assert.deepEqual(call(service, 'list_students', 'P004', 'parent').students.map((student) => student.student_id), ['ST005', 'ST006']);
  assert.deepEqual(call(service, 'list_students', 'C01', 'coach').students.map((student) => student.student_id), ['ST001', 'ST002', 'ST005', 'ST008', 'ST012']);
  assert.deepEqual(call(service, 'list_students', 'ST001', 'teen', { name: '  ISHAAN ' }).students.map((student) => student.student_id), ['ST001']);
});

test('cross-student reads and forged role identities are forbidden', () => {
  const { service } = createService();
  assert.throws(() => call(service, 'get_roadmap', 'P001', 'parent', { student_id: 'ST002' }), { code: 'forbidden' });
  assert.throws(() => call(service, 'get_progress', 'ST001', 'parent', { student_id: 'ST001' }), { code: 'forbidden' });
  assert.throws(() => call(service, 'list_students', 'C99', 'coach'), { code: 'forbidden' });
});

test('roadmaps are returned only to an authorized caller', () => {
  const { service } = createService();
  const roadmap = call(service, 'get_roadmap', 'ST001', 'teen', { student_id: 'ST001' });
  assert.equal(roadmap.student_id, 'ST001');
  assert.equal(roadmap.goals.length, 2);
  assert.equal(roadmap.goals[0].milestones[0].status, 'done');
});

test('session responses are ordered and never expose internal notes', () => {
  const { service } = createService();
  const sessions = call(service, 'list_sessions', 'ST001', 'teen', { student_id: 'ST001', status: 'upcoming' }).sessions;
  assert.deepEqual(sessions.map((session) => session.session_id), ['S001', 'S016']);
  assert.equal(sessions[0].summary, null);
  assert.equal(Object.hasOwn(sessions[0], 'internal_note'), false);
  assert.equal(Object.hasOwn(sessions[0], 'mentor_id'), false);
});

test('past sessions handle a stale scheduled status using the dataset clock', () => {
  const { service } = createService();
  const sessions = call(service, 'list_sessions', 'P002', 'parent', { student_id: 'ST002', status: 'past' }).sessions;
  assert.ok(sessions.some((session) => session.session_id === 'S006'));
  assert.ok(sessions.every((session) => Date.parse(session.start) <= Date.parse('2026-12-21T10:00:00+05:30')));
});

test('progress normalizes day-first dates and keeps both date boundaries inclusive', () => {
  const { service } = createService();
  const entries = call(service, 'get_progress', 'P002', 'parent', {
    student_id: 'ST002', from: '2026-12-17', to: '2026-12-18',
  }).entries;
  assert.deepEqual(entries.map((entry) => [entry.log_id, entry.date]), [
    ['L006', '2026-12-17'],
    ['L057', '2026-12-18'],
  ]);
  assert.equal(Object.hasOwn(entries[0], 'logged_by'), false);
});

test('progress rejects invalid or reversed ranges', () => {
  const { service } = createService();
  assert.throws(() => call(service, 'get_progress', 'ST001', 'teen', { student_id: 'ST001', from: '2026-02-30' }), { code: 'invalid_request' });
  assert.throws(() => call(service, 'get_progress', 'ST001', 'teen', { student_id: 'ST001', from: '2026-12-18', to: '2026-12-17' }), { code: 'invalid_request' });
});

test('FAQ search returns the newest duplicate and hides internal material from families', () => {
  const { service } = createService();
  const parentResults = call(service, 'search_faqs', 'P001', 'parent', { query: 'how do I reschedule a session' }).results;
  assert.equal(parentResults[0].faq_id, 'F017');
  assert.equal(parentResults.some((faq) => faq.faq_id === 'F002'), false);
  assert.equal(call(service, 'search_faqs', 'P001', 'parent', { query: 'escalation SLA' }).results.length, 0);
  assert.equal(call(service, 'search_faqs', 'C01', 'coach', { query: 'escalation SLA' }).results[0].faq_id, 'F021');
});

test('a successful reschedule is logged and appears in later and restarted reads', () => {
  const { store, service } = createService();
  const result = call(service, 'reschedule_session', 'P014', 'parent', {
    session_id: 'S005', new_datetime: '2026-12-28T17:30:00+05:30',
  });
  assert.equal(result.session.start, '2026-12-28T17:30:00+05:30');
  assert.equal(store.actions.length, 1);
  assert.ok(call(service, 'list_sessions', 'P014', 'parent', { student_id: 'ST014', status: 'upcoming' }).sessions.some((session) => session.session_id === 'S005' && session.start === result.session.start));

  const restartedStore = new DataStore({ actionLogPath: store.actionLogPath });
  const restartedService = new ToolService(restartedStore);
  assert.equal(call(restartedService, 'list_sessions', 'P014', 'parent', { student_id: 'ST014' }).sessions.find((session) => session.session_id === 'S005').start, result.session.start);
});

test('rescheduling rejects unknown, past, too-soon, and winter-break choices', () => {
  const { service } = createService();
  assert.throws(() => call(service, 'reschedule_session', 'P014', 'parent', { session_id: 'S999', new_datetime: '2026-12-28T17:30:00+05:30' }), { code: 'not_found' });
  assert.throws(() => call(service, 'reschedule_session', 'P002', 'parent', { session_id: 'S006', new_datetime: '2026-12-28T17:30:00+05:30' }), { code: 'invalid_request' });
  assert.throws(() => call(service, 'reschedule_session', 'P014', 'parent', { session_id: 'S005', new_datetime: '2026-12-30T17:30:00+05:30' }), { code: 'invalid_request' });
});

test('actions require access to the student and create unique, minimal responses', () => {
  const { store, service } = createService();
  assert.throws(() => call(service, 'log_feedback', 'P001', 'parent', { student_id: 'ST002', text: 'Please call.' }), { code: 'forbidden' });
  const task = call(service, 'escalate_to_coach', 'P009', 'parent', { student_id: 'ST009', reason: 'mentor_change', summary: 'Timing conflict.' });
  const feedback = call(service, 'log_feedback', 'ST010', 'teen', { student_id: 'ST010', text: 'Workshop moved too fast.' });
  assert.deepEqual(task.task, { task_id: 'T-0001', student_id: 'ST009', coach_id: 'C02', reason: 'mentor_change' });
  assert.deepEqual(feedback.feedback, { feedback_id: 'FB-0001', student_id: 'ST010' });
  assert.equal(store.actions.length, 2);
});

test('argument validation refuses unknown fields and empty action content', () => {
  const { service } = createService();
  assert.throws(() => call(service, 'get_roadmap', 'ST001', 'teen', { student_id: 'ST001', include_phone: true }), { code: 'invalid_request' });
  assert.throws(() => call(service, 'log_feedback', 'ST001', 'teen', { student_id: 'ST001', text: '   ' }), { code: 'invalid_request' });
});

test('reset restores the source sessions and clears all action records', () => {
  const { store, service } = createService();
  call(service, 'reschedule_session', 'P014', 'parent', { session_id: 'S005', new_datetime: '2026-12-28T17:30:00+05:30' });
  store.reset();
  assert.equal(store.actions.length, 0);
  assert.equal(store.data.sessions.find((session) => session.session_id === 'S005').start, '2026-12-29T16:30:00+05:30');
  assert.equal(fs.readFileSync(store.actionLogPath, 'utf8'), '');
});

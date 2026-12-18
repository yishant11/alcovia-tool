import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(here, "../..");
const defaultDataDirectory = path.join(projectRoot, "data");
export const defaultActionLogPath = path.join(projectRoot, "actions_log.jsonl");

const sourceFiles = {
  students: "students.json",
  parents: "parents.json",
  coaches: "coaches.json",
  roadmaps: "roadmaps.json",
  sessions: "sessions.json",
  progress: "progress_logs.json",
  faqs: "faqs.json",
  meta: "meta.json",
};

function readJson(directory, file) {
  return JSON.parse(fs.readFileSync(path.join(directory, file), "utf8"));
}

function cleanDuplicateSessions(sessions) {
  const seen = new Set();
  return sessions.filter((session) => {
    const key = JSON.stringify(session);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export class DataStore {
  constructor({
    dataDirectory = defaultDataDirectory,
    actionLogPath = defaultActionLogPath,
  } = {}) {
    this.dataDirectory = dataDirectory;
    this.actionLogPath = actionLogPath;
    this.resetData();
    this.actions = this.readActions();
    this.replaySessionChanges();
  }

  resetData() {
    this.data = Object.fromEntries(
      Object.entries(sourceFiles).map(([key, file]) => [
        key,
        readJson(this.dataDirectory, file),
      ]),
    );
    this.data.sessions = cleanDuplicateSessions(this.data.sessions);
  }

  readActions() {
    if (!fs.existsSync(this.actionLogPath)) return [];
    return fs
      .readFileSync(this.actionLogPath, "utf8")
      .split(/\r?\n/)
      .filter(Boolean)
      .flatMap((line) => {
        try {
          const entry = JSON.parse(line);
          return entry && typeof entry.action === "string" ? [entry] : [];
        } catch {
          return [];
        }
      });
  }

  replaySessionChanges() {
    for (const action of this.actions) {
      if (action.action !== "reschedule_session") continue;
      const sessionId = action.data?.session_id;
      const newDateTime = action.data?.new_datetime;
      const session = this.data.sessions.find(
        (item) => item.session_id === sessionId,
      );
      if (session && typeof newDateTime === "string")
        session.start = newDateTime;
    }
  }

  appendAction(action) {
    fs.appendFileSync(
      this.actionLogPath,
      `${JSON.stringify(action)}\n`,
      "utf8",
    );
    this.actions.push(action);
  }

  reset() {
    this.resetData();
    this.actions = [];
    fs.writeFileSync(this.actionLogPath, "", "utf8");
  }
}

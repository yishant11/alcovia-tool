import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { apiUrl } from "./api.js";
import "./styles.css";

const initialActor = { caller_id: "P014", role: "parent" };

function Icon({ name }) {
  const paths = {
    grid: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
        <rect x="14" y="14" width="7" height="7" rx="1" />
      </>
    ),
    search: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-4-4" />
      </>
    ),
    route: (
      <>
        <circle cx="6" cy="6" r="2" />
        <circle cx="18" cy="18" r="2" />
        <path d="M8 6h5a3 3 0 0 1 0 6h-2a3 3 0 0 0 0 6h5" />
      </>
    ),
    calendar: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M16 3v4M8 3v4M3 11h18" />
      </>
    ),
    activity: (
      <>
        <path d="M3 12h4l3-8 4 16 3-8h4" />
      </>
    ),
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    arrow: (
      <>
        <path d="M7 17 17 7M7 7h10v10" />
      </>
    ),
    check: <path d="m5 12 4 4L19 6" />,
    shield: (
      <>
        <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" />
        <path d="m9 12 2 2 4-4" />
      </>
    ),
    refresh: (
      <>
        <path d="M20 7v5h-5M4 17v-5h5" />
        <path d="M5.6 9a7 7 0 0 1 11.5-2L20 12M4 12l2.9 5a7 7 0 0 0 11.5-2" />
      </>
    ),
    play: <path d="m8 5 11 7-11 7z" />,
  };
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name] ?? paths.grid}
    </svg>
  );
}

function App() {
  const [tools, setTools] = useState([]);
  const [selected, setSelected] = useState("list_students");
  const [actor, setActor] = useState(initialActor);
  const [values, setValues] = useState({});
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [connection, setConnection] = useState("checking");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    fetch(apiUrl("/tools"))
      .then(async (response) => {
        if (!response.ok) throw new Error("API unavailable");
        const payload = await response.json();
        setTools(payload.tools ?? []);
        setConnection("connected");
      })
      .catch(() => setConnection("offline"));
  }, []);

  const tool = tools.find((item) => item.name === selected);
  const properties = tool?.parameters?.properties ?? {};
  const required = tool?.parameters?.required ?? [];
  const isAction = [
    "reschedule_session",
    "escalate_to_coach",
    "log_feedback",
  ].includes(selected);

  useEffect(() => setValues({}), [selected]);

  const requestPreview = useMemo(
    () => ({
      caller_id: actor.caller_id,
      role: actor.role,
      args: Object.fromEntries(
        Object.entries(values).filter(([, value]) => value !== ""),
      ),
    }),
    [actor, values],
  );

  async function runTool(event) {
    event.preventDefault();
    if (!actor.caller_id.trim())
      return setNotice("Enter a caller ID to run this tool.");
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch(apiUrl(`/tools/${selected}`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestPreview),
      });
      const payload = await response.json();
      setResult({ status: response.status, payload });
    } catch {
      setResult({
        status: 0,
        payload: {
          ok: false,
          error: {
            code: "connection_error",
            message: "Could not reach the API. Start the backend on port 3001.",
          },
        },
      });
    } finally {
      setBusy(false);
    }
  }

  async function resetData() {
    if (
      !window.confirm("Reset the original dataset and clear actions_log.jsonl?")
    )
      return;
    setBusy(true);
    try {
      const response = await fetch(apiUrl("/reset"), { method: "POST" });
      setResult({ status: response.status, payload: await response.json() });
      setNotice(
        response.ok
          ? "Data restored to the original snapshot."
          : "Reset could not be completed.",
      );
    } catch {
      setNotice("Could not reach the API to reset the data.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <a className="brand" href="#top" aria-label="Alcovia tools home">
          <span className="brand-mark">
            <span />
          </span>
          <span className="brand-name">
            alcovia<span>TOOLS</span>
          </span>
        </a>
        <div className="side-label">WORKSPACE</div>
        <button className="nav-item selected">
          <Icon name="grid" />
          <span>Tool console</span>
          <span className="nav-dot" />
        </button>
        <div className="side-label tools-label">
          AVAILABLE TOOLS{" "}
          <span>{tools.length.toString().padStart(2, "0")}</span>
        </div>
        <nav className="tool-nav" aria-label="Available tools">
          {tools.map((item) => (
            <button
              key={item.name}
              className={`tool-nav-item ${selected === item.name ? "active" : ""}`}
              onClick={() => setSelected(item.name)}
            >
              <Icon
                name={
                  item.name === "search_faqs"
                    ? "search"
                    : item.name === "get_roadmap"
                      ? "route"
                      : item.name === "list_sessions"
                        ? "calendar"
                        : item.name === "get_progress"
                          ? "activity"
                          : item.name === "reschedule_session"
                            ? "clock"
                            : "arrow"
                }
              />
              <span>{item.name}</span>
              {[
                "reschedule_session",
                "escalate_to_coach",
                "log_feedback",
              ].includes(item.name) && <i className="action-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="privacy-card">
            <span className="privacy-icon">
              <Icon name="shield" />
            </span>
            <div>
              <strong>Privacy enforced</strong>
              <p>Every request is scoped to the signed-in caller.</p>
            </div>
          </div>
          <button className="reset-button" onClick={resetData} disabled={busy}>
            <Icon name="refresh" /> Reset sample data
          </button>
          <div className="side-foot">
            <span>ALCOVIA INTERNAL SYSTEMS</span>
            <span>v1.0.0</span>
          </div>
        </div>
      </aside>

      <main id="top" className="main">
        <header className="topbar">
          <div className="breadcrumb">
            <span>Workspace</span>
            <b>/</b>
            <strong>Tool console</strong>
          </div>
          <div className={`connection ${connection}`}>
            <i />
            {connection === "connected"
              ? "API connected"
              : connection === "offline"
                ? "API offline"
                : "Connecting"}
          </div>
        </header>

        <section className="intro">
          <div className="eyebrow">
            <span className="eyebrow-line" /> SAFE BY DESIGN{" "}
            <span className="eyebrow-line" />
          </div>
          <h1>
            The tools behind
            <br />
            <em>the assistant.</em>
          </h1>
          <p>
            Explore the Alcovia tool layer. Every call is checked against the
            caller’s role and student relationships before data is returned or
            an action is recorded.
          </p>
          <div className="intro-meta">
            <span>
              <Icon name="shield" /> Relationship-scoped access
            </span>
            <span className="meta-divider" />
            <span>
              <Icon name="clock" /> Dataset time · 21 Dec 2026
            </span>
          </div>
        </section>

        <section className="console-layout">
          <div className="request-column">
            <div className="section-heading">
              <div>
                <span className="section-kicker">01 / CONFIGURE</span>
                <h2>Make a tool call</h2>
              </div>
              <span className={`kind-badge ${isAction ? "action" : ""}`}>
                <i />
                {isAction ? "ACTION" : "READ ONLY"}
              </span>
            </div>
            <form className="request-card" onSubmit={runTool}>
              <div className="card-topline">
                <span className="method">POST</span>
                <code>/tools/{selected}</code>
                <span className="card-lock">
                  <Icon name="shield" /> SCOPED
                </span>
              </div>
              <div className="form-section">
                <div className="form-section-title">
                  <span className="step-number">A</span>
                  <div>
                    <strong>Caller identity</strong>
                    <small>Sent with every request</small>
                  </div>
                </div>
                <div className="identity-grid">
                  <label className="field">
                    <span>Caller ID</span>
                    <input
                      value={actor.caller_id}
                      onChange={(event) =>
                        setActor({ ...actor, caller_id: event.target.value })
                      }
                      placeholder="e.g. P014"
                      autoComplete="off"
                    />
                  </label>
                  <label className="field">
                    <span>Role</span>
                    <select
                      value={actor.role}
                      onChange={(event) =>
                        setActor({ ...actor, role: event.target.value })
                      }
                    >
                      <option value="teen">Teen</option>
                      <option value="parent">Parent</option>
                      <option value="coach">Coach</option>
                    </select>
                  </label>
                </div>
                <div className="hint">
                  <span>i</span> Use a dataset identity, such as{" "}
                  <code>P014</code>, <code>ST001</code> or <code>C01</code>.
                </div>
              </div>

              <div className="form-section args-section">
                <div className="form-section-title">
                  <span className="step-number">B</span>
                  <div>
                    <strong>Tool arguments</strong>
                    <small>Defined by the tool schema</small>
                  </div>
                </div>
                {tool ? (
                  <div className="args-grid">
                    {Object.entries(properties).map(([key, schema]) => (
                      <label
                        className={`field ${schema.type === "string" && !schema.enum && (schema.maxLength ?? 0) > 500 ? "wide" : ""}`}
                        key={key}
                      >
                        <span>
                          {key.replaceAll("_", " ")}
                          {required.includes(key) ? (
                            <b className="required">REQUIRED</b>
                          ) : (
                            <b className="optional">OPTIONAL</b>
                          )}
                        </span>
                        {schema.enum ? (
                          <select
                            value={values[key] ?? ""}
                            onChange={(event) =>
                              setValues({
                                ...values,
                                [key]: event.target.value,
                              })
                            }
                          >
                            <option value="">Choose…</option>
                            {schema.enum.map((option) => (
                              <option key={option} value={option}>
                                {option}
                              </option>
                            ))}
                          </select>
                        ) : schema.maxLength > 500 ? (
                          <textarea
                            rows="3"
                            value={values[key] ?? ""}
                            onChange={(event) =>
                              setValues({
                                ...values,
                                [key]: event.target.value,
                              })
                            }
                            placeholder={schema.description}
                          />
                        ) : (
                          <input
                            value={values[key] ?? ""}
                            onChange={(event) =>
                              setValues({
                                ...values,
                                [key]: event.target.value,
                              })
                            }
                            placeholder={schema.description}
                          />
                        )}
                        <small className="field-help">
                          {schema.description}
                        </small>
                      </label>
                    ))}
                  </div>
                ) : (
                  <div className="empty-schema">Tool schema is loading…</div>
                )}
              </div>

              <div className="submit-row">
                <span>
                  <Icon name="shield" /> Access checked on the server
                </span>
                <button className="run-button" disabled={busy || !tool}>
                  <Icon name="play" />
                  {busy ? "Working…" : "Run tool"}
                </button>
              </div>
            </form>
            {notice && (
              <div className="notice" role="status">
                {notice}
              </div>
            )}
          </div>

          <aside className="response-column">
            <div className="section-heading">
              <div>
                <span className="section-kicker">02 / INSPECT</span>
                <h2>Response</h2>
              </div>
              <span className="response-live">
                <i /> LIVE
              </span>
            </div>
            <div className="response-card">
              <div className="response-top">
                <span>JSON OUTPUT</span>
                {result && (
                  <span
                    className={`http-status ${result.payload.ok ? "success" : "failure"}`}
                  >
                    <i />
                    {result.status ? `HTTP ${result.status}` : "OFFLINE"}
                  </span>
                )}
              </div>
              {result ? (
                <pre className="output">
                  <code>{JSON.stringify(result.payload, null, 2)}</code>
                </pre>
              ) : (
                <div className="response-empty">
                  <div className="response-orbit">
                    <span>
                      <Icon name="play" />
                    </span>
                  </div>
                  <strong>Ready when you are</strong>
                  <p>
                    Run a tool to inspect its response. Errors include a
                    machine-readable code for the assistant.
                  </p>
                </div>
              )}
              <div className="response-foot">
                <span>
                  <i />{" "}
                  {result
                    ? result.payload.ok
                      ? "CALL COMPLETED"
                      : "CALL REFUSED"
                    : "AWAITING REQUEST"}
                </span>
                <span>APPLICATION/JSON</span>
              </div>
            </div>
            <div className="guardrail-note">
              <span className="guardrail-check">
                <Icon name="check" />
              </span>
              <p>
                <strong>Rules live in the tool layer.</strong> Caller text can’t
                grant access, change roles, or bypass action checks.
              </p>
              <Icon name="arrow" />
            </div>
          </aside>
        </section>

        <footer className="page-footer">
          <span>ALCOVIA · AMBITION, BUILT TOGETHER</span>
          <span>
            TOOLS API <b>●</b> LOCAL DEVELOPMENT
          </span>
        </footer>
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

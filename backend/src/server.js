import http from "node:http";
import { DataStore } from "./dataStore.js";
import { ToolError } from "./errors.js";
import { publicToolDefinitions } from "./toolDefinitions.js";
import { ToolService } from "./toolService.js";

const PORT = Number(process.env.PORT) || 3001;
const MAX_BODY_BYTES = 64 * 1024;
const configuredOrigins = (process.env.FRONTEND_ORIGIN ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const allowedOrigins = new Set(
  [
    ...(configuredOrigins.length
      ? []
      : ["http://localhost:5173", "http://127.0.0.1:5173"]),
    ...configuredOrigins,
  ]
    .map((origin) => {
      try {
        const url = new URL(origin);
        return ["http:", "https:"].includes(url.protocol) ? url.origin : null;
      } catch {
        return null;
      }
    })
    .filter(Boolean),
);
const store = new DataStore();
const service = new ToolService(store);

function applyCors(request, response) {
  response.setHeader("Vary", "Origin");
  const origin = request.headers.origin;
  if (!origin) return true;

  let normalizedOrigin;
  try {
    normalizedOrigin = new URL(origin).origin;
  } catch {
    return false;
  }
  if (!allowedOrigins.has(normalizedOrigin)) return false;

  response.setHeader("Access-Control-Allow-Origin", normalizedOrigin);
  response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  response.setHeader("Access-Control-Allow-Headers", "Content-Type");
  response.setHeader("Access-Control-Max-Age", "600");
  return true;
}

const json = (response, statusCode, payload) => {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(JSON.stringify(payload));
};

async function readBody(request) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES)
      throw new ToolError("invalid_request", "Request body is too large.");
    chunks.push(chunk);
  }
  if (size === 0)
    throw new ToolError("invalid_request", "A JSON request body is required.");
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new ToolError(
      "invalid_request",
      "Request body must contain valid JSON.",
    );
  }
}

const statusFor = (code) =>
  ({
    forbidden: 403,
    not_found: 404,
    invalid_request: 400,
    needs_clarification: 409,
  })[code] ?? 400;

const server = http.createServer(async (request, response) => {
  const url = new URL(
    request.url,
    `http://${request.headers.host ?? "localhost"}`,
  );
  const originAllowed = applyCors(request, response);
  if (request.method === "OPTIONS") {
    if (!originAllowed) {
      json(response, 403, {
        ok: false,
        error: { code: "forbidden", message: "Origin is not allowed." },
      });
      return;
    }
    response.writeHead(204);
    response.end();
    return;
  }
  if (!originAllowed) {
    json(response, 403, {
      ok: false,
      error: { code: "forbidden", message: "Origin is not allowed." },
    });
    return;
  }
  if (request.method === "GET" && url.pathname === "/tools") {
    json(response, 200, { tools: publicToolDefinitions() });
    return;
  }
  if (request.method === "POST" && url.pathname === "/reset") {
    try {
      store.reset();
      json(response, 200, { ok: true, data: { reset: true } });
    } catch {
      json(response, 500, {
        ok: false,
        error: {
          code: "invalid_request",
          message: "Could not reset the data store.",
        },
      });
    }
    return;
  }
  if (request.method === "POST" && url.pathname.startsWith("/tools/")) {
    const toolName = decodeURIComponent(url.pathname.slice("/tools/".length));
    try {
      const body = await readBody(request);
      const data = service.run(toolName, body);
      json(response, 200, { ok: true, data });
    } catch (error) {
      const known =
        error instanceof ToolError
          ? error
          : new ToolError(
              "invalid_request",
              "The request could not be completed.",
            );
      json(response, statusFor(known.code), {
        ok: false,
        error: { code: known.code, message: known.message },
      });
    }
    return;
  }
  if (request.method === "GET" && url.pathname === "/health") {
    json(response, 200, { ok: true, data: { status: "ready" } });
    return;
  }
  json(response, 404, {
    ok: false,
    error: { code: "not_found", message: "Route not found." },
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Alcovia Tools API listening on http://localhost:${PORT}`);
});

function shutdown() {
  server.close(() => process.exit(0));
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

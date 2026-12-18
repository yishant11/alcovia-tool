import http from "node:http";
import { DataStore } from "./dataStore.js";
import { ToolError } from "./errors.js";
import { publicToolDefinitions } from "./toolDefinitions.js";
import { ToolService } from "./toolService.js";

const PORT = Number(process.env.PORT) || 3001;
const MAX_BODY_BYTES = 64 * 1024;
const store = new DataStore();
const service = new ToolService(store);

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

server.listen(PORT, () => {
  console.log(`Alcovia Tools API listening on http://localhost:${PORT}`);
});

function shutdown() {
  server.close(() => process.exit(0));
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

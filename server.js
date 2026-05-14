import http from "node:http";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.join(__dirname, "public");
const dataDir = path.join(__dirname, "data");
const knowledgeBasePath = path.join(dataDir, "knowledge-base.json");
const tableKnowledgeBasePath = path.join(dataDir, "table-knowledge-base.json");
const dashboardsDir = path.join(dataDir, "dashboards");

loadDotEnv(path.join(__dirname, ".env"));

const port = Number(process.env.PORT || 4173);
const openaiModel = process.env.OPENAI_MODEL || "gpt-5.5";

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml; charset=utf-8"
};

export function createAppServer() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", `http://${req.headers.host}`);

      if (req.method === "GET" && url.pathname === "/api/status") {
        return sendJson(res, {
          ok: true,
          hasOpenAIKey: Boolean(process.env.OPENAI_API_KEY),
          model: openaiModel,
          knowledgeBasePath,
          tableKnowledgeBasePath,
          dashboardsDir
        });
      }

      if (req.method === "GET" && url.pathname === "/api/dashboards") {
        return sendJson(res, await listDashboards());
      }

      if (req.method === "POST" && url.pathname === "/api/dashboards") {
        const body = await readJson(req);
        return sendJson(res, await createDashboard(body));
      }

      const dashboardMatch = url.pathname.match(/^\/api\/dashboards\/([^/]+)(?:\/([^/]+))?$/);
      if (dashboardMatch) {
        const dashboardId = decodeURIComponent(dashboardMatch[1]);
        const section = dashboardMatch[2] || "";
        if (req.method === "DELETE" && !section) {
          return sendJson(res, await deleteDashboard(dashboardId));
        }
        if (req.method === "GET" && !section) {
          return sendJson(res, await readDashboardBundle(dashboardId));
        }
        if (req.method === "POST" && section === "workspace") {
          const body = await readJson(req);
          return sendJson(res, await writeDashboardWorkspace(dashboardId, body));
        }
        if (req.method === "GET" && section === "ai-context") {
          return sendJson(res, await readDashboardAiContext(dashboardId));
        }
        if (req.method === "POST" && section === "ai-context") {
          const body = await readJson(req);
          return sendJson(res, await appendDashboardAiContext(dashboardId, body));
        }
      }

      if (req.method === "GET" && url.pathname === "/api/knowledge-base") {
        return sendJson(res, await readKnowledgeBase());
      }

      if (req.method === "POST" && url.pathname === "/api/knowledge-base") {
        const body = await readJson(req);
        return sendJson(res, await writeKnowledgeBase(body));
      }

      if (req.method === "GET" && url.pathname === "/api/table-knowledge-base") {
        return sendJson(res, await readTableKnowledgeBase());
      }

      if (req.method === "POST" && url.pathname === "/api/table-knowledge-base/check") {
        const body = await readJson(req);
        return sendJson(res, await checkTableKnowledge(body));
      }

      if (req.method === "POST" && url.pathname === "/api/table-knowledge-base/upsert") {
        const body = await readJson(req);
        return sendJson(res, await upsertTableKnowledge(body));
      }

      if (req.method === "POST" && url.pathname === "/api/table-knowledge-base/profile") {
        const body = await readJson(req);
        return sendJson(res, await saveTableKnowledgeProfile(body));
      }

      if (req.method === "POST" && url.pathname === "/api/ai/parse-metric") {
        const body = await readJson(req);
        return sendJson(res, await parseMetric(body));
      }

      if (req.method === "POST" && url.pathname === "/api/ai/parse-schema") {
        const body = await readJson(req);
        return sendJson(res, await parseSchema(body));
      }

      if (req.method === "POST" && url.pathname === "/api/ai/parse-requirement") {
        const body = await readJson(req);
        return sendJson(res, await parseRequirement(body));
      }

      if (req.method === "POST" && url.pathname === "/api/ai/chat") {
        const body = await readJson(req);
        return sendJson(res, await chatWithAssistant(body));
      }

      if (req.method === "POST" && url.pathname === "/api/ai/generate-sql") {
        const body = await readJson(req);
        return sendJson(res, await generateSqlWithAi(body));
      }

      if (req.method === "POST" && url.pathname === "/api/ai/review-sql") {
        const body = await readJson(req);
        return sendJson(res, await reviewSql(body));
      }

      if (req.method !== "GET") {
        return sendJson(res, { error: "Method not allowed" }, 405);
      }

      await serveStatic(url.pathname, res);
    } catch (error) {
      console.error(error);
      sendJson(res, { error: error.message || "Unexpected server error" }, 500);
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const server = createAppServer();
  server.listen(port, () => {
    console.log(`SQL BI Assistant running at http://localhost:${port}`);
  });
}

async function serveStatic(urlPath, res) {
  const normalizedPath = decodeURIComponent(urlPath === "/" ? "/index.html" : urlPath);
  const safePath = path.normalize(normalizedPath).replace(/^(\.\.[/\\])+/, "");
  const filePath = path.join(publicDir, safePath);

  if (!filePath.startsWith(publicDir)) {
    return sendText(res, "Forbidden", 403, "text/plain; charset=utf-8");
  }

  try {
    const content = await readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    sendBuffer(res, content, 200, mimeTypes[ext] || "application/octet-stream");
  } catch {
    sendText(res, "Not found", 404, "text/plain; charset=utf-8");
  }
}

async function readKnowledgeBase() {
  try {
    const content = await readFile(knowledgeBasePath, "utf8");
    const parsed = JSON.parse(content);
    return normalizeKnowledgeBase(parsed);
  } catch {
    const empty = normalizeKnowledgeBase({});
    await writeKnowledgeBase(empty);
    return empty;
  }
}

async function writeKnowledgeBase(payload) {
  const data = normalizeKnowledgeBase(payload);
  data.updatedAt = new Date().toISOString();
  await mkdir(dataDir, { recursive: true });
  await writeFile(knowledgeBasePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  return data;
}

function normalizeKnowledgeBase(payload) {
  const workspace = payload.workspace && typeof payload.workspace === "object"
    ? payload.workspace
    : payload;

  const tables = Array.isArray(workspace.tables)
    ? workspace.tables.map(normalizeTable).filter((table) => table.name)
    : [];

  return {
    version: 1,
    updatedAt: typeof payload.updatedAt === "string" ? payload.updatedAt : "",
    notes: Array.isArray(payload.notes) ? payload.notes.map(String) : [],
    workspace: {
      tables,
      primaryTableId: String(workspace.primaryTableId || tables[0]?.id || ""),
      joins: normalizeJoins(workspace.joins, tables),
      blocks: normalizeSavedBlocks(workspace.blocks),
      shelves: normalizeShelves(workspace.shelves),
      metricConfigs: normalizeMetricConfigs(workspace.metricConfigs),
      filterConfigs: normalizeFilterConfigs(workspace.filterConfigs),
      parameterConfigs: normalizeParameterConfigs(workspace.parameterConfigs),
      havingConfigs: normalizeHavingConfigs(workspace.havingConfigs),
      requirementText: String(workspace.requirementText || ""),
      requirementPlan: normalizeSavedRequirementPlan(workspace.requirementPlan),
      previewMode: workspace.previewMode === "table" ? "table" : "auto",
      sqlDialect: normalizeSqlDialect(workspace.sqlDialect)
    }
  };
}

async function listDashboards() {
  await ensureDashboardRoot();
  const entries = await readdir(dashboardsDir, { withFileTypes: true });
  const dashboards = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    try {
      const meta = await readDashboardMeta(entry.name);
      dashboards.push(meta);
    } catch {
      // Ignore malformed dashboard folders so one bad draft does not break the app.
    }
  }

  if (!dashboards.length) {
    const created = await createDashboard({ name: "默认看板", workspace: (await readKnowledgeBase()).workspace });
    return {
      ok: true,
      dashboards: [created.meta],
      currentDashboardId: created.meta.id,
      dashboardsDir
    };
  }

  dashboards.sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)));
  return {
    ok: true,
    dashboards,
    currentDashboardId: dashboards[0]?.id || "",
    dashboardsDir
  };
}

async function createDashboard(body = {}) {
  await ensureDashboardRoot();
  const name = sanitizeDashboardName(body.name || "未命名看板");
  const id = await uniqueDashboardId(name);
  const now = new Date().toISOString();
  const folder = dashboardPath(id);
  const meta = {
    id,
    name,
    folderName: id,
    createdAt: now,
    updatedAt: now
  };
  const workspace = normalizeKnowledgeBase({ workspace: body.workspace || emptyDashboardWorkspace() }).workspace;
  const aiContext = normalizeDashboardAiContext({});

  await mkdir(folder, { recursive: true });
  await writeJson(path.join(folder, "meta.json"), meta);
  await writeJson(path.join(folder, "workspace.json"), { version: 1, updatedAt: now, workspace });
  await writeJson(path.join(folder, "ai-context.json"), aiContext);

  return {
    ok: true,
    meta,
    workspace,
    aiContext,
    folderPath: folder
  };
}

async function readDashboardBundle(id) {
  const meta = await readDashboardMeta(id);
  const workspace = await readDashboardWorkspace(id);
  const aiContext = await readDashboardAiContext(id);
  return {
    ok: true,
    meta,
    workspace,
    aiContext,
    folderPath: dashboardPath(id)
  };
}

async function deleteDashboard(id) {
  await ensureDashboardRoot();
  const safeId = safeDashboardId(id);
  const folder = dashboardPath(safeId);
  const meta = await readDashboardMeta(safeId).catch(() => ({
    id: safeId,
    name: safeId,
    folderName: safeId
  }));

  await rm(folder, { recursive: true, force: true });
  const list = await listDashboards();
  return {
    ...list,
    ok: true,
    deleted: meta
  };
}

async function readDashboardMeta(id) {
  const folder = dashboardPath(id);
  const parsed = JSON.parse(await readFile(path.join(folder, "meta.json"), "utf8"));
  return normalizeDashboardMeta(parsed, id);
}

async function readDashboardWorkspace(id) {
  const folder = dashboardPath(id);
  try {
    const parsed = JSON.parse(await readFile(path.join(folder, "workspace.json"), "utf8"));
    return normalizeKnowledgeBase(parsed.workspace ? parsed : { workspace: parsed }).workspace;
  } catch {
    const workspace = emptyDashboardWorkspace();
    await writeJson(path.join(folder, "workspace.json"), {
      version: 1,
      updatedAt: new Date().toISOString(),
      workspace
    });
    return workspace;
  }
}

async function writeDashboardWorkspace(id, payload) {
  const folder = dashboardPath(id);
  const meta = await readDashboardMeta(id);
  const workspace = normalizeKnowledgeBase(payload).workspace;
  const now = new Date().toISOString();
  const nextMeta = { ...meta, updatedAt: now };
  await writeJson(path.join(folder, "workspace.json"), { version: 1, updatedAt: now, workspace });
  await writeJson(path.join(folder, "meta.json"), nextMeta);
  return {
    ok: true,
    meta: nextMeta,
    workspace,
    updatedAt: now,
    folderPath: folder
  };
}

async function readDashboardAiContext(id) {
  const folder = dashboardPath(id);
  try {
    return normalizeDashboardAiContext(JSON.parse(await readFile(path.join(folder, "ai-context.json"), "utf8")));
  } catch {
    const empty = normalizeDashboardAiContext({});
    await writeJson(path.join(folder, "ai-context.json"), empty);
    return empty;
  }
}

async function appendDashboardAiContext(id, body = {}) {
  const folder = dashboardPath(id);
  const context = await readDashboardAiContext(id);
  const entries = normalizeAiContextEntries(body.entries || body.messages || []);
  if (!entries.length) {
    return { ok: true, ...context, folderPath: folder };
  }

  const now = new Date().toISOString();
  const next = normalizeDashboardAiContext({
    ...context,
    updatedAt: now,
    messages: [...context.messages, ...entries].slice(-120)
  });
  await writeJson(path.join(folder, "ai-context.json"), next);

  const meta = await readDashboardMeta(id);
  await writeJson(path.join(folder, "meta.json"), { ...meta, updatedAt: now });

  return {
    ok: true,
    ...next,
    folderPath: folder
  };
}

async function saveDashboardChatTurn(dashboardId, question, response, context = {}) {
  if (!dashboardId || !question || !response?.answer) return;
  try {
    await appendDashboardAiContext(dashboardId, {
      entries: [
        {
          role: "user",
          kind: "question",
          content: question
        },
        {
          role: "assistant",
          kind: "answer",
          content: response.answer,
          source: response.source || "",
          actions: Array.isArray(response.actions) ? response.actions : [],
          sql: context.sql || ""
        }
      ]
    });
  } catch (error) {
    console.warn(`Failed to save dashboard AI context: ${error.message}`);
  }
}

function normalizeDashboardAiContext(payload) {
  return {
    version: 1,
    updatedAt: typeof payload.updatedAt === "string" ? payload.updatedAt : "",
    messages: normalizeAiContextEntries(payload.messages)
  };
}

function normalizeSavedRequirementPlan(plan) {
  if (!plan || typeof plan !== "object" || Array.isArray(plan)) return null;
  return {
    source: String(plan.source || ""),
    title: String(plan.title || ""),
    summary: String(plan.summary || ""),
    grain: String(plan.grain || ""),
    needsConfirmation: Boolean(plan.needsConfirmation),
    confirmationKey: String(plan.confirmationKey || ""),
    confirmationQuestion: String(plan.confirmationQuestion || ""),
    confirmationOptions: Array.isArray(plan.confirmationOptions) ? plan.confirmationOptions.map(String).filter(Boolean) : [],
    suggestions: Array.isArray(plan.suggestions)
      ? plan.suggestions.map((item) => ({
        zone: String(item.zone || ""),
        name: String(item.name || ""),
        expression: String(item.expression || ""),
        type: String(item.type || ""),
        aggregation: normalizeAggregation(item.aggregation),
        operator: String(item.operator || ""),
        value: String(item.value || ""),
        value2: String(item.value2 || ""),
        parameterMode: normalizeParameterMode(item.parameterMode),
        parameterName: sanitizeParameterName(item.parameterName || ""),
        reason: String(item.reason || ""),
        confidence: clampConfidence(item.confidence)
      })).filter((item) => item.zone && item.name && item.expression)
      : [],
    questions: Array.isArray(plan.questions) ? plan.questions.map(String).filter(Boolean) : [],
    notes: String(plan.notes || "")
  };
}

function normalizeAiContextEntries(entries) {
  if (!Array.isArray(entries)) return [];
  return entries
    .map((entry) => ({
      id: String(entry.id || `ctx_${Date.now()}_${Math.random().toString(16).slice(2)}`),
      role: ["user", "assistant", "system"].includes(entry.role) ? entry.role : "assistant",
      kind: String(entry.kind || "note").trim() || "note",
      content: String(entry.content || "").trim(),
      source: String(entry.source || "").trim(),
      sql: String(entry.sql || "").trim(),
      actions: Array.isArray(entry.actions) ? entry.actions : [],
      createdAt: String(entry.createdAt || new Date().toISOString())
    }))
    .filter((entry) => entry.content);
}

function normalizeDashboardMeta(meta, fallbackId) {
  const id = safeDashboardId(meta.id || fallbackId);
  return {
    id,
    name: sanitizeDashboardName(meta.name || "未命名看板"),
    folderName: String(meta.folderName || id),
    createdAt: String(meta.createdAt || ""),
    updatedAt: String(meta.updatedAt || meta.createdAt || "")
  };
}

function emptyDashboardWorkspace() {
  return {
    tables: [],
    primaryTableId: "",
    joins: [],
    blocks: [],
    shelves: normalizeShelves({}),
    metricConfigs: {},
    filterConfigs: {},
    parameterConfigs: {},
    havingConfigs: {},
    previewMode: "auto",
    sqlDialect: "adb"
  };
}

async function ensureDashboardRoot() {
  await mkdir(dashboardsDir, { recursive: true });
}

async function uniqueDashboardId(name) {
  const base = `${new Date().toISOString().slice(0, 10)}-${slugifyDashboardName(name)}`;
  let id = base;
  let index = 2;
  while (await pathExists(dashboardPath(id))) {
    id = `${base}-${index}`;
    index += 1;
  }
  return id;
}

async function pathExists(targetPath) {
  try {
    await readFile(path.join(targetPath, "meta.json"), "utf8");
    return true;
  } catch {
    return false;
  }
}

function dashboardPath(id) {
  return path.join(dashboardsDir, safeDashboardId(id));
}

function safeDashboardId(id) {
  const safe = String(id || "").replace(/[^a-zA-Z0-9._\-\u4e00-\u9fa5]/g, "_").replace(/^_+|_+$/g, "");
  if (!safe || safe === "." || safe === "..") {
    throw new Error("无效看板 ID");
  }
  return safe;
}

function sanitizeDashboardName(name) {
  return String(name || "未命名看板").trim().replace(/[<>:"/\\|?*\x00-\x1F]/g, "_").slice(0, 80) || "未命名看板";
}

function slugifyDashboardName(name) {
  return sanitizeDashboardName(name)
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-zA-Z0-9._\-\u4e00-\u9fa5]/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 46) || "dashboard";
}

async function writeJson(filePath, data) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

async function readTableKnowledgeBase() {
  try {
    const content = await readFile(tableKnowledgeBasePath, "utf8");
    return normalizeTableKnowledgeBase(JSON.parse(content));
  } catch {
    const empty = normalizeTableKnowledgeBase({});
    await writeTableKnowledgeBase(empty);
    return empty;
  }
}

async function writeTableKnowledgeBase(payload) {
  const data = normalizeTableKnowledgeBase(payload);
  data.updatedAt = new Date().toISOString();
  await mkdir(dataDir, { recursive: true });
  await writeFile(tableKnowledgeBasePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  return data;
}

async function checkTableKnowledge(body) {
  const library = await readTableKnowledgeBase();
  const tables = normalizeKnowledgeTables(body.tables);
  const existingNames = new Set(library.tables.map((table) => normalizeTableKey(table.name)));
  const newTables = tables.filter((table) => !existingNames.has(normalizeTableKey(table.name)));
  const existingTables = tables.filter((table) => existingNames.has(normalizeTableKey(table.name)));

  return {
    ok: true,
    tableKnowledgeBasePath,
    total: library.tables.length,
    newTables,
    existingTables
  };
}

async function upsertTableKnowledge(body) {
  const library = await readTableKnowledgeBase();
  const tables = normalizeKnowledgeTables(body.tables);
  const sourceText = String(body.sourceText || "");
  const source = String(body.source || "manual").trim() || "manual";
  const now = new Date().toISOString();
  const byName = new Map(library.tables.map((table) => [normalizeTableKey(table.name), table]));
  const inserted = [];
  const skipped = [];

  for (const table of tables) {
    const key = normalizeTableKey(table.name);
    if (byName.has(key)) {
      skipped.push(byName.get(key));
      continue;
    }

    const record = {
      id: `table_kb_${Date.now()}_${Math.random().toString(16).slice(2)}`,
      name: table.name,
      fields: table.fields,
      createSql: sourceText,
      source,
      fieldSignature: tableFieldSignature(table),
      createdAt: now,
      updatedAt: now
    };
    library.tables.push(record);
    byName.set(key, record);
    inserted.push(record);
  }

  const saved = await writeTableKnowledgeBase(library);
  return {
    ok: true,
    tableKnowledgeBasePath,
    inserted,
    skipped,
    total: saved.tables.length,
    updatedAt: saved.updatedAt
  };
}

async function saveTableKnowledgeProfile(body) {
  const library = await readTableKnowledgeBase();
  const table = normalizeKnowledgeTable(body.table || body.tables?.[0]);
  const profiles = normalizeFieldProfiles(body.profiles);
  const sourceText = String(body.sourceText || "");
  const source = String(body.source || "manual_sample").trim() || "manual_sample";
  const sampleSql = String(body.sampleSql || "").trim();
  const now = new Date().toISOString();

  if (!table) {
    return {
      ok: false,
      error: "缺少有效表结构，无法写入字段画像。",
      tableKnowledgeBasePath
    };
  }

  const byName = new Map(library.tables.map((item) => [normalizeTableKey(item.name), item]));
  const key = normalizeTableKey(table.name);
  let record = byName.get(key);

  if (!record) {
    record = {
      id: `table_kb_${Date.now()}_${Math.random().toString(16).slice(2)}`,
      name: table.name,
      fields: table.fields,
      createSql: sourceText,
      source,
      fieldSignature: tableFieldSignature(table),
      createdAt: now,
      updatedAt: now
    };
    library.tables.push(record);
  }

  const profileByField = new Map(profiles.map((profile) => [profile.field, profile]));
  const existingByField = new Map(record.fields.map((field) => [field.name, field]));
  const mergedFields = [];

  for (const field of table.fields) {
    const existing = existingByField.get(field.name) || {};
    const profile = profileByField.get(field.name) || fieldProfileFromField(field);
    mergedFields.push(applyFieldProfile({
      ...existing,
      ...field,
      note: field.note || existing.note || ""
    }, profile, now));
    existingByField.delete(field.name);
  }

  for (const field of existingByField.values()) {
    const profile = profileByField.get(field.name);
    mergedFields.push(applyFieldProfile(field, profile, now));
  }

  record.fields = mergedFields;
  record.createSql = sourceText || record.createSql || "";
  record.source = record.source || source;
  record.sampleSql = sampleSql || record.sampleSql || "";
  record.profileSource = source;
  record.profiledAt = now;
  record.fieldSignature = tableFieldSignature({ ...record, fields: mergedFields });
  record.updatedAt = now;

  const saved = await writeTableKnowledgeBase(library);
  return {
    ok: true,
    tableKnowledgeBasePath,
    saved: record,
    total: saved.tables.length,
    updatedAt: saved.updatedAt
  };
}

function normalizeTableKnowledgeBase(payload) {
  return {
    version: 1,
    updatedAt: typeof payload.updatedAt === "string" ? payload.updatedAt : "",
    tables: Array.isArray(payload.tables)
      ? payload.tables.map(normalizeTableKnowledgeRecord).filter(Boolean)
      : []
  };
}

function normalizeTableKnowledgeRecord(record) {
  if (!record || typeof record !== "object") return null;
  const table = normalizeKnowledgeTable(record);
  if (!table) return null;
  const createdAt = String(record.createdAt || record.updatedAt || "").trim();
  const updatedAt = String(record.updatedAt || createdAt || "").trim();
  return {
    id: String(record.id || `table_kb_${Math.random().toString(16).slice(2)}`),
    name: table.name,
    fields: table.fields,
    createSql: String(record.createSql || ""),
    source: String(record.source || "manual"),
    sampleSql: String(record.sampleSql || ""),
    profileSource: String(record.profileSource || ""),
    profiledAt: String(record.profiledAt || ""),
    fieldSignature: String(record.fieldSignature || tableFieldSignature(table)),
    createdAt,
    updatedAt
  };
}

function normalizeKnowledgeTables(tables) {
  return Array.isArray(tables)
    ? tables.map(normalizeKnowledgeTable).filter(Boolean)
    : [];
}

function normalizeKnowledgeTable(table) {
  if (!table || typeof table !== "object") return null;
  const normalized = normalizeTable(table);
  if (!normalized.name || !normalized.fields.length) return null;
  return {
    name: normalized.name,
    fields: normalized.fields
  };
}

function normalizeTableKey(name) {
  return String(name || "").trim().toLowerCase();
}

function tableFieldSignature(table) {
  return table.fields
    .map((field) => `${field.name}:${field.type}:${field.note || ""}:${field.semanticType || ""}:${field.storageFormat || ""}`)
    .join("|");
}

function normalizeSavedBlocks(blocks) {
  if (!Array.isArray(blocks)) {
    return [];
  }

  return blocks
    .map((block) => ({
      id: String(block.id || `manual_${Math.random().toString(16).slice(2)}`),
      name: String(block.name || "").trim(),
      type: ["dimension", "metric", "filter", "calculation"].includes(block.type) ? block.type : "calculation",
      expression: String(block.expression || "").trim(),
      aggregation: ["none", "sum", "count", "count_distinct", "avg", "min", "max"].includes(block.aggregation) ? block.aggregation : "none",
      filters: Array.isArray(block.filters) ? block.filters.map(String).filter(Boolean) : [],
      description: String(block.description || "").trim()
    }))
    .filter((block) => block.name && block.expression);
}

function normalizeShelves(shelves) {
  const dimensions = [
    ...(Array.isArray(shelves?.dimensions) ? shelves.dimensions : []),
    ...(Array.isArray(shelves?.rows) ? shelves.rows : []),
    ...(Array.isArray(shelves?.columns) ? shelves.columns : [])
  ];

  return {
    dimensions: [...new Set(dimensions.map(String))],
    metrics: Array.isArray(shelves?.metrics) ? shelves.metrics.map(String) : [],
    filters: Array.isArray(shelves?.filters) ? shelves.filters.map(String) : [],
    parameters: Array.isArray(shelves?.parameters) ? shelves.parameters.map(String) : [],
    postFilters: Array.isArray(shelves?.postFilters) ? shelves.postFilters.map(String) : []
  };
}

function normalizeMetricConfigs(configs) {
  if (!configs || typeof configs !== "object" || Array.isArray(configs)) {
    return {};
  }

  return Object.fromEntries(Object.entries(configs).map(([id, config]) => [
    String(id),
    {
      aggregation: normalizeAggregation(config?.aggregation),
      alias: String(config?.alias || "").trim()
    }
  ]));
}

function normalizeFilterConfigs(configs) {
  if (!configs || typeof configs !== "object" || Array.isArray(configs)) {
    return {};
  }

  return Object.fromEntries(Object.entries(configs).map(([id, config]) => [
    String(id),
    {
      operator: normalizeFilterOperator(config?.operator),
      value: String(config?.value || ""),
      value2: String(config?.value2 || "")
    }
  ]));
}

function normalizeFilterOperator(value) {
  const operator = String(value || "=").trim().toLowerCase();
  return [
    "=",
    "!=",
    ">",
    ">=",
    "<",
    "<=",
    "contains",
    "in",
    "not_in",
    "between",
    "is_null",
    "is_not_null",
    "raw"
  ].includes(operator) ? operator : "=";
}

function normalizeParameterConfigs(configs) {
  if (!configs || typeof configs !== "object" || Array.isArray(configs)) {
    return {};
  }

  return Object.fromEntries(Object.entries(configs).map(([id, config]) => [
    String(id),
    {
      mode: normalizeParameterMode(config?.mode),
      name: sanitizeParameterName(config?.name || id)
    }
  ]));
}

function normalizeParameterMode(value) {
  const mode = String(value || "in").trim().toLowerCase();
  return ["date_between", "between", "in", "equals"].includes(mode) ? mode : "in";
}

function sanitizeParameterName(value) {
  const cleaned = String(value || "")
    .trim()
    .replace(/^[`"'\[]|[`"'\]]$/g, "")
    .replace(/[^\w.$\u4e00-\u9fa5]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned || "param";
}

function normalizeHavingConfigs(configs) {
  if (!configs || typeof configs !== "object" || Array.isArray(configs)) {
    return {};
  }

  return Object.fromEntries(Object.entries(configs).map(([id, config]) => [
    String(id),
    {
      aggregation: normalizeAggregation(config?.aggregation),
      operator: normalizeHavingOperator(config?.operator),
      value: String(config?.value || ""),
      value2: String(config?.value2 || "")
    }
  ]));
}

function normalizeAggregation(value) {
  const aggregation = String(value || "sum").trim().toLowerCase();
  return ["none", "sum", "count", "count_distinct", "avg", "min", "max"].includes(aggregation) ? aggregation : "sum";
}

function normalizeHavingOperator(value) {
  const operator = String(value || ">").trim().toLowerCase();
  return [">", ">=", "<", "<=", "=", "!=", "between", "raw"].includes(operator) ? operator : ">";
}

async function parseMetric(body) {
  const prompt = String(body.prompt || "").trim();
  const model = await modelFromRequest(body);

  if (!prompt) {
    return { source: "local", blocks: [], note: "请输入指标或字段逻辑。" };
  }

  if (!model.fields.length) {
    return {
      source: "local",
      blocks: [],
      note: "请先导入或粘贴真实表结构。没有字段清单时，我不会编造表名或字段名。"
    };
  }

  if (!process.env.OPENAI_API_KEY) {
    const block = heuristicBlockFromPrompt(prompt, model.fields);
    return {
      source: "local",
      blocks: block ? [block] : [],
      note: block
        ? "未配置 OPENAI_API_KEY，已基于已导入字段做本地匹配。"
        : "未找到能匹配的已导入字段，所以没有生成字段块。"
    };
  }

  const ai = await callOpenAI({
    instructions: [
      "You are a BI metric modeling assistant embedded in a SQL builder.",
      "Parse the user's Chinese metric or field description into draggable field blocks.",
      "Use only the provided tables and fields. Do not invent table names, field names, or joins.",
      "When a field is referenced, prefer SQL expressions using the provided table alias, such as t1.amount.",
      "Do not generate the final SQL. Return only structured block definitions."
    ].join("\n"),
    input: JSON.stringify({
      userPrompt: prompt,
      primaryTable: model.primaryTable,
      tables: model.tables,
      joins: model.joins,
      fields: model.fields,
      allowedBlockTypes: ["dimension", "metric", "filter", "calculation"]
    }),
    textFormat: metricParseSchema()
  });

  const parsed = safeJsonParse(ai.outputText);
  if (!parsed || !Array.isArray(parsed.blocks)) {
    const block = heuristicBlockFromPrompt(prompt, model.fields);
    return {
      source: "openai",
      blocks: block ? [block] : [],
      note: block ? "AI 返回无法解析，已用已导入字段兜底匹配。" : "AI 返回无法解析，且本地没有匹配到字段。"
    };
  }

  return {
    source: "openai",
    blocks: parsed.blocks
      .map((block) => normalizeBlock(block, model.fields))
      .filter(Boolean),
    note: parsed.notes || "已生成字段块。"
  };
}

async function parseSchema(body) {
  const text = String(body.text || "").trim();
  const fallbackTableName = String(body.tableName || "").trim();

  if (!text) {
    return { source: "local", tables: [], note: "请先粘贴或上传表结构内容。" };
  }

  if (process.env.OPENAI_API_KEY) {
    const ai = await callOpenAI({
      instructions: [
        "You are a data warehouse schema extraction assistant.",
        "Extract table names and fields from messy Chinese or English text.",
        "The user may paste DDL, CSV headers, spreadsheet-like text, screenshots OCR text, comments, or a table name followed by loose field descriptions.",
        "Do not treat a standalone table name as a field.",
        "If the text has one table name and many fields, return exactly one table.",
        "Field type must be one of: string, number, date, datetime, boolean.",
        "Do not invent fields that are not present in the text."
      ].join("\n"),
      input: JSON.stringify({
        text,
        fallbackTableName
      }),
      textFormat: schemaParseSchema()
    });

    const parsed = safeJsonParse(ai.outputText);
    if (parsed && Array.isArray(parsed.tables)) {
      const tables = parsed.tables
        .map((table) => ({
          name: String(table.name || fallbackTableName || "").trim(),
          fields: normalizeSchema(table.fields)
        }))
        .filter((table) => table.name && table.fields.length);

      if (tables.length) {
        return {
          source: "openai",
          tables,
          note: parsed.notes || `AI 已解析 ${tables.length} 张表。`
        };
      }
    }
  }

  const tables = localParseSchemaText(text, fallbackTableName);
  return {
    source: "local",
    tables,
    note: process.env.OPENAI_API_KEY
      ? "AI 未能解析出有效字段，已使用本地规则兜底。"
      : "未配置 OPENAI_API_KEY，已使用本地规则解析。"
  };
}

async function parseRequirement(body) {
  const prompt = String(body.prompt || body.requirement || "").trim();
  const dashboardId = String(body.dashboardId || "").trim();
  const model = await modelFromRequest(body);
  const dashboardMemory = dashboardId ? await safeReadDashboardMemory(dashboardId) : [];

  if (!prompt) {
    return {
      source: "local",
      title: "",
      summary: "请先输入一段看板需求。",
      grain: "",
      suggestions: [],
      questions: [],
      notes: ""
    };
  }

  if (!model.fields.length) {
    return {
      source: "local",
      title: inferRequirementTitle(prompt),
      summary: "还没有可用底表字段，先导入或从公共底表知识库选择字段后再拆解会更准。",
      grain: "",
      suggestions: [],
      questions: [
        "这个看板使用哪张底表或哪几张底表？",
        "日期口径、统计粒度和筛选器参数分别是什么？",
        "核心指标的业务口径是否已有定义？"
      ],
      notes: "没有字段清单时不会编造物理字段。"
    };
  }

  if (!process.env.OPENAI_API_KEY) {
    return localRequirementPlan(prompt, model);
  }

  const ai = await callOpenAI({
    instructions: [
      "You are a senior BI requirement analyst inside a dashboard SQL planning tool.",
      "You are the primary analyst for requirement decomposition. Analyze the request together with the provided base-table framework: tables, aliases, fields, field notes, sample profiles, joins, primary table, and dashboard memory.",
      "Turn a Chinese dashboard request into a precise dashboard configuration plan before SQL generation.",
      "Separate 明细条件 (WHERE), 筛选器参数 ($val{} placeholders), and 聚合条件 (HAVING).",
      "Important date rule: dashboard date filters are almost always parameter date ranges, not fixed WHERE conditions. Put date filter fields such as analysis_date, dt, date, day, create_time, created_at, pay_time into zone=parameters with parameterMode=date_between and parameterName equal to the physical field name.",
      "If the requirement says a business label such as 统计日期 but multiple imported date-like fields could match, do not guess. Ask exactly one confirmation question and wait for the user's answer before continuing.",
      "For date range parameters the downstream SQL will be: field BETWEEN replace('$val{field.get(0)}', '-', '') AND replace('$val{field.get(1)}', '-', '').",
      "Use only provided physical fields. Do not invent physical table names or field names.",
      "If a requested metric or dimension cannot be matched to provided fields, put it in questions/unresolved notes instead of making up SQL.",
      "For matched fields, return SQL expressions using the provided aliases, such as t1.amount.",
      "If the imported schema is insufficient or ambiguous, set needsConfirmation=true, write exactly one confirmationQuestion, and keep suggestions limited to the parts that are already safe.",
      "Prefer business-friendly Chinese names for blocks.",
      "Return a plan that can be reviewed by a business requester before being applied."
    ].join("\n"),
    input: JSON.stringify({
      requirement: prompt,
      currentDashboardId: dashboardId,
      dashboardMemory,
      primaryTable: model.primaryTable,
      tables: model.tables,
      joins: model.joins,
      fields: model.fields,
      allowedZones: ["dimensions", "metrics", "filters", "parameters", "postFilters"],
      allowedAggregations: ["none", "sum", "count", "count_distinct", "avg", "min", "max"]
    }),
    textFormat: requirementParseSchema()
  });

  const parsed = safeJsonParse(ai.outputText);
  if (!parsed || !Array.isArray(parsed.suggestions)) {
    return {
      source: "openai",
      title: inferRequirementTitle(prompt),
      summary: "AI 没有返回可解析的结构化拆解结果，请重新点击或补充底表字段后再试。",
      grain: "",
      suggestions: [],
      questions: ["是否需要我先根据当前底表字段重新尝试一次需求拆解？"],
      notes: "已关闭本地硬规则兜底，避免误把需求拆成错误字段。",
      needsConfirmation: true,
      confirmationKey: "ai_parse_retry",
      confirmationQuestion: "AI 没有返回可解析的结构化结果，是否需要重新拆解？",
      confirmationOptions: ["重新拆解", "我补充字段口径后再拆"]
    };
  }

  const normalized = normalizeRequirementPlan(parsed, model, "", prompt, { aiDriven: true });
  if (dashboardId) {
    await appendDashboardAiContext(dashboardId, {
      entries: [{
        role: "assistant",
        kind: "requirement_plan",
        content: `需求拆解：${normalized.title || inferRequirementTitle(prompt)}。${normalized.summary || ""}`,
        source: "openai"
      }]
    });
  }
  return normalized;
}

async function generateSqlWithAi(body) {
  const ruleSql = String(body.ruleSql || body.sql || "").trim();
  const workspace = body.workspace && typeof body.workspace === "object" ? body.workspace : body;
  const model = await modelFromRequest(workspace);
  const dialect = normalizeSqlDialect(body.sqlDialect || workspace.sqlDialect);

  if (!ruleSql) {
    return { source: "local", sql: "", notes: "当前还没有可协同生成的规则 SQL。" };
  }

  if (!process.env.OPENAI_API_KEY) {
    return {
      source: "local",
      sql: ruleSql,
      notes: "未配置 OPENAI_API_KEY，已返回本地规则生成的 SQL。"
    };
  }

  const ai = await callOpenAI({
    instructions: [
      "You are a senior BI SQL engineer embedded in a local SQL builder.",
      "The app first generates a deterministic ruleSql. Your job is to collaborate with that rule engine: keep the stable SELECT/FROM/JOIN/GROUP BY skeleton, then improve complex formulas, dialect details, and readability only when the provided workspace supports it.",
      "Target dialect is either ADB (AnalyticDB/MySQL style) or Doris. The user corrected that the database is ADB, not ABD.",
      "Do not add LIMIT by default. Only add LIMIT when the user explicitly asks for row limiting, sampling, top N, or pagination.",
      "Preserve the imported base-table format exactly by default: keep physical table names, aliases, field expressions, and date fields as provided in ruleSql/workspace. Do not cast, STR_TO_DATE, DATE(), DATE_TRUNC(), FROM_UNIXTIME(), rename, or rewrite physical fields unless the user explicitly asks for that transformation.",
      "Preserve dashboard filter placeholders exactly, especially strings like $val{analysis_date.get(0)} and $val{entity_id}. Do not replace them with concrete values.",
      "Date filter placeholders should be emitted as a range: field BETWEEN replace('$val{field.get(0)}', '-', '') AND replace('$val{field.get(1)}', '-', '').",
      "If availableFields include semanticType/storageFormat profiles, use them as review context, but do not rewrite field format unless the workspace already contains that expression or the user explicitly asks.",
      "Use only provided physical tables, aliases, fields, joins, blocks, conditions, and parameter configs. Do not invent unavailable table names or fields.",
      "Fixed 条件 are normal WHERE predicates. 筛选器 are BI placeholders in WHERE, usually using $val{}.",
      "Metric aggregations are configured by metricConfigs. Aggregate post-filters are configured by havingConfigs and must be emitted as HAVING predicates after GROUP BY.",
      "If you are unsure or the ruleSql is already the safest version, return it unchanged and explain the remaining analyst review points.",
      "Return only one executable SQL string without Markdown fences."
    ].join("\n"),
    input: JSON.stringify({
      dialect,
      ruleSql,
      workspace: {
        tables: model.tables,
        primaryTable: model.primaryTable,
        joins: model.joins,
        shelves: normalizeShelves(workspace.shelves),
        metricConfigs: normalizeMetricConfigs(workspace.metricConfigs),
        filterConfigs: normalizeFilterConfigs(workspace.filterConfigs),
        parameterConfigs: normalizeParameterConfigs(workspace.parameterConfigs),
        havingConfigs: normalizeHavingConfigs(workspace.havingConfigs),
        sqlDialect: dialect
      },
      availableFields: model.fields
    }),
    textFormat: aiSqlSchema()
  });

  const parsed = safeJsonParse(ai.outputText);
  if (!parsed || typeof parsed.sql !== "string") {
    return {
      source: "openai",
      sql: ruleSql,
      notes: "AI 返回格式无法解析，已保留本地规则 SQL。"
    };
  }

  return {
    source: "openai",
    sql: stripTerminalLimit(parsed.sql.trim() || ruleSql),
    notes: parsed.notes || "AI 已基于规则 SQL 和当前字段模型协同生成。"
  };
}

async function reviewSql(body) {
  const ruleSql = String(body.ruleSql || "").trim();
  const sql = String(body.sql || body.aiSql || ruleSql).trim();
  const workspace = body.workspace && typeof body.workspace === "object" ? body.workspace : body;
  const model = await modelFromRequest({
    ...body,
    ...workspace,
    tables: body.tables || workspace.tables,
    primaryTableId: body.primaryTableId || workspace.primaryTableId,
    joins: body.joins || workspace.joins
  });
  const dialect = normalizeSqlDialect(body.sqlDialect || workspace.sqlDialect);

  if (!sql) {
    return normalizeSqlReview({
      score: 0,
      severity: "error",
      summary: "当前没有可自检的 SQL。",
      findings: [{
        level: "error",
        title: "缺少 SQL",
        detail: "字段架还没有形成可检查的 SELECT 语句。",
        suggestion: "先放入至少一个维度或指标，再执行自检。"
      }],
      suggestedFixSql: "",
      notes: ""
    }, null, "local");
  }

  const localReview = localSqlReview(sql, ruleSql, dialect, model, workspace);
  if (!process.env.OPENAI_API_KEY) {
    return localReview;
  }

  try {
    const reviewTables = Array.isArray(model.tables) ? model.tables : normalizeKnowledgeTables(workspace.tables);
    const ai = await callOpenAI({
      instructions: [
        "You are a senior BI SQL reviewer for a local dashboard-to-SQL builder.",
        "Review the provided SQL before an analyst runs it in the database platform.",
        "Focus on BI correctness: grain, detail vs aggregation, GROUP BY consistency, metric aggregation method, HAVING vs WHERE, dashboard placeholder filters, date range placeholders, joins, invented fields, dialect compatibility, and whether AI SQL diverged from ruleSql without evidence.",
        "Target dialect is ADB (AnalyticDB/MySQL style) or Doris. The database name is ADB, not ABD.",
        "Project rule: generated dashboard SQL should not include a default LIMIT unless the user explicitly requested row limiting, sampling, top N, or pagination.",
        "Project rule: preserve imported physical table names, aliases, field expressions, and date fields by default. Treat unexpected casts or date-format wrappers as a review concern unless explicitly requested.",
        "Preserve placeholders exactly when suggesting SQL, especially $val{field}, $val{field.get(0)}, and $val{field.get(1)}.",
        "Do not execute SQL. Return concise Chinese review output only in the requested JSON shape."
      ],
      input: JSON.stringify({
        dialect,
        sql,
        ruleSql,
        localReview,
        workspace: {
          tables: reviewTables,
          primaryTableId: workspace.primaryTableId || "",
          joins: normalizeJoins(workspace.joins, reviewTables),
          blocks: normalizeSavedBlocks(workspace.blocks),
          shelves: normalizeShelves(workspace.shelves),
          metricConfigs: normalizeMetricConfigs(workspace.metricConfigs),
          filterConfigs: normalizeFilterConfigs(workspace.filterConfigs),
          parameterConfigs: normalizeParameterConfigs(workspace.parameterConfigs),
          havingConfigs: normalizeHavingConfigs(workspace.havingConfigs),
          requirementText: String(workspace.requirementText || ""),
          requirementPlan: normalizeSavedRequirementPlan(workspace.requirementPlan)
        },
        availableFields: model.fields
      }),
      textFormat: sqlReviewSchema()
    });

    const parsed = safeJsonParse(ai.outputText);
    if (!parsed) {
      return {
        ...localReview,
        source: "local",
        notes: `${localReview.notes || ""}${localReview.notes ? " " : ""}AI 自检返回格式无法解析，已展示本地结构检查。`
      };
    }
    return normalizeSqlReview(parsed, localReview, "openai");
  } catch (error) {
    return {
      ...localReview,
      source: "local",
      notes: `${localReview.notes || ""}${localReview.notes ? " " : ""}AI 自检调用失败，已展示本地结构检查：${error.message}`
    };
  }
}

async function chatWithAssistant(body) {
  const question = String(body.question || "").trim();
  const dashboardId = String(body.dashboardId || "").trim();
  const model = await modelFromRequest(body);
  const dashboardMemory = dashboardId ? await safeReadDashboardMemory(dashboardId) : [];

  if (!question) {
    return { source: "local", answer: "你可以问我指标口径、字段匹配、JOIN 关系或 SQL 是否合理。", actions: [] };
  }

  const context = {
    primaryTable: model.primaryTable,
    tables: model.tables,
    joins: model.joins,
    blocks: Array.isArray(body.blocks) ? body.blocks : [],
    selectedBlock: body.selectedBlock || null,
    shelves: body.shelves || {},
    metricConfigs: body.metricConfigs || {},
    filterConfigs: body.filterConfigs || {},
    parameterConfigs: body.parameterConfigs || {},
    havingConfigs: body.havingConfigs || {},
    requirementText: body.requirementText || "",
    requirementPlan: body.requirementPlan || null,
    previewMode: body.previewMode || "",
    sqlDialect: normalizeSqlDialect(body.sqlDialect),
    sql: body.sql || "",
    ruleSql: body.ruleSql || body.sql || "",
    aiSql: body.aiSql || "",
    dashboardMemory
  };
  const localActions = localAssistantActions(question, context, model);

  if (!process.env.OPENAI_API_KEY) {
    const response = {
      source: "local",
      answer: localAssistantAnswer(question, context, model.fields),
      actions: localActions
    };
    await saveDashboardChatTurn(dashboardId, question, response, context);
    return response;
  }

  const ai = await callOpenAI({
    instructions: [
      "You are a Chinese data analysis assistant inside a BI SQL generator.",
      "Answer briefly and concretely in Chinese.",
      "You may also request UI operations through a strict action whitelist.",
      "Allowed actions are: create_block, update_block, delete_block, place_block, remove_block_from_shelf, clear_shelf, clear_all_shelves, set_shelf_blocks, set_primary_table, create_table, update_table, delete_table, add_table_field, update_table_field, delete_table_field, add_join, update_join, remove_join, clear_joins, infer_joins, set_sql_dialect, set_metric_config, set_filter_config, set_parameter_config, set_having_config, set_ai_sql, clear_ai_sql, generate_ai_sql, set_requirement_text, set_requirement_plan, apply_requirement_plan, clear_requirement_plan, set_preview_mode, save_workspace, clear_workspace.",
      "Only create actions when the user explicitly asks you to change the workspace, such as 新增字段, 添加指标, 放到维度, 设置主表, 新增关联, 自动推断关联, 切换 SQL 版本.",
      "If you say you changed something, you must include the corresponding action. If you cannot produce a valid action, say clearly that you have not changed the workspace.",
      "Use create_block when the user asks to add a field/metric/dimension/calculation block.",
      "Use place_block when the user asks to put an existing field into 维度/指标/条件/筛选器/聚合条件.",
      "Use update_block only when the user asks to modify an existing field block.",
      "Use set_metric_config to change an existing metric's aggregation or display alias in the field shelf.",
      "Use set_filter_config to change a fixed WHERE condition operator/value.",
      "Use set_parameter_config to change a BI placeholder filter, such as date_between or IN parameter name.",
      "Use set_having_config to change aggregation-after-filter settings for HAVING.",
      "Use set_ai_sql when the user explicitly asks you to rewrite or directly modify the SQL preview. Return the full SQL string in action.sql.",
      "When writing SQL through set_ai_sql, preserve imported physical table names, aliases, field expressions, and date fields unless the user explicitly asks for a conversion. Do not add LIMIT unless the user explicitly asks for row limiting, sampling, Top N, or pagination.",
      "Use set_shelf_blocks when the user asks for a whole shelf arrangement; put target names in blockNames and use mode=replace or append.",
      "Use set_requirement_text or set_requirement_plan when the user asks you to draft or modify the requirement workflow. requirementPlanJson must be a JSON string matching the requirement parser result shape.",
      "Use apply_requirement_plan when the user asks to apply the current parsed requirement to the field shelves.",
      "Use save_workspace when the user asks to save the current dashboard. Use clear_workspace only when explicitly asked.",
      "Use create_table/add_table_field/update_table_field only when the user explicitly asks to maintain the table model.",
      "Use set_sql_dialect when the user asks to switch between ADB and Doris SQL.",
      "Use set_primary_table only when the user names an existing table.",
      "Use add_join only when both tables and fields are identifiable from the provided model.",
      "条件 means fixed WHERE predicates. 筛选器 means BI parameter placeholders like $val{analysis_date.get(0)} or $val{entity_id}.",
      "Date filters should default to 筛选器 date_between, using field BETWEEN replace('$val{field.get(0)}', '-', '') AND replace('$val{field.get(1)}', '-', ''), not a fixed single-value WHERE condition.",
      "When a business label can map to multiple physical fields, ask one confirmation question and return no action for that ambiguous operation.",
      "聚合条件 means a measure filter after aggregation; place it in postFilters so SQL can use HAVING.",
      "Never invent unavailable physical table names or field names. If a formula is ambiguous, create the block only with the user's formula and explain what needs analyst review.",
      "For unused action fields, return empty strings or empty objects as required by the schema."
    ].join("\n"),
    input: JSON.stringify({
      question,
      context,
      dashboardMemory,
      allowedZones: ["dimensions", "metrics", "filters", "parameters", "postFilters"],
      allowedSqlDialects: ["adb", "doris"],
      availableTables: model.tables,
      availableFields: model.fields,
      availableBlocks: [
        ...model.fields.map((field) => ({
          name: field.note ? `${field.note} / ${field.name}` : field.name,
          expression: field.expression,
          type: field.type === "number" ? "metric" : "dimension",
          tableName: field.tableName
        })),
        ...(Array.isArray(body.blocks) ? body.blocks : [])
      ]
    }),
    textFormat: chatActionSchema()
  });

  const parsed = safeJsonParse(ai.outputText);
  if (parsed && typeof parsed.answer === "string" && Array.isArray(parsed.actions)) {
    const actions = dedupeActions([
      ...normalizeAssistantActions(parsed.actions, model),
      ...localActions
    ]);
    const response = {
      source: "openai",
      answer: parsed.answer || "已处理。",
      actions
    };
    await saveDashboardChatTurn(dashboardId, question, response, context);
    return response;
  }

  const response = {
    source: "openai",
    answer: ai.outputText || "我没有拿到有效回复，可以换个问法再试。",
    actions: localActions
  };
  await saveDashboardChatTurn(dashboardId, question, response, context);
  return response;
}

async function modelFromRequest(body) {
  let model = normalizeModel(body);
  if (model.fields.length) {
    return model;
  }

  if (body.dashboardId) {
    try {
      const workspace = await readDashboardWorkspace(String(body.dashboardId));
      model = normalizeModel(workspace);
      if (model.fields.length) {
        return model;
      }
    } catch {
      // Fall through to legacy and shared table knowledge.
    }
  }

  const knowledgeBase = await readKnowledgeBase();
  model = normalizeModel(knowledgeBase.workspace || {});
  if (model.fields.length) {
    return model;
  }

  const tableKnowledge = await readTableKnowledgeBase();
  model = normalizeModel({
    tables: tableKnowledge.tables.map((table) => ({
      id: table.id,
      name: table.name,
      alias: "",
      fields: table.fields
    }))
  });
  return model;
}

async function safeReadDashboardMemory(dashboardId) {
  try {
    const context = await readDashboardAiContext(dashboardId);
    return context.messages
      .slice(-18)
      .map((message) => ({
        role: message.role,
        kind: message.kind,
        content: message.content,
        actions: message.actions || []
      }));
  } catch {
    return [];
  }
}

async function callOpenAI({ instructions, input, textFormat }) {
  const payload = {
    model: openaiModel,
    instructions: Array.isArray(instructions) ? instructions.join("\n") : String(instructions || ""),
    input
  };

  if (textFormat) {
    payload.text = { format: textFormat };
  }

  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`
    },
    body: JSON.stringify(payload)
  });

  const data = await response.json();
  if (!response.ok) {
    const message = data.error?.message || `OpenAI API error: ${response.status}`;
    throw new Error(message);
  }

  return {
    raw: data,
    outputText: extractOutputText(data)
  };
}

function extractOutputText(data) {
  if (typeof data.output_text === "string") {
    return data.output_text;
  }

  const chunks = [];
  for (const item of data.output || []) {
    for (const content of item.content || []) {
      if (content.type === "output_text" && typeof content.text === "string") {
        chunks.push(content.text);
      }
    }
  }
  return chunks.join("\n").trim();
}

function metricParseSchema() {
  return {
    type: "json_schema",
    name: "metric_parse_result",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["blocks", "notes"],
      properties: {
        notes: {
          type: "string",
          description: "A short note about field matches or missing business definitions."
        },
        blocks: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["name", "type", "expression", "aggregation", "filters", "description"],
            properties: {
              name: { type: "string" },
              type: { type: "string", enum: ["dimension", "metric", "filter", "calculation"] },
              expression: { type: "string" },
              aggregation: { type: "string", enum: ["none", "sum", "count", "count_distinct", "avg", "min", "max"] },
              filters: {
                type: "array",
                items: { type: "string" }
              },
              description: { type: "string" }
            }
          }
        }
      }
    }
  };
}

function schemaParseSchema() {
  return {
    type: "json_schema",
    name: "schema_parse_result",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["tables", "notes"],
      properties: {
        notes: { type: "string" },
        tables: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["name", "fields"],
            properties: {
              name: { type: "string" },
              fields: {
                type: "array",
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["name", "type", "note"],
                  properties: {
                    name: { type: "string" },
                    type: { type: "string", enum: ["string", "number", "date", "datetime", "boolean"] },
                    note: { type: "string" }
                  }
                }
              }
            }
          }
        }
      }
    }
  };
}

function aiSqlSchema() {
  return {
    type: "json_schema",
    name: "ai_sql_generation_result",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["sql", "notes"],
      properties: {
        sql: {
          type: "string",
          description: "The final SQL string. No Markdown fences."
        },
        notes: {
          type: "string",
          description: "Short Chinese explanation of what changed or what still needs analyst review."
        }
      }
    }
  };
}

function sqlReviewSchema() {
  return {
    type: "json_schema",
    name: "sql_review_result",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["score", "severity", "summary", "findings", "suggestedFixSql", "notes"],
      properties: {
        score: {
          type: "number",
          description: "0-100 quality score. Lower scores mean the SQL needs analyst attention."
        },
        severity: {
          type: "string",
          enum: ["pass", "info", "warning", "error"]
        },
        summary: {
          type: "string",
          description: "One short Chinese summary."
        },
        findings: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["level", "title", "detail", "suggestion"],
            properties: {
              level: {
                type: "string",
                enum: ["pass", "info", "warning", "error"]
              },
              title: { type: "string" },
              detail: { type: "string" },
              suggestion: { type: "string" }
            }
          }
        },
        suggestedFixSql: {
          type: "string",
          description: "Optional corrected SQL without Markdown fences. Empty string if not needed."
        },
        notes: {
          type: "string",
          description: "Short Chinese notes about remaining assumptions or limitations."
        }
      }
    }
  };
}

function localSqlReview(sql, ruleSql, dialect, model, workspace) {
  const findings = [];
  const normalizedSql = normalizeSqlForCompare(sql);
  const selectClause = extractSqlClause(sql, "select", "from");
  const groupByClause = extractGroupByClause(sql);
  const hasGroupBy = /\bgroup\s+by\b/i.test(sql);
  const hasWhere = /\bwhere\b/i.test(sql);
  const hasAggregate = /\b(sum|avg|count|min|max)\s*\(/i.test(sql);
  const selectCount = (sql.match(/\bselect\b/gi) || []).length;
  const metricBlocks = blocksFromShelf(workspace, "metrics");
  const dimensionBlocks = blocksFromShelf(workspace, "dimensions");
  const parameterBlocks = blocksFromShelf(workspace, "parameters");
  const filterBlocks = blocksFromShelf(workspace, "filters");
  const havingBlocks = blocksFromShelf(workspace, "postFilters");
  const joins = Array.isArray(workspace.joins) ? workspace.joins : [];

  if (!/\bselect\b/i.test(sql) || !/\bfrom\b/i.test(sql)) {
    findings.push(sqlFinding("error", "SQL 结构不完整", "没有识别到完整的 SELECT ... FROM 结构。", "检查当前 SQL 是否被截断，或重新生成 SQL。"));
  }

  if (selectCount > 1 && !/^\s*with\b/i.test(sql)) {
    findings.push(sqlFinding("warning", "可能拼入了多段 SQL", "SQL 中出现多个 SELECT，可能把参考 SQL 和生成 SQL 粘在了一起。", "保留最终要运行的一段 SQL，或让 AI 基于规则 SQL 重新整理。"));
  }

  if (joins.length && !/\bjoin\b/i.test(sql)) {
    findings.push(sqlFinding("error", "缺少多表关联", `字段架配置了 ${joins.length} 条 JOIN，但当前 SQL 没有 JOIN。`, "补齐 FROM 后的 JOIN 关系，避免维度或名称字段取不到。"));
  }

  if ((parameterBlocks.length || filterBlocks.length) && !hasWhere) {
    findings.push(sqlFinding("warning", "缺少 WHERE", "字段架已经放入条件或筛选器，但 SQL 没有 WHERE。", "确认这些条件是否应该写入 WHERE，筛选器应保留 $val{} 占位符。"));
  }

  for (const block of metricBlocks) {
    const expression = String(block.expression || "").trim();
    const configuredAggregation = metricConfigForBlock(workspace, block.id)?.aggregation;
    const aggregation = normalizeMetricAggregation(configuredAggregation || block.aggregation);
    if (!expression || aggregation === "none") continue;

    const bareInSelect = containsSqlExpression(selectClause, expression) && !expressionIsAggregated(sql, expression);
    const groupedMetric = hasGroupBy && containsSqlExpression(groupByClause, expression);
    if (bareInSelect) {
      findings.push(sqlFinding(
        "error",
        "指标没有按配置聚合",
        `指标「${block.name || expression}」配置为 ${aggregation}，但 SELECT 中像明细字段一样直接输出。`,
        `把 ${expression} 改为 ${aggregationSqlName(aggregation)}(...)，或如果确实要明细展示，就把该块改成维度/原值。`
      ));
    }
    if (groupedMetric) {
      findings.push(sqlFinding(
        "warning",
        "指标字段进入 GROUP BY",
        `指标「${block.name || expression}」出现在 GROUP BY 中，会导致合计、平均、计数失去聚合效果。`,
        "通常只把维度字段放入 GROUP BY，指标字段放在聚合函数里。"
      ));
    }
  }

  if (hasAggregate && dimensionBlocks.length && !hasGroupBy) {
    findings.push(sqlFinding("warning", "聚合 SQL 缺少 GROUP BY", "SQL 使用了聚合函数，但字段架里有维度且没有 GROUP BY。", "将所有非聚合维度表达式加入 GROUP BY。"));
  }

  for (const block of parameterBlocks) {
    const config = parameterConfigForBlock(workspace, block.id);
    const parameterName = String(config?.parameterName || block.fieldName || block.expression || block.name || "").replace(/^[^.]+\./, "").replace(/`/g, "");
    if (!parameterName) continue;

    const hasPlaceholder = normalizedSql.includes(`$val{${parameterName.toLowerCase()}`) || normalizedSql.includes(`$val{${String(block.name || "").toLowerCase()}`);
    if (!hasPlaceholder) {
      findings.push(sqlFinding("warning", "筛选器占位符缺失", `筛选器「${block.name || parameterName}」没有在 SQL 中找到对应 $val{} 占位符。`, "筛选器不是固定条件，应以 $val{字段名} 或日期 get(0)/get(1) 形式写入 WHERE。"));
    }

    if (isDateLikeText(`${block.name} ${block.expression} ${parameterName}`)) {
      const hasDateRange = new RegExp(`${escapeRegExp(parameterName)}[\\s\\S]{0,80}between[\\s\\S]{0,160}\\$val\\{${escapeRegExp(parameterName)}\\.get\\(0\\)\\}[\\s\\S]{0,160}\\$val\\{${escapeRegExp(parameterName)}\\.get\\(1\\)\\}`, "i").test(sql);
      if (!hasDateRange) {
        findings.push(sqlFinding("warning", "日期筛选器不是区间占位符", `日期筛选器「${parameterName}」没有识别到 get(0)/get(1) 的 BETWEEN 写法。`, `通常写为 ${parameterName} BETWEEN replace('$val{${parameterName}.get(0)}', '-', '') AND replace('$val{${parameterName}.get(1)}', '-', '')。`));
      }
    }
  }

  for (const block of havingBlocks) {
    const expression = String(block.expression || "").trim();
    if (expression && !/\bhaving\b/i.test(sql)) {
      findings.push(sqlFinding("warning", "聚合条件未进入 HAVING", `聚合条件「${block.name || expression}」通常应该在 HAVING 中生效。`, "把聚合后的指标条件写入 HAVING，而不是明细 WHERE。"));
    }
  }

  if (dialect === "doris" && /\bstr_to_date\s*\(/i.test(sql)) {
    findings.push(sqlFinding("info", "Doris 日期函数待确认", "当前 SQL 使用了 STR_TO_DATE 这类 MySQL 风格函数。", "在 Doris 中建议确认函数兼容性，必要时改为对应的日期解析函数。"));
  }

  if (dialect === "adb" && /\bdate_trunc\s*\(/i.test(sql)) {
    findings.push(sqlFinding("info", "ADB 日期函数待确认", "当前 SQL 使用了 DATE_TRUNC，可能更偏 Doris/PostgreSQL 风格。", "ADB/MySQL 风格常用 DATE(...)、STR_TO_DATE(...) 等写法。"));
  }

  if (/\blimit\s+\d+/i.test(sql)) {
    findings.push(sqlFinding("warning", "SQL 包含 LIMIT", "当前项目规则是不默认加 LIMIT，避免正式看板 SQL 被截断。", "只有在你明确要求抽样、分页、Top N 或限制行数时才保留 LIMIT。"));
  }

  if (!findings.length) {
    findings.push(sqlFinding("pass", "未发现明显结构问题", "本地检查没有发现 GROUP BY、筛选器、JOIN 或基础语法层面的明显风险。", "仍建议在数据库平台 EXPLAIN 或小范围运行验证字段格式和函数兼容性。"));
  }

  const score = scoreSqlFindings(findings);
  const severity = worstSqlSeverity(findings);
  const problemCount = findings.filter((finding) => finding.level !== "pass").length;
  return {
    source: "local",
    score,
    severity,
    summary: problemCount
      ? `发现 ${problemCount} 个需要确认的问题，优先看 error/warning。`
      : "SQL 结构自检通过，未发现明显问题。",
    findings,
    suggestedFixSql: ruleSql && normalizeSqlForCompare(ruleSql) !== normalizeSqlForCompare(sql) ? ruleSql : "",
    notes: "本地自检偏结构规则；复杂口径、字段真实格式和数据库函数兼容性仍建议用 AI 自检或小样本运行验证。"
  };
}

function normalizeSqlReview(review, fallback = null, source = "local") {
  const base = fallback && typeof fallback === "object" ? fallback : {};
  const raw = review && typeof review === "object" ? review : {};
  const findings = Array.isArray(raw.findings) && raw.findings.length
    ? raw.findings.map((finding) => sqlFinding(finding.level, finding.title, finding.detail, finding.suggestion))
    : Array.isArray(base.findings) ? base.findings : [];
  const safeFindings = findings.length
    ? findings
    : [sqlFinding("info", "没有返回检查项", "自检没有生成明确检查项。", "建议重新点击 SQL 自检，或让右侧 AI 解释当前 SQL。")];

  const severity = normalizeSqlSeverity(raw.severity || base.severity || worstSqlSeverity(safeFindings));
  const score = clampSqlScore(raw.score ?? base.score ?? scoreSqlFindings(safeFindings));
  return {
    source,
    score,
    severity,
    summary: String(raw.summary || base.summary || "SQL 自检完成。"),
    findings: safeFindings,
    suggestedFixSql: String(raw.suggestedFixSql || base.suggestedFixSql || ""),
    notes: String(raw.notes || base.notes || "")
  };
}

function sqlFinding(level, title, detail, suggestion) {
  return {
    level: normalizeSqlSeverity(level),
    title: String(title || "检查项"),
    detail: String(detail || ""),
    suggestion: String(suggestion || "")
  };
}

function normalizeSqlSeverity(value) {
  const text = String(value || "").toLowerCase();
  if (["pass", "info", "warning", "error"].includes(text)) return text;
  return "info";
}

function worstSqlSeverity(findings) {
  const order = ["pass", "info", "warning", "error"];
  return findings.reduce((worst, finding) => {
    return order.indexOf(finding.level) > order.indexOf(worst) ? finding.level : worst;
  }, "pass");
}

function scoreSqlFindings(findings) {
  const score = findings.reduce((sum, finding) => {
    if (finding.level === "error") return sum - 25;
    if (finding.level === "warning") return sum - 12;
    if (finding.level === "info") return sum - 4;
    return sum;
  }, 100);
  return clampSqlScore(score);
}

function clampSqlScore(value) {
  const score = Number(value);
  if (!Number.isFinite(score)) return 70;
  return Math.max(0, Math.min(100, Math.round(score)));
}

function blocksFromShelf(workspace, zone) {
  const shelf = normalizeShelves(workspace.shelves || {});
  const ids = new Set(shelf[zone] || []);
  return normalizeSavedBlocks(workspace.blocks || []).filter((block) => ids.has(block.id));
}

function metricConfigForBlock(workspace, blockId) {
  return normalizeMetricConfigs(workspace.metricConfigs || {})[blockId] || null;
}

function parameterConfigForBlock(workspace, blockId) {
  return normalizeParameterConfigs(workspace.parameterConfigs || {})[blockId] || null;
}

function normalizeMetricAggregation(value) {
  const text = String(value || "").toLowerCase();
  return ["sum", "count", "count_distinct", "avg", "min", "max", "none"].includes(text) ? text : "sum";
}

function aggregationSqlName(aggregation) {
  if (aggregation === "count_distinct") return "COUNT(DISTINCT ...)";
  return String(aggregation || "sum").toUpperCase();
}

function extractSqlClause(sql, startKeyword, endKeyword) {
  const pattern = new RegExp(`\\b${startKeyword}\\b([\\s\\S]*?)\\b${endKeyword}\\b`, "i");
  const match = String(sql || "").match(pattern);
  return match ? match[1] : "";
}

function extractGroupByClause(sql) {
  const match = String(sql || "").match(/\bgroup\s+by\b([\s\S]*?)(\border\s+by\b|\blimit\b|\bhaving\b|$)/i);
  return match ? match[1] : "";
}

function normalizeSqlForCompare(value) {
  return String(value || "")
    .replace(/`/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function compactSqlForCompare(value) {
  return String(value || "")
    .replace(/`/g, "")
    .replace(/\s+/g, "")
    .toLowerCase();
}

function containsSqlExpression(sql, expression) {
  const expr = normalizeSqlForCompare(expression);
  if (!expr) return false;
  return normalizeSqlForCompare(sql).includes(expr);
}

function expressionIsAggregated(sql, expression) {
  const compact = compactSqlForCompare(sql);
  const expr = compactSqlForCompare(expression);
  if (!expr) return false;
  return ["sum", "avg", "count", "min", "max"].some((fn) =>
    compact.includes(`${fn}(${expr}`) || compact.includes(`${fn}(distinct${expr}`)
  );
}

function isDateLikeText(text) {
  return /(analysis_date|biz_date|\bdt\b|date|day|time|created_at|create_time|pay_time|日期|时间|统计日|分区日)/i.test(String(text || ""));
}

function requirementParseSchema() {
  const suggestionShape = {
    type: "object",
    additionalProperties: false,
    required: ["zone", "name", "expression", "aggregation", "operator", "value", "value2", "parameterMode", "parameterName", "reason", "confidence"],
    properties: {
      zone: { type: "string", enum: ["dimensions", "metrics", "filters", "parameters", "postFilters"] },
      name: { type: "string" },
      expression: { type: "string" },
      aggregation: { type: "string", enum: ["none", "sum", "count", "count_distinct", "avg", "min", "max"] },
      operator: { type: "string" },
      value: { type: "string" },
      value2: { type: "string" },
      parameterMode: { type: "string", enum: ["date_between", "between", "in", "equals"] },
      parameterName: { type: "string" },
      reason: { type: "string" },
      confidence: { type: "number" }
    }
  };

  return {
    type: "json_schema",
    name: "requirement_parse_result",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      required: [
        "title",
        "summary",
        "grain",
        "suggestions",
        "questions",
        "notes",
        "needsConfirmation",
        "confirmationQuestion",
        "confirmationOptions"
      ],
      properties: {
        title: { type: "string" },
        summary: { type: "string" },
        grain: { type: "string" },
        suggestions: {
          type: "array",
          maxItems: 18,
          items: suggestionShape
        },
        questions: {
          type: "array",
          maxItems: 8,
          items: { type: "string" }
        },
        notes: { type: "string" },
        needsConfirmation: { type: "boolean" },
        confirmationQuestion: { type: "string" },
        confirmationOptions: {
          type: "array",
          maxItems: 8,
          items: { type: "string" }
        }
      }
    }
  };
}

function chatActionSchema() {
  const fieldShape = {
    type: "object",
    additionalProperties: false,
    required: ["name", "type", "note"],
    properties: {
      name: { type: "string" },
      type: { type: "string", enum: ["string", "number", "date", "datetime", "boolean"] },
      note: { type: "string" }
    }
  };
  const blockShape = {
    type: "object",
    additionalProperties: false,
    required: ["name", "type", "expression", "aggregation", "filters", "description"],
    properties: {
      name: { type: "string" },
      type: { type: "string", enum: ["dimension", "metric", "filter", "calculation"] },
      expression: { type: "string" },
      aggregation: { type: "string", enum: ["none", "sum", "count", "count_distinct", "avg", "min", "max"] },
      filters: {
        type: "array",
        items: { type: "string" }
      },
      description: { type: "string" }
    }
  };

  return {
    type: "json_schema",
    name: "assistant_action_result",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["answer", "actions"],
      properties: {
        answer: { type: "string" },
        actions: {
          type: "array",
          maxItems: 10,
          items: {
            type: "object",
            additionalProperties: false,
            required: [
              "type",
              "block",
              "patch",
              "blockName",
              "zone",
              "tableName",
              "table",
              "field",
              "fieldName",
              "join",
              "joinId",
              "dialect",
              "placeIn",
              "aggregation",
              "operator",
              "value",
              "value2",
              "parameterMode",
              "parameterName",
              "alias",
              "sql",
              "blockNames",
              "mode",
              "requirementText",
              "requirementPlanJson",
              "previewMode"
            ],
            properties: {
              type: {
                type: "string",
                enum: [
                  "create_block",
                  "update_block",
                  "delete_block",
                  "place_block",
                  "remove_block_from_shelf",
                  "clear_shelf",
                  "clear_all_shelves",
                  "set_shelf_blocks",
                  "set_primary_table",
                  "create_table",
                  "update_table",
                  "delete_table",
                  "add_table_field",
                  "update_table_field",
                  "delete_table_field",
                  "add_join",
                  "update_join",
                  "remove_join",
                  "clear_joins",
                  "infer_joins",
                  "set_sql_dialect",
                  "set_metric_config",
                  "set_filter_config",
                  "set_parameter_config",
                  "set_having_config",
                  "set_ai_sql",
                  "clear_ai_sql",
                  "generate_ai_sql",
                  "set_requirement_text",
                  "set_requirement_plan",
                  "apply_requirement_plan",
                  "clear_requirement_plan",
                  "set_preview_mode",
                  "save_workspace",
                  "clear_workspace"
                ]
              },
              block: blockShape,
              patch: blockShape,
              blockName: { type: "string" },
              zone: { type: "string" },
              tableName: { type: "string" },
              table: {
                type: "object",
                additionalProperties: false,
                required: ["name", "alias", "fields"],
                properties: {
                  name: { type: "string" },
                  alias: { type: "string" },
                  fields: {
                    type: "array",
                    items: fieldShape
                  }
                }
              },
              field: fieldShape,
              fieldName: { type: "string" },
              placeIn: { type: "string" },
              dialect: { type: "string" },
              aggregation: { type: "string" },
              operator: { type: "string" },
              value: { type: "string" },
              value2: { type: "string" },
              parameterMode: { type: "string" },
              parameterName: { type: "string" },
              alias: { type: "string" },
              sql: { type: "string" },
              blockNames: {
                type: "array",
                maxItems: 30,
                items: { type: "string" }
              },
              mode: { type: "string" },
              requirementText: { type: "string" },
              requirementPlanJson: { type: "string" },
              previewMode: { type: "string" },
              joinId: { type: "string" },
              join: {
                type: "object",
                additionalProperties: false,
                required: ["type", "leftTable", "leftField", "rightTable", "rightField"],
                properties: {
                  type: { type: "string" },
                  leftTable: { type: "string" },
                  leftField: { type: "string" },
                  rightTable: { type: "string" },
                  rightField: { type: "string" }
                }
              }
            }
          }
        }
      }
    }
  };
}

function normalizeModel(body) {
  const tables = Array.isArray(body.tables)
    ? body.tables.map(normalizeTable).filter((table) => table.name)
    : legacyTablesFromBody(body);

  tables.forEach((table, index) => {
    table.alias = table.alias || `t${index + 1}`;
  });

  const primaryTableId = body.primaryTableId || tables[0]?.id || "";
  const primaryTable = tables.find((table) => table.id === primaryTableId) || tables[0] || null;
  const fields = tables.flatMap((table) =>
    table.fields.map((field) => ({
      tableId: table.id,
      tableName: table.name,
      alias: table.alias,
      name: field.name,
      type: field.type,
      note: field.note,
      semanticType: field.semanticType || "",
      storageFormat: field.storageFormat || "",
      profileConfidence: field.profileConfidence || 0,
      profileNote: field.profileNote || "",
      qualifiedName: `${table.name}.${field.name}`,
      expression: `${table.alias}.${quoteSqlIdentifier(field.name)}`
    }))
  );

  return {
    tables,
    primaryTable,
    joins: normalizeJoins(body.joins, tables),
    fields
  };
}

function legacyTablesFromBody(body) {
  const schema = normalizeSchema(body.schema);
  if (!schema.length) {
    return [];
  }

  const name = String(body.tableName || "").trim();
  if (!name) {
    return [];
  }

  return [{
    id: "legacy_table",
    name,
    alias: "t1",
    fields: schema
  }];
}

function normalizeTable(table) {
  return {
    id: String(table.id || `table_${Math.random().toString(16).slice(2)}`),
    name: String(table.name || "").trim(),
    alias: String(table.alias || "").trim(),
    fields: normalizeSchema(table.fields)
  };
}

function normalizeSchema(schema) {
  if (!Array.isArray(schema)) {
    return [];
  }

  return schema
    .map(normalizeSchemaField)
    .filter((field) => field.name);
}

function normalizeSchemaField(field) {
  const profile = fieldProfileFromField(field);
  return applyFieldProfile({
    name: String(field?.name || "").trim(),
    type: String(field?.type || "string").trim(),
    note: String(field?.note || "").trim()
  }, profile, String(field?.profiledAt || ""));
}

function normalizeFieldProfiles(profiles) {
  if (!Array.isArray(profiles)) return [];
  return profiles
    .map((profile) => ({
      field: String(profile?.field || profile?.name || "").trim(),
      semanticType: normalizeSemanticType(profile?.semanticType),
      storageFormat: String(profile?.storageFormat || "").trim(),
      confidence: clampConfidence(profile?.confidence),
      sampleValues: normalizeSampleValues(profile?.sampleValues),
      note: String(profile?.note || "").trim(),
      source: String(profile?.source || "manual_sample").trim() || "manual_sample"
    }))
    .filter((profile) => profile.field);
}

function fieldProfileFromField(field) {
  if (!field || typeof field !== "object") return null;
  const hasProfile = field.semanticType || field.storageFormat || field.profileConfidence || field.sampleValues || field.profileNote;
  if (!hasProfile) return null;
  return {
    field: String(field.name || "").trim(),
    semanticType: normalizeSemanticType(field.semanticType),
    storageFormat: String(field.storageFormat || "").trim(),
    confidence: clampConfidence(field.profileConfidence ?? field.confidence),
    sampleValues: normalizeSampleValues(field.sampleValues),
    note: String(field.profileNote || field.note || "").trim(),
    source: String(field.profileSource || "manual_sample").trim() || "manual_sample"
  };
}

function applyFieldProfile(field, profile, profiledAt = "") {
  const normalized = {
    name: String(field?.name || "").trim(),
    type: String(field?.type || "string").trim(),
    note: String(field?.note || "").trim()
  };

  if (!profile) {
    if (field?.semanticType) normalized.semanticType = normalizeSemanticType(field.semanticType);
    if (field?.storageFormat) normalized.storageFormat = String(field.storageFormat || "").trim();
    if (field?.profileConfidence !== undefined) normalized.profileConfidence = clampConfidence(field.profileConfidence);
    if (field?.sampleValues) normalized.sampleValues = normalizeSampleValues(field.sampleValues);
    if (field?.profileNote) normalized.profileNote = String(field.profileNote || "").trim();
    if (field?.profileSource) normalized.profileSource = String(field.profileSource || "").trim();
    if (field?.profiledAt) normalized.profiledAt = String(field.profiledAt || "").trim();
    return normalized;
  }

  normalized.semanticType = profile.semanticType;
  normalized.storageFormat = profile.storageFormat;
  normalized.profileConfidence = profile.confidence;
  normalized.sampleValues = profile.sampleValues;
  normalized.profileNote = profile.note;
  normalized.profileSource = profile.source;
  normalized.profiledAt = profiledAt || new Date().toISOString();
  return normalized;
}

function normalizeSemanticType(value) {
  const text = String(value || "unknown").trim().toLowerCase();
  return ["date", "datetime", "timestamp", "number", "boolean", "enum", "string", "unknown", "mixed"].includes(text)
    ? text
    : "unknown";
}

function normalizeSampleValues(values) {
  return Array.isArray(values)
    ? values.map((value) => String(value)).filter(Boolean).slice(0, 8)
    : [];
}

function normalizeJoins(joins, tables) {
  if (!Array.isArray(joins)) {
    return [];
  }

  const tableIds = new Set(tables.map((table) => table.id));
  return joins
    .map((join) => ({
      id: String(join.id || `join_${Math.random().toString(16).slice(2)}`),
      type: normalizeJoinType(join.type),
      leftTableId: String(join.leftTableId || ""),
      leftField: String(join.leftField || "").trim(),
      rightTableId: String(join.rightTableId || ""),
      rightField: String(join.rightField || "").trim()
    }))
    .filter((join) =>
      tableIds.has(join.leftTableId) &&
      tableIds.has(join.rightTableId) &&
      join.leftField &&
      join.rightField
    );
}

function normalizeJoinType(type) {
  const value = String(type || "LEFT JOIN").toUpperCase();
  return ["INNER JOIN", "LEFT JOIN", "RIGHT JOIN", "FULL JOIN"].includes(value) ? value : "LEFT JOIN";
}

function normalizeBlock(block, fields) {
  if (!block || typeof block !== "object") {
    return null;
  }

  const type = ["dimension", "metric", "filter", "calculation"].includes(block.type) ? block.type : "calculation";
  const aggregation = ["none", "sum", "count", "count_distinct", "avg", "min", "max"].includes(block.aggregation)
    ? block.aggregation
    : type === "metric" ? "sum" : "none";

  const expression = qualifyKnownFields(String(block.expression || block.name || "").trim(), fields);
  if (!expression) {
    return null;
  }

  return {
    id: `ai_${Date.now()}_${Math.random().toString(16).slice(2)}`,
    name: String(block.name || "未命名字段").trim(),
    type,
    expression,
    aggregation,
    filters: Array.isArray(block.filters)
      ? block.filters.map((filter) => qualifyKnownFields(String(filter), fields)).filter(Boolean)
      : [],
    description: String(block.description || "").trim()
  };
}

function normalizeRequirementPlan(plan, model, fallbackNotes = "", originalPrompt = "", options = {}) {
  const aiDriven = Boolean(options.aiDriven);
  let suggestions = Array.isArray(plan.suggestions)
    ? plan.suggestions.map((item) => normalizeRequirementSuggestion(item, model.fields)).filter(Boolean)
    : [];
  const aiConfirmation = aiDriven ? normalizeAiRequirementConfirmation(plan) : null;

  if (aiConfirmation) {
    return {
      source: process.env.OPENAI_API_KEY ? "openai" : "local",
      title: String(plan.title || inferRequirementTitle(plan.summary || originalPrompt)).trim(),
      summary: String(plan.summary || "这个需求里有一个口径需要先确认。").trim(),
      grain: String(plan.grain || "").trim(),
      suggestions,
      questions: aiConfirmation.questions,
      notes: String(plan.notes || fallbackNotes || "AI 认为需要先确认后再继续拆解。").trim(),
      needsConfirmation: true,
      confirmationKey: "ai_requirement_confirmation",
      confirmationQuestion: aiConfirmation.question,
      confirmationOptions: aiConfirmation.options
    };
  }

  const dateCandidates = findDateFieldCandidates(model.fields);
  const confirmedDateField = findConfirmedDateField(originalPrompt, dateCandidates);
  const blockingQuestion = confirmedDateField || aiDriven
    ? null
    : detectRequirementBlockingQuestion(originalPrompt, model.fields, suggestions);

  if (confirmedDateField) {
    suggestions = alignConfirmedDateSuggestions(suggestions, confirmedDateField, model.fields);
  }

  if (blockingQuestion) {
    suggestions = suggestions.filter((item) => !isBlockingDateSuggestion(item, model.fields));
    return {
      source: process.env.OPENAI_API_KEY ? "openai" : "local",
      title: String(plan.title || inferRequirementTitle(plan.summary || "")).trim(),
      summary: String(plan.summary || "这个需求里有一个字段口径需要先确认。").trim(),
      grain: String(plan.grain || "").trim(),
      suggestions,
      questions: [blockingQuestion.question],
      notes: String(plan.notes || fallbackNotes || "存在不确定字段，确认后再继续拆解。").trim(),
      needsConfirmation: true,
      confirmationKey: blockingQuestion.key,
      confirmationQuestion: blockingQuestion.question,
      confirmationOptions: blockingQuestion.options
    };
  }

  if (!aiDriven) {
    const promptFilterFields = findPromptFilterFields(originalPrompt, model.fields, confirmedDateField);
    if (promptFilterFields.length) {
      suggestions = enforcePromptFilterParameters(suggestions, promptFilterFields, model.fields);
    }

    suggestions = ensureDateRangeParameterSuggestion(suggestions, model.fields, originalPrompt, confirmedDateField);
  }

  return {
    source: process.env.OPENAI_API_KEY ? "openai" : "local",
    title: String(plan.title || inferRequirementTitle(plan.summary || "")).trim(),
    summary: String(plan.summary || "").trim(),
    grain: String(plan.grain || "").trim(),
    suggestions,
    questions: Array.isArray(plan.questions) ? plan.questions.map(String).filter(Boolean).slice(0, 8) : [],
    notes: String(plan.notes || fallbackNotes || "").trim(),
    needsConfirmation: false,
    confirmationKey: "",
    confirmationQuestion: "",
    confirmationOptions: []
  };
}

function normalizeAiRequirementConfirmation(plan) {
  const question = String(plan.confirmationQuestion || "").trim() ||
    (Array.isArray(plan.questions) ? String(plan.questions.find(Boolean) || "").trim() : "");
  if (!plan.needsConfirmation && !question) return null;

  const options = Array.isArray(plan.confirmationOptions)
    ? plan.confirmationOptions.map(String).map((item) => item.trim()).filter(Boolean).slice(0, 8)
    : [];
  const questions = [
    question || "AI 认为这个需求需要先确认一个口径。",
    ...(Array.isArray(plan.questions) ? plan.questions.map(String).map((item) => item.trim()).filter(Boolean) : [])
  ].filter(Boolean);

  return {
    question: question || questions[0] || "AI 认为这个需求需要先确认一个口径。",
    questions: [...new Set(questions)].slice(0, 8),
    options
  };
}

function normalizeRequirementSuggestion(item, fields) {
  if (!item || typeof item !== "object") return null;
  let zone = normalizeActionZone(item.zone);
  if (!zone) return null;
  const expression = qualifyKnownFields(String(item.expression || item.name || "").trim(), fields);
  if (!expression) return null;
  const dateLike = isRequirementDateLike(item, expression, fields);
  if (dateLike && (zone === "filters" || zone === "parameters")) {
    zone = "parameters";
  }

  const type = zone === "metrics" || zone === "postFilters"
    ? "metric"
    : zone === "dimensions" || zone === "parameters" ? "dimension" : "filter";
  const aggregation = normalizeAggregation(item.aggregation || (type === "metric" ? "sum" : "none"));
  const parameterMode = dateLike && zone === "parameters" ? "date_between" : normalizeParameterMode(item.parameterMode);
  const matchedField = findFieldByExpression(expression, fields);

  return {
    zone,
    name: String(item.name || expression).trim(),
    expression,
    type,
    aggregation,
    operator: normalizeRequirementOperator(item.operator, zone),
    value: String(item.value || "").trim(),
    value2: String(item.value2 || "").trim(),
    parameterMode,
    parameterName: sanitizeParameterName(item.parameterName || matchedField?.name || item.name || expression.split(".").pop()),
    reason: String(item.reason || (dateLike && zone === "parameters" ? "日期字段默认作为区间筛选器。" : "")).trim(),
    confidence: clampConfidence(item.confidence)
  };
}

function ensureDateRangeParameterSuggestion(suggestions, fields, prompt, preferredDateField = null) {
  const hasDateParameter = suggestions.some((item) => item.zone === "parameters" && isRequirementDateLike(item, item.expression, fields));
  if (hasDateParameter) return suggestions;

  const dateDimension = suggestions.find((item) => item.zone === "dimensions" && isRequirementDateLike(item, item.expression, fields));
  const promptNeedsDate = /(日期|时间|日|天|区间|起止|开始|结束|date|dt|time)/i.test(String(prompt || ""));
  const dateField = preferredDateField || (dateDimension
    ? findFieldByExpression(dateDimension.expression, fields)
    : promptNeedsDate ? findBestDateField(fields) : null);

  if (!dateField) return suggestions;

  return [
    ...suggestions,
    {
      zone: "parameters",
      name: `${dateField.name} 日期区间`,
      expression: dateField.expression,
      type: "dimension",
      aggregation: "none",
      operator: "=",
      value: "",
      value2: "",
      parameterMode: "date_between",
      parameterName: sanitizeParameterName(dateField.name),
      reason: "日期筛选按 BI 平台区间占位符生成。",
      confidence: 0.9
    }
  ];
}

function detectRequirementBlockingQuestion(prompt, fields, suggestions = []) {
  if (!promptNeedsDateFieldConfirmation(prompt, suggestions, fields)) return null;
  const candidates = findDateFieldCandidates(fields);
  if (candidates.length <= 1) return null;

  const options = candidates.slice(0, 8).map((field) => field.name);
  const optionText = candidates
    .slice(0, 6)
    .map((field) => {
      const note = field.note ? `（${field.note}）` : "";
      return `${field.name}${note}`;
    })
    .join("、");

  return {
    key: "date_field",
    options,
    question: `“统计日期”需要先确认使用哪个物理字段：${optionText}？请回复一个字段名，例如 ${options[0]}。`
  };
}

function promptNeedsDateFieldConfirmation(prompt, suggestions, fields) {
  const text = String(prompt || "");
  if (/(统计日期|日期口径|日期字段|日期筛选|日期区间)/i.test(text)) return true;
  if (/(筛选项|筛选器|过滤|条件)[\s\S]{0,120}(日期|时间|date|dt|ds)/i.test(text)) return true;
  return suggestions.some((item) => item.zone === "parameters" && isRequirementDateLike(item, item.expression, fields));
}

function findDateFieldCandidates(fields) {
  const seen = new Set();
  return fields.filter((field) => {
    const key = `${field.tableId}.${field.name}`;
    if (seen.has(key)) return false;
    const text = `${field.name || ""} ${field.type || ""} ${field.note || ""}`.toLowerCase();
    const dateLike = /(analysis_date|biz_date|(^|_)ds$|(^|_)dt$|date|day|time|created_at|create_time|pay_time|start_time|end_time|日期|时间|统计日|分区日)/i.test(text);
    if (!dateLike) return false;
    seen.add(key);
    return true;
  });
}

function findConfirmedDateField(prompt, candidates) {
  const text = String(prompt || "");
  const explicitField = findExplicitAnswerField(text, candidates);
  if (explicitField) return explicitField;

  return candidates.find((field) => {
    const name = escapeRegExp(field.name);
    const patterns = [
      new RegExp(`(?:统计日期|日期筛选|日期字段|日期口径|日期参数)[\\s\\S]{0,80}(?:使用|用|取|选择|选|对应|字段|=|:|：|为|是)[\\s\\S]{0,30}\\b${name}\\b`, "i"),
      new RegExp(`(?:使用|用|取|选择|选)[\\s\\S]{0,30}\\b${name}\\b[\\s\\S]{0,80}(?:作为|当作)?(?:统计日期|日期筛选|日期字段|日期口径|日期参数)`, "i"),
      new RegExp(`(?:补充确认|确认|回答)[\\s\\S]{0,100}\\b${name}\\b`, "i")
    ];
    return patterns.some((pattern) => pattern.test(text));
  }) || null;
}

function findExplicitAnswerField(text, candidates) {
  const lines = String(text || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean).reverse();
  const answerLine = lines.find((line) => /^(回答|答案|确认结果)\s*[:：=]/.test(line));
  if (answerLine) {
    const field = findCandidateMentionedInText(answerLine.replace(/^(回答|答案|确认结果)\s*[:：=]\s*/, ""), candidates);
    if (field) return field;
  }

  const directiveLine = lines.find((line) =>
    /^补充确认\s*[:：]/.test(line) &&
    !/(哪个|哪些|候选|请回复|例如)/.test(line)
  );
  if (directiveLine) {
    const field = findCandidateMentionedInText(directiveLine, candidates);
    if (field) return field;
  }

  return null;
}

function findCandidateMentionedInText(text, candidates) {
  const normalized = normalizeExpressionForMatch(text);
  return candidates.find((field) =>
    normalized === normalizeExpressionForMatch(field.name) ||
    normalized === normalizeExpressionForMatch(field.expression) ||
    normalized.endsWith(normalizeExpressionForMatch(`.${field.name}`))
  ) || candidates.find((field) => {
    const pattern = new RegExp(`(^|[^\\w$])${escapeRegExp(field.name)}($|[^\\w$])`, "i");
    return pattern.test(text);
  }) || null;
}

function alignConfirmedDateSuggestions(suggestions, confirmedField, fields) {
  return suggestions.map((item) => {
    if (!isBlockingDateSuggestion(item, fields)) return item;
    const isStatDate = /(统计日期|日期筛选|日期区间|日期参数)/.test(item.name || "");
    return {
      ...item,
      name: isStatDate ? "统计日期" : item.name,
      expression: confirmedField.expression,
      parameterName: item.zone === "parameters" ? sanitizeParameterName(confirmedField.name) : item.parameterName,
      parameterMode: item.zone === "parameters" ? "date_between" : item.parameterMode,
      reason: item.reason || `已按确认口径使用 ${confirmedField.name}。`
    };
  });
}

function findPromptFilterFields(prompt, fields, confirmedDateField = null) {
  const labels = extractPromptFilterLabels(prompt);
  const selected = [];
  const seen = new Set();

  for (const label of labels) {
    const field = isDateFilterLabel(label) && confirmedDateField
      ? confirmedDateField
      : findBestFieldForBusinessLabel(label, fields);
    if (!field || seen.has(field.expression)) continue;
    selected.push(field);
    seen.add(field.expression);
  }

  return selected;
}

function extractPromptFilterLabels(prompt) {
  const labels = [];
  const text = String(prompt || "");
  for (const match of text.matchAll(/筛选项\s*[:：]\s*([^\n\r]+)/g)) {
    match[1]
      .split(/(?:指标|维度|字段|数据表|条件)\s*[:：]/)[0]
      .split(/[、,，;；]/)
      .map((item) => item.trim())
      .filter(Boolean)
      .forEach((item) => labels.push(item.replace(/^\d+\.\s*/, "")));
  }
  return labels;
}

function isDateFilterLabel(label) {
  return /(统计日期|日期|时间|date|dt|ds)/i.test(String(label || ""));
}

function findBestFieldForBusinessLabel(label, fields) {
  const target = normalizeBusinessLabel(label);
  if (!target) return null;

  const scored = fields.map((field) => {
    const name = normalizeBusinessLabel(field.name);
    const note = normalizeBusinessLabel(field.note);
    let score = 0;
    if (name === target) score += 100;
    if (note === target) score += 80;
    if (name.includes(target) || target.includes(name)) score += 45;
    if (note.includes(target) || target.includes(note)) score += 30;
    return { field, score };
  }).filter((item) => item.score > 0);

  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.field || null;
}

function normalizeBusinessLabel(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[`"'\[\]\s._-]/g, "")
    .replace(/id/g, "id")
    .replace(/编号/g, "id");
}

function enforcePromptFilterParameters(suggestions, filterFields, fields) {
  const filterExpressions = new Set(filterFields.map((field) => normalizeExpressionForMatch(field.expression)));
  const next = [];

  for (const item of suggestions) {
    const matched = findFieldByExpression(item.expression, fields);
    const isPromptFilter = matched && filterExpressions.has(normalizeExpressionForMatch(matched.expression));
    if (!isPromptFilter) {
      next.push(item);
      continue;
    }

    if (item.zone === "parameters") {
      next.push(normalizePromptFilterParameter(item, matched));
    } else if (item.zone !== "dimensions") {
      next.push(item);
    }
  }

  for (const field of filterFields) {
    const exists = next.some((item) =>
      item.zone === "parameters" &&
      normalizeExpressionForMatch(item.expression) === normalizeExpressionForMatch(field.expression)
    );
    if (exists) continue;
    next.push(createPromptFilterParameter(field));
  }

  return next;
}

function normalizePromptFilterParameter(item, field) {
  const dateLike = isRequirementDateLike(item, field.expression, [field]);
  return {
    ...item,
    zone: "parameters",
    expression: field.expression,
    type: "dimension",
    aggregation: "none",
    parameterMode: dateLike ? "date_between" : normalizeParameterMode(item.parameterMode),
    parameterName: sanitizeParameterName(field.name),
    reason: item.reason || "需求单“筛选项”默认作为页面筛选器。"
  };
}

function createPromptFilterParameter(field) {
  const dateLike = isRequirementDateLike({ name: field.name }, field.expression, [field]);
  return {
    zone: "parameters",
    name: field.note || field.name,
    expression: field.expression,
    type: "dimension",
    aggregation: "none",
    operator: "=",
    value: "",
    value2: "",
    parameterMode: dateLike ? "date_between" : "in",
    parameterName: sanitizeParameterName(field.name),
    reason: "需求单“筛选项”默认作为页面筛选器。",
    confidence: 0.95
  };
}

function isBlockingDateSuggestion(item, fields) {
  if (!isRequirementDateLike(item, item.expression, fields)) return false;
  const text = `${item.name || ""} ${item.parameterName || ""} ${item.reason || ""}`.toLowerCase();
  return item.zone === "parameters" || /(统计日期|日期筛选|日期区间|日期参数|analysis_date|(^|_)ds$|(^|_)dt$)/i.test(text);
}

function isRequirementDateLike(item, expression, fields) {
  const matchedField = findFieldByExpression(expression, fields);
  const text = [
    item?.name,
    item?.parameterName,
    item?.reason,
    expression,
    matchedField?.name,
    matchedField?.type,
    matchedField?.note
  ].join(" ").toLowerCase();
  return /(analysis_date|biz_date|\bdt\b|date|day|time|created_at|create_time|pay_time|日期|时间|统计日|分区日)/i.test(text);
}

function findFieldByExpression(expression, fields) {
  const normalized = normalizeExpressionForMatch(expression);
  return fields.find((field) => normalizeExpressionForMatch(field.expression) === normalized) || null;
}

function normalizeExpressionForMatch(value) {
  return String(value || "").replace(/[`"'\[\]\s]/g, "").toLowerCase();
}

function findBestDateField(fields) {
  return fields.find((field) => /analysis_date/i.test(field.name)) ||
    fields.find((field) => /(^|_)dt$|date|day|time|created_at|create_time|pay_time/i.test(field.name)) ||
    fields.find((field) => /date|datetime/i.test(field.type));
}

function normalizeRequirementOperator(value, zone) {
  const text = String(value || "").trim().toLowerCase();
  const allowed = zone === "postFilters"
    ? [">", ">=", "<", "<=", "=", "!=", "between", "raw"]
    : ["=", "!=", ">", ">=", "<", "<=", "contains", "in", "not_in", "between", "is_null", "is_not_null", "raw"];
  return allowed.includes(text) ? text : zone === "postFilters" ? ">" : "=";
}

function clampConfidence(value) {
  const number = Number(value);
  if (Number.isNaN(number)) return 0.5;
  return Math.max(0, Math.min(1, number));
}

function inferRequirementTitle(prompt) {
  const text = String(prompt || "").replace(/\s+/g, " ").trim();
  if (!text) return "未命名看板方案";
  return text.slice(0, 26);
}

function localRequirementPlan(prompt, model, notes = "") {
  const suggestions = [];
  const dateField = findFieldByCandidates(model.fields, ["analysis_date", "dt", "date", "day", "create_time", "created_at", "pay_time"]);
  const amountField = findBestField(prompt, model.fields);

  if (dateField && /(日期|时间|天|日|趋势|每日|按天|区间)/i.test(prompt)) {
    suggestions.push({
      zone: "dimensions",
      name: "统计日期",
      expression: dateField.expression,
      aggregation: "none",
      operator: "=",
      value: "",
      value2: "",
      parameterMode: "date_between",
      parameterName: dateField.name,
      reason: "需求里出现日期/趋势/按天，建议作为分析维度。",
      confidence: 0.78
    });
    suggestions.push({
      zone: "parameters",
      name: "日期筛选",
      expression: dateField.expression,
      aggregation: "none",
      operator: "=",
      value: "",
      value2: "",
      parameterMode: "date_between",
      parameterName: dateField.name,
      reason: "看板通常需要日期区间筛选器。",
      confidence: 0.74
    });
  }

  if (amountField) {
    suggestions.push({
      zone: "metrics",
      name: cleanRequirementMetricName(prompt, amountField.name),
      expression: amountField.expression,
      aggregation: inferRequirementAggregation(prompt),
      operator: "=",
      value: "",
      value2: "",
      parameterMode: "in",
      parameterName: amountField.name,
      reason: "根据需求文本匹配到最相关的已导入字段。",
      confidence: 0.66
    });
  }

  const plan = normalizeRequirementPlan({
    title: inferRequirementTitle(prompt),
    summary: "已用本地规则基于已导入字段做初步拆解；复杂口径建议继续让 AI 解释或手动确认。",
    grain: dateField ? "按日期聚合" : "",
    suggestions,
    questions: [
      "这个看板的统计周期和默认日期范围是什么？",
      "核心指标是否需要排除异常、退款或测试数据？",
      "业务方希望哪些字段作为可交互筛选器？"
    ],
    notes
  }, model, notes, prompt);
  return { ...plan, source: "local" };
}

function inferRequirementAggregation(prompt) {
  if (/平均|人均|客单|avg/i.test(prompt)) return "avg";
  if (/去重|distinct|用户数|人数|uv/i.test(prompt)) return "count_distinct";
  if (/数量|次数|笔数|count|pv/i.test(prompt)) return "count";
  if (/最大|max/i.test(prompt)) return "max";
  if (/最小|min/i.test(prompt)) return "min";
  return "sum";
}

function cleanRequirementMetricName(prompt, fallback) {
  if (/平均|avg/i.test(prompt)) return `平均${fallback}`;
  if (/去重|用户数|人数|uv/i.test(prompt)) return `去重${fallback}`;
  if (/数量|次数|笔数|count|pv/i.test(prompt)) return `${fallback}计数`;
  return `合计${fallback}`;
}

function normalizeAssistantActions(actions, model) {
  if (!Array.isArray(actions)) {
    return [];
  }

  return actions
    .map((action) => normalizeAssistantAction(action, model))
    .filter(Boolean)
    .slice(0, 10);
}

function dedupeActions(actions) {
  const seen = new Set();
  const result = [];
  for (const action of actions) {
    const key = JSON.stringify(action);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(action);
  }
  return result.slice(0, 6);
}

function normalizeAssistantAction(action, model) {
  if (!action || typeof action !== "object") {
    return null;
  }

  const type = String(action.type || "").trim();
  if (type === "create_block") {
    const block = normalizeBlock(action.block, model.fields);
    if (!block) return null;
    return {
      type,
      block,
      placeIn: normalizeActionZone(action.placeIn || action.zone || block.type)
    };
  }

  if (type === "update_block") {
    const blockName = String(action.blockName || action.patch?.name || "").trim();
    const patch = normalizeBlock(action.patch, model.fields);
    if (!blockName || !patch) return null;
    return {
      type,
      blockName,
      patch,
      placeIn: normalizeActionZone(action.placeIn || action.zone || patch.type)
    };
  }

  if (type === "delete_block") {
    const blockName = String(action.blockName || action.block?.name || "").trim();
    if (!blockName) return null;
    return { type, blockName };
  }

  if (type === "place_block") {
    const blockName = String(action.blockName || action.block?.name || "").trim();
    const zone = normalizeActionZone(action.zone || action.placeIn);
    if (!blockName || !zone) return null;
    return { type, blockName, zone };
  }

  if (type === "remove_block_from_shelf") {
    const blockName = String(action.blockName || action.block?.name || "").trim();
    const zone = normalizeActionZone(action.zone || action.placeIn);
    if (!blockName || !zone) return null;
    return { type, blockName, zone };
  }

  if (type === "clear_shelf") {
    const zone = normalizeActionZone(action.zone || action.placeIn);
    if (!zone) return null;
    return { type, zone };
  }

  if (type === "clear_all_shelves") {
    return { type };
  }

  if (type === "set_shelf_blocks") {
    const zone = normalizeActionZone(action.zone || action.placeIn);
    const blockNames = Array.isArray(action.blockNames)
      ? action.blockNames.map(String).map((item) => item.trim()).filter(Boolean).slice(0, 30)
      : [];
    if (!zone || !blockNames.length) return null;
    const mode = /replace|覆盖|替换|重置/i.test(String(action.mode || "")) ? "replace" : "append";
    return { type, zone, blockNames, mode };
  }

  if (type === "set_primary_table") {
    const table = findModelTable(model, action.tableName);
    if (!table) return null;
    return { type, tableId: table.id, tableName: table.name };
  }

  if (type === "create_table") {
    const table = normalizeAssistantTable(action.table);
    if (!table) return null;
    return { type, table };
  }

  if (type === "update_table") {
    const table = findModelTable(model, action.tableName);
    const patch = normalizeAssistantTable(action.table);
    if (!table || !patch) return null;
    return { type, tableId: table.id, tableName: table.name, table: patch };
  }

  if (type === "delete_table") {
    const table = findModelTable(model, action.tableName);
    if (!table) return null;
    return { type, tableId: table.id, tableName: table.name };
  }

  if (type === "add_table_field") {
    const table = findModelTable(model, action.tableName);
    const field = normalizeAssistantField(action.field);
    if (!table || !field) return null;
    return { type, tableId: table.id, tableName: table.name, field };
  }

  if (type === "update_table_field") {
    const table = findModelTable(model, action.tableName);
    const fieldName = String(action.fieldName || action.field?.name || "").trim();
    const field = normalizeAssistantField(action.field);
    if (!table || !fieldName || !field) return null;
    return { type, tableId: table.id, tableName: table.name, fieldName, field };
  }

  if (type === "delete_table_field") {
    const table = findModelTable(model, action.tableName);
    const fieldName = String(action.fieldName || action.field?.name || "").trim();
    if (!table || !fieldName) return null;
    return { type, tableId: table.id, tableName: table.name, fieldName };
  }

  if (type === "add_join") {
    const join = normalizeAssistantJoin(action.join, model);
    if (!join) return null;
    return { type, join };
  }

  if (type === "update_join") {
    const joinId = String(action.joinId || "").trim();
    const join = normalizeAssistantJoin(action.join, model);
    if (!joinId || !join) return null;
    return { type, joinId, join };
  }

  if (type === "remove_join") {
    const joinId = String(action.joinId || "").trim();
    if (!joinId) return null;
    return { type, joinId };
  }

  if (type === "clear_joins") {
    return { type };
  }

  if (type === "infer_joins") {
    return { type };
  }

  if (type === "set_sql_dialect") {
    const dialect = normalizeSqlDialect(action.dialect || action.tableName || action.placeIn);
    return { type, dialect };
  }

  if (type === "set_metric_config") {
    const blockName = String(action.blockName || action.block?.name || action.fieldName || "").trim();
    if (!blockName) return null;
    return {
      type,
      blockName,
      aggregation: normalizeAggregation(action.aggregation),
      alias: String(action.alias || action.value || "").trim(),
      placeIn: "metrics"
    };
  }

  if (type === "set_filter_config") {
    const blockName = String(action.blockName || action.block?.name || action.fieldName || "").trim();
    if (!blockName) return null;
    return {
      type,
      blockName,
      operator: normalizeRequirementOperator(action.operator, "filters"),
      value: String(action.value || "").trim(),
      value2: String(action.value2 || "").trim(),
      placeIn: "filters"
    };
  }

  if (type === "set_parameter_config") {
    const blockName = String(action.blockName || action.block?.name || action.fieldName || "").trim();
    if (!blockName) return null;
    return {
      type,
      blockName,
      parameterMode: normalizeParameterMode(action.parameterMode || action.operator),
      parameterName: sanitizeParameterName(action.parameterName || action.value || blockName),
      placeIn: "parameters"
    };
  }

  if (type === "set_having_config") {
    const blockName = String(action.blockName || action.block?.name || action.fieldName || "").trim();
    if (!blockName) return null;
    return {
      type,
      blockName,
      aggregation: normalizeAggregation(action.aggregation),
      operator: normalizeRequirementOperator(action.operator, "postFilters"),
      value: String(action.value || "").trim(),
      value2: String(action.value2 || "").trim(),
      placeIn: "postFilters"
    };
  }

  if (type === "set_ai_sql") {
    const sql = String(action.sql || action.value || "").trim();
    if (!sql) return null;
    return { type, sql };
  }

  if (type === "clear_ai_sql" || type === "generate_ai_sql" || type === "apply_requirement_plan" || type === "clear_requirement_plan" || type === "save_workspace" || type === "clear_workspace") {
    return { type };
  }

  if (type === "set_requirement_text") {
    const requirementText = String(action.requirementText || action.value || "").trim();
    if (!requirementText) return null;
    return { type, requirementText };
  }

  if (type === "set_requirement_plan") {
    const requirementPlanJson = String(action.requirementPlanJson || action.value || "").trim();
    if (!requirementPlanJson) return null;
    return { type, requirementPlanJson };
  }

  if (type === "set_preview_mode") {
    const previewMode = String(action.previewMode || action.value || "").toLowerCase() === "table" ? "table" : "auto";
    return { type, previewMode };
  }

  return null;
}

function normalizeAssistantTable(table) {
  if (!table || typeof table !== "object") return null;
  const name = String(table.name || "").trim();
  if (!name) return null;
  return {
    id: `ai_table_${Date.now()}_${Math.random().toString(16).slice(2)}`,
    name,
    alias: normalizeAssistantAlias(table.alias || ""),
    fields: normalizeSchema(table.fields)
  };
}

function normalizeAssistantField(field) {
  if (!field || typeof field !== "object") return null;
  const name = String(field.name || "").trim();
  if (!name) return null;
  return {
    name,
    type: ["string", "number", "date", "datetime", "boolean"].includes(field.type) ? field.type : "string",
    note: String(field.note || "").trim()
  };
}

function normalizeAssistantAlias(alias) {
  const cleaned = String(alias || "").replace(/[^\w$]/g, "");
  return /^[a-zA-Z_]/.test(cleaned) ? cleaned : "";
}

function normalizeActionZone(value) {
  const text = String(value || "").toLowerCase();
  if (["dimensions", "dimension", "row", "rows", "维度"].includes(text)) return "dimensions";
  if (["metrics", "metric", "value", "values", "measure", "measures", "指标"].includes(text)) return "metrics";
  if (["filters", "filter", "where", "condition", "conditions", "条件", "固定条件", "过滤"].includes(text)) return "filters";
  if (["parameters", "parameter", "params", "param", "筛选", "筛选器", "参数", "占位符", "$val"].includes(text) || text.includes("$val")) return "parameters";
  if (["postfilters", "post_filters", "having", "聚合条件", "指标条件", "聚合后条件", "度量条件"].includes(text)) return "postFilters";
  return "";
}

function findModelTable(model, ref) {
  const text = String(ref || "").trim().toLowerCase();
  if (!text) return null;
  return model.tables.find((table) =>
    table.id.toLowerCase() === text ||
    table.name.toLowerCase() === text ||
    table.alias.toLowerCase() === text
  ) || null;
}

function normalizeAssistantJoin(join, model) {
  if (!join || typeof join !== "object") {
    return null;
  }

  const left = findModelTable(model, join.leftTable);
  const right = findModelTable(model, join.rightTable);
  const leftField = String(join.leftField || "").trim();
  const rightField = String(join.rightField || "").trim();
  if (!left || !right || !leftField || !rightField) {
    return null;
  }

  if (!left.fields.some((field) => field.name === leftField) || !right.fields.some((field) => field.name === rightField)) {
    return null;
  }

  return {
    id: `ai_join_${Date.now()}_${Math.random().toString(16).slice(2)}`,
    type: normalizeJoinType(join.type),
    leftTableId: left.id,
    leftField,
    rightTableId: right.id,
    rightField
  };
}

function localParseSchemaText(text, fallbackTableName) {
  const ddlTables = localParseCreateTables(text);
  if (ddlTables.length) {
    return ddlTables;
  }

  const extracted = extractLooseTableName(text, fallbackTableName);
  if (!extracted.tableName) {
    throw new Error("没有识别到表名。可以在表名输入框里填表名，或在文本第一行写表名。");
  }

  const fields = localParseLooseFields(extracted.fieldText, extracted.tableName);
  if (!fields.length) {
    throw new Error("没有识别到字段。");
  }

  return [{ name: extracted.tableName, fields }];
}

function extractLooseTableName(text, fallbackTableName) {
  const rawLines = String(text || "").split(/\r?\n/);
  const lines = rawLines.map((line) => line.trim()).filter(Boolean);
  let tableName = fallbackTableName;
  let consumedLineIndex = -1;

  for (let index = 0; index < lines.length; index += 1) {
    const line = stripLineNoise(lines[index]);
    const explicit = line.match(/^(?:表名|表|table|table_name)\s*[:：=]\s*([a-zA-Z_][\w.$-]*)/i);
    if (explicit) {
      tableName = cleanSqlName(explicit[1]);
      consumedLineIndex = index;
      break;
    }
  }

  if (!tableName && lines.length) {
    const first = stripLineNoise(lines[0]);
    if (isLikelyTableNameOnly(first)) {
      tableName = cleanSqlName(first);
      consumedLineIndex = 0;
    }
  }

  const fieldText = lines
    .filter((line, index) => index !== consumedLineIndex)
    .filter((line) => {
      const cleaned = cleanSqlName(stripLineNoise(line));
      return cleaned && cleaned !== tableName && !/^字段[:：]?$|^fields?[:：]?$/i.test(cleaned);
    })
    .join("\n");

  return { tableName: cleanSqlName(tableName), fieldText };
}

function localParseCreateTables(text) {
  const tables = [];
  const createPattern = /create\s+(?:or\s+replace\s+)?table\s+(?:if\s+not\s+exists\s+)?/ig;
  let match;

  while ((match = createPattern.exec(text))) {
    let cursor = match.index + match[0].length;
    while (/\s/.test(text[cursor])) cursor += 1;

    const nameStart = cursor;
    if (["`", "\"", "["].includes(text[cursor])) {
      const close = text[cursor] === "[" ? "]" : text[cursor];
      cursor += 1;
      while (cursor < text.length && text[cursor] !== close) cursor += 1;
      cursor += 1;
    } else {
      while (cursor < text.length && !/[\s(]/.test(text[cursor])) cursor += 1;
    }

    const tableName = cleanSqlName(text.slice(nameStart, cursor));
    const openIndex = text.indexOf("(", cursor);
    if (!tableName || openIndex === -1) continue;

    const closeIndex = findMatchingParen(text, openIndex);
    if (closeIndex === -1) continue;

    const fields = localParseDdlFields(text.slice(openIndex + 1, closeIndex));
    if (fields.length) {
      tables.push({ name: tableName, fields });
    }

    createPattern.lastIndex = closeIndex + 1;
  }

  return tables;
}

function localParseDdlFields(body) {
  return splitTopLevelCommas(body)
    .map((part) => part.replace(/--.*$/gm, "").trim())
    .filter(Boolean)
    .filter((line) => !/^(primary|unique|key|index|constraint|partition|cluster|sort|distribute)\b/i.test(line))
    .map((line) => {
      const match = line.match(/^(`[^`]+`|"[^"]+"|\[[^\]]+\]|[a-zA-Z_][\w$]*)\s+(.+)$/s);
      if (!match) return null;
      const name = cleanSqlName(match[1]);
      const rest = match[2].trim();
      const typeMatch = rest.match(/^([a-zA-Z]+(?:\s*\([^)]*\))?)/);
      const commentMatch = rest.match(/\bcomment\s+['"]([^'"]+)['"]/i);
      return {
        name,
        type: mapSqlType(typeMatch?.[1] || "string"),
        note: commentMatch?.[1] || ""
      };
    })
    .filter((field) => field?.name);
}

function localParseLooseFields(text, tableName) {
  const lines = String(text || "")
    .split(/\r?\n/)
    .map((line) => stripLineNoise(line).trim())
    .filter(Boolean)
    .filter((line) => !line.startsWith("--"))
    .filter((line) => !/^\|?\s*-{2,}/.test(line))
    .filter((line) => !/^(字段名|字段|field|column|name)\s*(\||,|\s)+/i.test(line));

  if (!lines.length) return [];

  if (lines.length === 1 || lines[0].includes(",") || lines[0].includes("\t")) {
    const segments = splitCsvLine(lines[0]).map((value) => value.trim()).filter(Boolean);
    if (segments.length > 1) {
      return segments
        .filter((segment) => !isTableLine(segment, tableName))
        .map(localParseFieldSegment)
        .filter((field) => field.name);
    }
  }

  return lines
    .filter((line) => !isTableLine(line, tableName))
    .map(localParseFieldSegment)
    .filter((field) => field.name);
}

function localParseFieldSegment(segment) {
  let cleaned = stripLineNoise(segment);
  cleaned = cleaned.replace(/^(字段|字段名|field|column)\s*[:：]\s*/i, "");
  cleaned = cleanSqlName(cleaned.split(/[，,|]/)[0].trim());
  if (!cleaned) return { name: "", type: "string", note: "" };

  const colonParts = cleaned.split(/[:：]/).map((part) => part.trim());
  if (colonParts.length >= 2 && looksLikeType(colonParts[1])) {
    return { name: cleanSqlName(colonParts[0]), type: mapSqlType(colonParts[1]), note: "" };
  }

  const parts = cleaned.split(/\s+/);
  if (parts.length >= 2 && looksLikeType(parts[1])) {
    return { name: cleanSqlName(parts[0]), type: mapSqlType(parts[1]), note: parts.slice(2).join(" ") };
  }

  return { name: cleaned, type: "string", note: "" };
}

function isTableLine(line, tableName) {
  const cleaned = cleanSqlName(stripLineNoise(line));
  if (!cleaned) return true;
  if (tableName && cleaned === tableName) return true;
  if (/^(表名|表|table|table_name)\s*[:：=]/i.test(line)) return true;
  return isLikelyTableNameOnly(cleaned) && !looksLikeFieldLine(cleaned);
}

function looksLikeFieldLine(line) {
  const parts = String(line || "").trim().split(/\s+/);
  return parts.length >= 2 && looksLikeType(parts[1]);
}

function isLikelyTableNameOnly(line) {
  const cleaned = cleanSqlName(line);
  return /^[a-zA-Z_][\w$]*(?:\.[a-zA-Z_][\w$]*)*$/.test(cleaned) &&
    /(^|_)(ods|dwd|dim|fact|ads|tmp|dm|table|tbl|summary|daily|detail)(_|$)/i.test(cleaned);
}

function stripLineNoise(line) {
  return String(line || "")
    .trim()
    .replace(/^[-*•\d.)\s]+/, "")
    .replace(/^`|`$/g, "")
    .trim();
}

function findMatchingParen(text, openIndex) {
  let depth = 0;
  let quote = "";
  for (let index = openIndex; index < text.length; index += 1) {
    const char = text[index];
    if (quote) {
      if (char === quote && text[index - 1] !== "\\") quote = "";
      continue;
    }
    if (char === "'" || char === "\"") {
      quote = char;
    } else if (char === "(") {
      depth += 1;
    } else if (char === ")") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

function splitTopLevelCommas(text) {
  const parts = [];
  let depth = 0;
  let quote = "";
  let start = 0;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quote) {
      if (char === quote && text[index - 1] !== "\\") quote = "";
      continue;
    }
    if (char === "'" || char === "\"") {
      quote = char;
    } else if (char === "(") {
      depth += 1;
    } else if (char === ")") {
      depth -= 1;
    } else if (char === "," && depth === 0) {
      parts.push(text.slice(start, index));
      start = index + 1;
    }
  }

  parts.push(text.slice(start));
  return parts;
}

function splitCsvLine(line) {
  const values = [];
  let current = "";
  let quote = "";

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quote) {
      if (char === quote && line[index + 1] === quote) {
        current += char;
        index += 1;
      } else if (char === quote) {
        quote = "";
      } else {
        current += char;
      }
    } else if (char === "\"" || char === "'") {
      quote = char;
    } else if (char === "," || char === "\t") {
      values.push(current);
      current = "";
    } else {
      current += char;
    }
  }

  values.push(current);
  return values;
}

function cleanSqlName(value) {
  return String(value || "")
    .trim()
    .replace(/^[`"\[]|[`"\]]$/g, "")
    .replace(/,$/, "")
    .trim();
}

function mapSqlType(type) {
  const value = String(type || "").toLowerCase();
  if (/int|decimal|numeric|number|double|float|real|bigint|smallint|tinyint/.test(value)) return "number";
  if (/datetime|timestamp/.test(value)) return "datetime";
  if (/\bdate\b/.test(value)) return "date";
  if (/bool/.test(value)) return "boolean";
  return "string";
}

function looksLikeType(value) {
  return /^(string|varchar|char|text|int|bigint|decimal|numeric|number|double|float|date|datetime|timestamp|boolean|bool)/i.test(value);
}

function heuristicBlockFromPrompt(prompt, fields) {
  const matched = findBestField(prompt, fields);
  const expression = matched?.expression || qualifyFormula(prompt, fields);
  if (!expression) {
    return null;
  }

  const lower = prompt.toLowerCase();
  const isFilter = /条件|过滤|只看|排除|where|状态|成功|失败|退款/.test(lower) && !/筛选器|占位符|\$val|参数/.test(lower);
  const isDimension = /按|分组|维度|每日|每天|月份|城市|渠道|类目|地区/.test(lower);
  const countDistinct = /去重|distinct|用户数|客户数|订单数/.test(lower);
  const count = /数量|次数|count|笔数/.test(lower);
  const avg = /平均|人均|客单|avg/.test(lower);

  let type = "metric";
  if (isFilter) type = "filter";
  if (isDimension) type = "dimension";

  let aggregation = "sum";
  if (type !== "metric") aggregation = "none";
  if (countDistinct) aggregation = "count_distinct";
  if (count && !countDistinct) aggregation = "count";
  if (avg) aggregation = "avg";

  return {
    id: `local_${Date.now()}`,
    name: cleanName(prompt),
    type,
    expression,
    aggregation,
    filters: inferFilters(prompt, fields),
    description: "由本地规则基于已导入字段生成，可继续手动调整。"
  };
}

function localAssistantAnswer(question, context, fields) {
  if (!fields.length) {
    return "请先导入真实表结构。没有表名和字段时，我不会编造指标公式或字段映射。";
  }

  const selected = context.selectedBlock;
  const fieldList = fields.map((field) => field.qualifiedName).join(", ");
  const joinCount = context.joins.length;

  if (/join|关联|多表|连接/i.test(question)) {
    return joinCount
      ? `当前已有 ${joinCount} 条关联关系。建议保证每张被拖入看板的表，都能通过主表一路 JOIN 到。`
      : "还没有配置表关联。先选主表，再在“多表关联”里配置主键/外键关系，SQL 才能生成 JOIN。";
  }

  if (/字段|匹配|公式/i.test(question)) {
    return `当前可用字段是：${fieldList}。建议公式只引用这些字段，跨表字段要先配置 JOIN。`;
  }

  if (selected) {
    return `${selected.name} 当前表达式是 ${selected.expression || "未填写"}。如果它跨表计算，先确认涉及的表已经有关联关系。`;
  }

  return "可以先把真实表结构导入进来，再用口语描述指标。我会尽量只从已导入字段里匹配，不会凭空补字段。";
}

function localAssistantActions(question, context, model) {
  const actions = [];
  const createBlock = localCreateBlockActionFromQuestion(question, model.fields);
  if (createBlock) {
    actions.push(createBlock);
  }

  if (/推断.*关联|自动.*关联|补.*关联|infer.*join/i.test(question)) {
    actions.push({
      type: "infer_joins",
      block: emptyActionBlock(),
      patch: emptyActionBlock(),
      blockName: "",
      zone: "",
      tableName: "",
      placeIn: "",
      join: emptyActionJoin()
    });
  }

  if (/(切换|改成|使用|生成).*(doris|abd|adb|sql\s*版本|sql\s*方言)/i.test(question)) {
    actions.push({
      type: "set_sql_dialect",
      block: emptyActionBlock(),
      patch: emptyActionBlock(),
      blockName: "",
      zone: "",
      tableName: "",
      table: emptyActionTable(),
      field: emptyActionField(),
      fieldName: "",
      placeIn: "",
      dialect: /doris/i.test(question) ? "doris" : "adb",
      joinId: "",
      join: emptyActionJoin()
    });
  }

  return normalizeAssistantActions(actions, model);
}

function localCreateBlockActionFromQuestion(question, fields) {
  if (!/(新增|添加|创建|新建|加一个|建一个).*(字段|指标|维度|筛选|条件|聚合|计算)/.test(question)) {
    return null;
  }

  const expression = extractActionExpression(question) || heuristicBlockFromPrompt(question, fields)?.expression || "";
  if (!expression) {
    return null;
  }

  const type = inferActionBlockType(question);
  const aggregation = inferActionAggregation(question, type);
  const name = extractActionName(question) || cleanName(question);

  return {
    type: "create_block",
    block: {
      name,
      type,
      expression,
      aggregation,
      filters: inferFilters(question, fields),
      description: "由 AI 助手根据你的指令自动新增，建议分析师审核口径。"
    },
    patch: emptyActionBlock(),
    blockName: "",
    zone: "",
    tableName: "",
    placeIn: inferActionPlaceIn(question, type),
    join: emptyActionJoin()
  };
}

function extractActionName(question) {
  const match = String(question || "").match(/(?:叫|名为|名称(?:是|为)?|字段名(?:是|为)?|指标名(?:是|为)?)[\s:：]*([^，,。；;\n]+)/);
  if (!match) return "";
  return match[1].replace(/(?:计算方法|计算方式|公式|口径|表达式).*$/g, "").trim();
}

function extractActionExpression(question) {
  const patterns = [
    /(?:计算方法|计算方式|公式|口径|表达式)[\s是为:：]*([^，。；;\n]+)/,
    /(?:等于|=)[\s]*([^，。；;\n]+)/
  ];

  for (const pattern of patterns) {
    const match = String(question || "").match(pattern);
    if (match?.[1]) return match[1].trim();
  }

  return "";
}

function inferActionBlockType(question) {
  if (/筛选器|参数|占位符|\$val/i.test(question)) return "dimension";
  if (/聚合条件|having|聚合后|指标条件/i.test(question)) return "metric";
  if (/条件|过滤|where/i.test(question)) return "filter";
  if (/维度|分组|按.+看|按.+拆/i.test(question)) return "dimension";
  if (/计算字段|计算列/i.test(question)) return "calculation";
  return "metric";
}

function inferActionPlaceIn(question, type) {
  if (/筛选器|参数|占位符|\$val/i.test(question)) return "parameters";
  if (/聚合条件|having|聚合后|指标条件/i.test(question)) return "postFilters";
  if (/条件|过滤|where/i.test(question)) return "filters";
  return type;
}

function inferActionAggregation(question, type) {
  if (type !== "metric") return "none";
  if (/去重|distinct/i.test(question)) return "count_distinct";
  if (/数量|次数|笔数|count/i.test(question)) return "count";
  if (/平均|人均|客单|avg/i.test(question)) return "avg";
  if (/最大|max/i.test(question)) return "max";
  if (/最小|min/i.test(question)) return "min";
  return "sum";
}

function emptyActionBlock() {
  return {
    name: "",
    type: "calculation",
    expression: "",
    aggregation: "none",
    filters: [],
    description: ""
  };
}

function emptyActionJoin() {
  return {
    type: "",
    leftTable: "",
    leftField: "",
    rightTable: "",
    rightField: ""
  };
}

function emptyActionFields() {
  return {
    aggregation: "",
    operator: "",
    value: "",
    value2: "",
    parameterMode: "",
    parameterName: "",
    alias: "",
    sql: ""
  };
}

function emptyActionTable() {
  return {
    name: "",
    alias: "",
    fields: []
  };
}

function emptyActionField() {
  return {
    name: "",
    type: "string",
    note: ""
  };
}

function normalizeSqlDialect(value) {
  const text = String(value || "").trim().toLowerCase();
  if (["doris", "apache doris"].includes(text)) return "doris";
  return "adb";
}

function findBestField(text, fields) {
  const normalized = String(text).toLowerCase();

  for (const field of fields) {
    if (
      normalized.includes(field.qualifiedName.toLowerCase()) ||
      normalized.includes(field.name.toLowerCase())
    ) {
      return field;
    }
  }

  const aliases = [
    ["gmv", ["gmv", "amount", "pay_amount", "payment_amount", "price", "total_amount"]],
    ["金额", ["amount", "pay_amount", "payment_amount", "price", "total_amount"]],
    ["订单", ["order_id", "order_no"]],
    ["用户", ["user_id", "customer_id", "member_id"]],
    ["时间", ["time", "date", "dt", "created_at", "paid_at"]],
    ["渠道", ["channel", "source", "platform"]],
    ["城市", ["city", "region", "province"]]
  ];

  for (const [keyword, candidates] of aliases) {
    if (!normalized.includes(keyword.toLowerCase())) {
      continue;
    }

    const found = fields.find((field) => {
      const lower = field.name.toLowerCase();
      return candidates.some((candidate) => lower.includes(candidate));
    });
    if (found) {
      return found;
    }
  }

  return null;
}

function qualifyFormula(prompt, fields) {
  const formulaMatch = prompt.match(/[a-zA-Z_][\w.]*\s*[-+*/]\s*[a-zA-Z_][\w.]*(?:\s*[-+*/]\s*[a-zA-Z_][\w.]*)*/);
  if (!formulaMatch) {
    return "";
  }

  const expression = qualifyKnownFields(formulaMatch[0], fields);
  const tokens = expression.match(/[a-zA-Z_][\w.]*/g) || [];
  const aliases = new Set(fields.map((field) => field.alias));
  const unknownTokens = tokens.filter((token) => {
    const [prefix] = token.split(".");
    return !aliases.has(prefix) && !fields.some((field) => field.name === token);
  });

  return unknownTokens.length ? "" : expression;
}

function qualifyKnownFields(expression, fields) {
  let result = String(expression || "").trim();
  if (!result) {
    return "";
  }

  for (const field of fields) {
    const tableFieldPattern = new RegExp(`\\b${escapeRegExp(field.tableName)}\\.${escapeRegExp(field.name)}\\b`, "g");
    result = result.replace(tableFieldPattern, field.expression);
  }

  for (const field of fields) {
    const sameNameCount = fields.filter((candidate) => candidate.name === field.name).length;
    if (sameNameCount !== 1) {
      continue;
    }
    const fieldPattern = new RegExp(`(?<![\\w.])${escapeRegExp(field.name)}\\b`, "g");
    result = result.replace(fieldPattern, field.expression);
  }

  return result;
}

function inferFilters(prompt, fields) {
  const filters = [];
  const statusField = findFieldByCandidates(fields, ["pay_status", "payment_status", "order_status", "status"]);
  const refundField = findFieldByCandidates(fields, ["refund_status", "refund_state", "is_refunded"]);

  if (/成功|支付成功|已支付/i.test(prompt) && statusField) {
    filters.push(`${statusField.expression} = 'success'`);
  }

  if (/排除退款|不含退款|扣退款/i.test(prompt) && refundField) {
    filters.push(`${refundField.expression} != 'refunded'`);
  }

  return filters;
}

function findFieldByCandidates(fields, candidates) {
  return fields.find((field) => {
    const lower = field.name.toLowerCase();
    return candidates.some((candidate) => lower === candidate || lower.includes(candidate));
  });
}

function quoteSqlIdentifier(identifier) {
  const text = String(identifier || "").trim();
  if (/^[a-zA-Z_][\w$]*$/.test(text)) {
    return text;
  }
  return `\`${text.replace(/`/g, "``")}\``;
}

function cleanName(prompt) {
  return prompt
    .replace(/[，。；;].*$/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 28) || "新字段";
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function safeJsonParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    const match = String(text || "").match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

function stripTerminalLimit(sql) {
  return String(sql || "")
    .trim()
    .replace(/\s+limit\s+\d+\s*;?\s*$/i, "")
    .trim();
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}

function sendJson(res, data, status = 200) {
  sendText(res, JSON.stringify(data), status, "application/json; charset=utf-8");
}

function sendText(res, text, status = 200, contentType = "text/plain; charset=utf-8") {
  res.writeHead(status, {
    "Content-Type": contentType,
    "Cache-Control": "no-store"
  });
  res.end(text);
}

function sendBuffer(res, buffer, status = 200, contentType = "application/octet-stream") {
  res.writeHead(status, {
    "Content-Type": contentType,
    "Cache-Control": "no-store"
  });
  res.end(buffer);
}

function loadDotEnv(filePath) {
  let content = "";
  try {
    content = readFileSync(filePath, "utf8");
  } catch {
    return;
  }

  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const index = trimmed.indexOf("=");
    if (index === -1) continue;
    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim().replace(/^['"]|['"]$/g, "");
    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

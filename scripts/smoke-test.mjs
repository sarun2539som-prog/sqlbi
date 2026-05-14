import { createAppServer } from "../server.js";
import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const port = 5197;
const server = createAppServer();
const knowledgePath = path.resolve("data", "knowledge-base.json");
const tableKnowledgePath = path.resolve("data", "table-knowledge-base.json");
const dashboardsPath = path.resolve("data", "dashboards");
let originalKnowledge = "";
let originalTableKnowledge = "";
let createdDashboardId = "";

try {
  try {
    originalKnowledge = await readFile(knowledgePath, "utf8");
  } catch {
    originalKnowledge = "";
  }
  try {
    originalTableKnowledge = await readFile(tableKnowledgePath, "utf8");
  } catch {
    originalTableKnowledge = "";
  }

  await new Promise((resolve) => server.listen(port, resolve));
  await waitForServer(port);

  const status = await fetchJson(`http://localhost:${port}/api/status`);
  assert(status.ok === true, "status endpoint should return ok=true");

  const html = await fetchText(`http://localhost:${port}/`);
  assert(html.includes("SQL BI Assistant"), "home page should contain app title");
  assert(html.includes("数据资产"), "home page should expose data asset panel");
  assert(html.includes("已保存字段逻辑"), "home page should expose reusable saved logic picker");

  const knowledgeBefore = await fetchJson(`http://localhost:${port}/api/knowledge-base`);
  assert(knowledgeBefore.workspace, "knowledge base should include workspace");

  const dashboardName = `冒烟看板_${Date.now()}`;
  const createdDashboard = await fetchJson(`http://localhost:${port}/api/dashboards`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: dashboardName })
  });
  createdDashboardId = createdDashboard.meta.id;
  assert(createdDashboard.meta.name === dashboardName, "dashboard create should preserve requested name");

  const listedDashboards = await fetchJson(`http://localhost:${port}/api/dashboards`);
  assert(listedDashboards.dashboards.some((dashboard) => dashboard.id === createdDashboardId), "dashboard list should include created dashboard");

  const savedDashboardWorkspace = await fetchJson(`http://localhost:${port}/api/dashboards/${createdDashboardId}/workspace`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      workspace: {
        tables: [
          {
            id: "dash_orders",
            name: "dash_order_table",
            alias: "d",
            fields: [
              { name: "analysis_date", type: "date" },
              { name: "amount", type: "number" }
            ]
          }
        ],
        primaryTableId: "dash_orders",
        joins: [],
        blocks: [],
        shelves: { dimensions: [], metrics: [], filters: [], parameters: [], postFilters: [] },
        previewMode: "auto",
        sqlDialect: "adb"
      }
    })
  });
  assert(savedDashboardWorkspace.workspace.tables.length === 1, "dashboard workspace should save separately");

  const chatResult = await fetchJson(`http://localhost:${port}/api/ai/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      dashboardId: createdDashboardId,
      question: "这个看板当前有什么字段？",
      tables: savedDashboardWorkspace.workspace.tables,
      primaryTableId: "dash_orders",
      joins: [],
      shelves: {},
      sql: "SELECT * FROM dash_order_table d"
    })
  });
  assert(typeof chatResult.answer === "string", "dashboard chat should answer");

  const aiContext = await fetchJson(`http://localhost:${port}/api/dashboards/${createdDashboardId}/ai-context`);
  assert(aiContext.messages.length >= 2, "dashboard AI context should save chat turns");

  const requirementPlan = await fetchJson(`http://localhost:${port}/api/ai/parse-requirement`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      dashboardId: createdDashboardId,
      prompt: "想看每天的金额合计，并支持日期区间筛选",
      tables: savedDashboardWorkspace.workspace.tables,
      primaryTableId: "dash_orders",
      joins: [],
      shelves: {},
      sqlDialect: "adb"
    })
  });
  assert(Array.isArray(requirementPlan.suggestions), "requirement parser should return suggestions");
  assert(requirementPlan.title || requirementPlan.summary, "requirement parser should return readable plan metadata");
  assert(
    requirementPlan.suggestions.some((item) =>
      item.zone === "parameters" &&
      item.parameterMode === "date_between" &&
      item.parameterName === "analysis_date"
    ),
    "requirement parser should turn date filters into date range BI parameters"
  );

  const ambiguousDatePlan = await fetchJson(`http://localhost:${port}/api/ai/parse-requirement`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt: "新增报表，筛选项：统计日期；指标：金额合计",
      tables: [
        {
          id: "amb_orders",
          name: "amb_order_table",
          alias: "a",
          fields: [
            { name: "analysis_date", type: "string", note: "记录最后更新数据的日期" },
            { name: "ds", type: "string", note: "分区日期" },
            { name: "create_time", type: "string", note: "创建日期" },
            { name: "amount", type: "number" }
          ]
        }
      ],
      primaryTableId: "amb_orders",
      joins: []
    })
  });
  assert(ambiguousDatePlan.needsConfirmation === true, "ambiguous date labels should block and ask for confirmation");
  assert(ambiguousDatePlan.questions.length === 1, "ambiguous requirement should ask one question at a time");
  assert(
    ambiguousDatePlan.questions[0].includes("analysis_date") && ambiguousDatePlan.questions[0].includes("ds"),
    "ambiguous date question should list candidate fields"
  );

  const confirmedDatePlan = await fetchJson(`http://localhost:${port}/api/ai/parse-requirement`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt: "新增报表，筛选项：统计日期；指标：金额合计\n补充确认：统计日期字段使用 ds",
      tables: [
        {
          id: "amb_orders",
          name: "amb_order_table",
          alias: "a",
          fields: [
            { name: "analysis_date", type: "string", note: "记录最后更新数据的日期" },
            { name: "ds", type: "string", note: "分区日期" },
            { name: "create_time", type: "string", note: "创建日期" },
            { name: "amount", type: "number" }
          ]
        }
      ],
      primaryTableId: "amb_orders",
      joins: []
    })
  });
  assert(confirmedDatePlan.needsConfirmation === false, "confirmed date field should continue parsing");
  assert(
    confirmedDatePlan.suggestions.some((item) =>
      item.zone === "parameters" &&
      item.parameterMode === "date_between" &&
      item.parameterName === "ds"
    ),
    "confirmed date field should drive the date range parameter"
  );

  const explicitAnswerDatePlan = await fetchJson(`http://localhost:${port}/api/ai/parse-requirement`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt: [
        "新增报表，筛选项：统计日期、campaign_id、product_id、是否投放中、是否结束；指标：曝光数、点击数",
        "补充确认：“统计日期”需要先确认使用哪个物理字段：event_date（业务事件日期）、launch_time（活动开始日期）、finish_time（活动结束日期）、analysis_date（数据统计日期）？请回复一个字段名，例如 event_date。",
        "回答：analysis_date"
      ].join("\n"),
      tables: [
        {
          id: "campaign_daily",
          name: "demo_mart.campaign_daily_summary",
          alias: "a",
          fields: [
            { name: "campaign_id", type: "string", note: "活动 ID" },
            { name: "product_id", type: "string", note: "商品 ID" },
            { name: "event_date", type: "string", note: "业务事件日期" },
            { name: "impression_cnt", type: "number", note: "曝光数" },
            { name: "click_cnt", type: "number", note: "点击数" },
            { name: "launch_time", type: "string", note: "活动开始日期" },
            { name: "finish_time", type: "string", note: "活动结束日期" },
            { name: "is_active", type: "number", note: "是否投放中" },
            { name: "is_finished", type: "number", note: "是否结束" },
            { name: "analysis_date", type: "string", note: "数据统计日期" }
          ]
        }
      ],
      primaryTableId: "campaign_daily",
      joins: []
    })
  });
  assert(explicitAnswerDatePlan.needsConfirmation === false, "explicit answer line should unblock date parsing");
  assert(
    explicitAnswerDatePlan.suggestions.some((item) =>
      item.zone === "parameters" &&
      item.parameterName === "analysis_date" &&
      item.expression.includes("analysis_date")
    ),
    "explicit answer should force analysis_date as the statistic date parameter"
  );
  assert(
    !explicitAnswerDatePlan.suggestions.some((item) =>
      item.zone === "parameters" &&
      /统计日期|日期/.test(item.name) &&
      item.expression.includes("event_date")
    ),
    "statistic date parameter should not fall back to event_date after answer=analysis_date"
  );

  const savedKnowledge = await fetchJson(`http://localhost:${port}/api/knowledge-base`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      workspace: {
        tables: [
          {
            id: "kb_orders",
            name: "kb_order_table",
            alias: "t1",
            fields: [
              { name: "amount", type: "number" },
              { name: "pay_status", type: "string" }
            ]
          }
        ],
        primaryTableId: "kb_orders",
        joins: [],
        blocks: [],
        shelves: { dimensions: [], metrics: [], filters: [], parameters: [], postFilters: [] },
        metricConfigs: {},
        parameterConfigs: {},
        havingConfigs: {},
        previewMode: "auto",
        sqlDialect: "doris"
      }
    })
  });
  assert(savedKnowledge.workspace.tables.length === 1, "knowledge base should save tables");
  assert(savedKnowledge.workspace.sqlDialect === "doris", "knowledge base should save SQL dialect");

  const parsedSchema = await fetchJson(`http://localhost:${port}/api/ai/parse-schema`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: [
        "demo_user_payment_daily",
        "user_id",
        "pay_amount number",
        "created_at datetime"
      ].join("\n")
    })
  });
  assert(parsedSchema.tables.length === 1, "schema parser should infer one table");
  assert(parsedSchema.tables[0].name === "demo_user_payment_daily", "schema parser should treat first line as table name");
  assert(!parsedSchema.tables[0].fields.some((field) => field.name === "demo_user_payment_daily"), "schema parser should not treat table name as field");

  const emptyParsed = await fetchJson(`http://localhost:${port}/api/ai/parse-metric`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt: "支付成功 GMV"
    })
  });
  assert(Array.isArray(emptyParsed.blocks), "empty parse should still return blocks array");
  assert(emptyParsed.blocks.length > 0, "parse should use knowledge base when request has no tables");
  assert(emptyParsed.blocks[0].expression.includes("t1."), "knowledge-backed parse should use alias");

  const parsed = await fetchJson(`http://localhost:${port}/api/ai/parse-metric`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt: "支付成功 GMV，排除退款",
      primaryTableId: "orders",
      tables: [
        {
          id: "orders",
          name: "dwd_order_detail",
          alias: "t1",
          fields: [
            { name: "order_id", type: "string" },
            { name: "pay_amount", type: "number" },
            { name: "pay_status", type: "string" },
            { name: "refund_status", type: "string" },
            { name: "pay_time", type: "datetime" }
          ]
        }
      ],
      joins: []
    })
  });

  assert(Array.isArray(parsed.blocks), "parse endpoint should return blocks");
  assert(parsed.blocks.length > 0, "parse endpoint should create at least one block from known fields");
  assert(parsed.blocks[0].expression.includes("t1."), "parsed expression should use table alias");

  const aiSql = await fetchJson(`http://localhost:${port}/api/ai/generate-sql`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ruleSql: "SELECT *\nFROM kb_order_table t1\nWHERE t1.pay_status IN ('$val{pay_status}')\nLIMIT 100;",
      sqlDialect: "adb",
      workspace: savedKnowledge.workspace
    })
  });
  assert(aiSql.sql.includes("$val{pay_status}"), "AI SQL fallback should preserve BI placeholders");

  const uniqueTableName = `smoke_table_${Date.now()}`;
  const checkNewTable = await fetchJson(`http://localhost:${port}/api/table-knowledge-base/check`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      tables: [
        {
          name: uniqueTableName,
          fields: [
            { name: "id", type: "string" },
            { name: "amount", type: "number" }
          ]
        }
      ]
    })
  });
  assert(checkNewTable.newTables.length === 1, "table knowledge should detect new tables");

  const savedTableKnowledge = await fetchJson(`http://localhost:${port}/api/table-knowledge-base/upsert`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sourceText: `CREATE TABLE ${uniqueTableName} (id string, amount decimal(18,2));`,
      source: "smoke",
      tables: checkNewTable.newTables
    })
  });
  assert(savedTableKnowledge.inserted.length === 1, "table knowledge should insert new tables");

  const profiledTableKnowledge = await fetchJson(`http://localhost:${port}/api/table-knowledge-base/profile`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      table: {
        name: uniqueTableName,
        fields: [
          { name: "id", type: "string" },
          { name: "analysis_date", type: "string", note: "统计日期" },
          { name: "amount", type: "number" }
        ]
      },
      sampleSql: `SELECT id, analysis_date, amount FROM ${uniqueTableName} LIMIT 50;`,
      profiles: [
        {
          field: "analysis_date",
          semanticType: "date",
          storageFormat: "yyyyMMdd",
          confidence: 0.95,
          sampleValues: ["20260512"],
          note: "8 位日期字符串"
        }
      ]
    })
  });
  assert(profiledTableKnowledge.ok === true, "table knowledge should save field profiles");
  assert(
    profiledTableKnowledge.saved.fields.some((field) => field.name === "analysis_date" && field.storageFormat === "yyyyMMdd"),
    "table knowledge should persist field storage format"
  );

  const checkExistingTable = await fetchJson(`http://localhost:${port}/api/table-knowledge-base/check`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tables: checkNewTable.newTables })
  });
  assert(checkExistingTable.newTables.length === 0, "table knowledge should not flag existing tables as new");

  console.log("Smoke test passed");
} finally {
  await new Promise((resolve) => server.close(resolve));
  if (originalKnowledge) {
    await writeFile(knowledgePath, originalKnowledge, "utf8");
  }
  if (originalTableKnowledge) {
    await writeFile(tableKnowledgePath, originalTableKnowledge, "utf8");
  } else {
    await rm(tableKnowledgePath, { force: true });
  }
  if (createdDashboardId) {
    await rm(path.join(dashboardsPath, createdDashboardId), { recursive: true, force: true });
  }
}

async function waitForServer(targetPort) {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    try {
      await fetchText(`http://localhost:${targetPort}/api/status`);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
  }

  throw new Error("Server did not start.");
}

async function fetchText(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) {
    throw new Error(`${url} returned ${response.status}`);
  }
  return response.text();
}

async function fetchJson(url, options) {
  return JSON.parse(await fetchText(url, options));
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

const schemaTypes = ["string", "number", "date", "datetime", "boolean"];
const joinTypes = ["LEFT JOIN", "INNER JOIN", "RIGHT JOIN", "FULL JOIN"];
const sqlDialects = {
  adb: {
    label: "ADB",
    description: "AnalyticDB/MySQL 风格"
  },
  doris: {
    label: "Doris",
    description: "Apache Doris 风格"
  }
};
const blockTypeLabels = {
  dimension: "维度",
  metric: "指标",
  filter: "条件",
  calculation: "计算"
};
const aggregationLabels = {
  none: "原值",
  sum: "合计",
  count: "计数",
  count_distinct: "去重计数",
  avg: "平均",
  min: "最小",
  max: "最大"
};

const state = {
  dashboards: [],
  currentDashboardId: "",
  currentDashboardName: "",
  tables: [],
  primaryTableId: "",
  joins: [],
  blocks: [],
  shelves: {
    dimensions: [],
    metrics: [],
    filters: [],
    parameters: [],
    postFilters: []
  },
  metricConfigs: {},
  filterConfigs: {},
  parameterConfigs: {},
  havingConfigs: {},
  previewMode: "auto",
  sqlDialect: "adb",
  selectedBlockId: null,
  aiSql: "",
  sqlView: "rule",
  sqlReview: null,
  requirementPlan: null,
  requirementParsing: false,
  sampleProfiler: {
    tableId: "",
    profiles: []
  },
  tableKnowledge: {
    tables: [],
    search: "",
    selectedId: ""
  },
  blockLibrary: {
    search: "",
    tableId: "all"
  }
};

let knowledgeBaseReady = false;
let saveTimer = null;
let lastSavedSnapshot = "";
let lastSqlPayloadSnapshot = "";

const dom = {
  apiStatus: document.querySelector("#apiStatus"),
  knowledgeStatus: document.querySelector("#knowledgeStatus"),
  dashboardSelect: document.querySelector("#dashboardSelect"),
  newDashboardBtn: document.querySelector("#newDashboardBtn"),
  deleteDashboardBtn: document.querySelector("#deleteDashboardBtn"),
  saveDraftBtn: document.querySelector("#saveDraftBtn"),
  exportBtn: document.querySelector("#exportBtn"),
  clearModelBtn: document.querySelector("#clearModelBtn"),
  importTableName: document.querySelector("#importTableName"),
  schemaText: document.querySelector("#schemaText"),
  schemaFile: document.querySelector("#schemaFile"),
  chooseSchemaFileBtn: document.querySelector("#chooseSchemaFileBtn"),
  parseSchemaTextBtn: document.querySelector("#parseSchemaTextBtn"),
  savedLogicSearch: document.querySelector("#savedLogicSearch"),
  savedLogicSelect: document.querySelector("#savedLogicSelect"),
  refreshSavedLogicBtn: document.querySelector("#refreshSavedLogicBtn"),
  fillSavedLogicBtn: document.querySelector("#fillSavedLogicBtn"),
  applySavedLogicBtn: document.querySelector("#applySavedLogicBtn"),
  savedLogicPreview: document.querySelector("#savedLogicPreview"),
  sampleProfileTableSelect: document.querySelector("#sampleProfileTableSelect"),
  sampleSqlOutput: document.querySelector("#sampleSqlOutput"),
  copySampleSqlBtn: document.querySelector("#copySampleSqlBtn"),
  refreshSampleSqlBtn: document.querySelector("#refreshSampleSqlBtn"),
  sampleDataInput: document.querySelector("#sampleDataInput"),
  analyzeSampleBtn: document.querySelector("#analyzeSampleBtn"),
  skipSampleProfileBtn: document.querySelector("#skipSampleProfileBtn"),
  sampleProfileResult: document.querySelector("#sampleProfileResult"),
  requirementInput: document.querySelector("#requirementInput"),
  parseRequirementBtn: document.querySelector("#parseRequirementBtn"),
  clearRequirementBtn: document.querySelector("#clearRequirementBtn"),
  requirementResult: document.querySelector("#requirementResult"),
  applyRequirementBtn: document.querySelector("#applyRequirementBtn"),
  addTableBtn: document.querySelector("#addTableBtn"),
  primaryTableSelect: document.querySelector("#primaryTableSelect"),
  tableList: document.querySelector("#tableList"),
  addJoinBtn: document.querySelector("#addJoinBtn"),
  inferJoinsBtn: document.querySelector("#inferJoinsBtn"),
  joinList: document.querySelector("#joinList"),
  blockList: document.querySelector("#blockList"),
  blockSearchInput: document.querySelector("#blockSearchInput"),
  blockTableFilter: document.querySelector("#blockTableFilter"),
  blockCount: document.querySelector("#blockCount"),
  blockTemplate: document.querySelector("#blockTemplate"),
  naturalInput: document.querySelector("#naturalInput"),
  parseMetricBtn: document.querySelector("#parseMetricBtn"),
  blockNameInput: document.querySelector("#blockNameInput"),
  blockExpressionInput: document.querySelector("#blockExpressionInput"),
  blockTypeInput: document.querySelector("#blockTypeInput"),
  blockAggInput: document.querySelector("#blockAggInput"),
  addManualBlockBtn: document.querySelector("#addManualBlockBtn"),
  clearBlocksBtn: document.querySelector("#clearBlocksBtn"),
  dimensionsZone: document.querySelector("#dimensionsZone"),
  metricsZone: document.querySelector("#metricsZone"),
  filtersZone: document.querySelector("#filtersZone"),
  parametersZone: document.querySelector("#parametersZone"),
  postFiltersZone: document.querySelector("#postFiltersZone"),
  dashboardPreview: document.querySelector("#dashboardPreview"),
  previewTitle: document.querySelector("#previewTitle"),
  sqlOutput: document.querySelector("#sqlOutput"),
  sqlMeta: document.querySelector("#sqlMeta"),
  sqlReviewBtn: document.querySelector("#sqlReviewBtn"),
  sqlReviewResult: document.querySelector("#sqlReviewResult"),
  sqlDialectSelect: document.querySelector("#sqlDialectSelect"),
  aiSqlBtn: document.querySelector("#aiSqlBtn"),
  copySqlBtn: document.querySelector("#copySqlBtn"),
  selectedBlockPanel: document.querySelector("#selectedBlockPanel"),
  chatLog: document.querySelector("#chatLog"),
  chatInput: document.querySelector("#chatInput"),
  askAiBtn: document.querySelector("#askAiBtn")
};

bootstrap();

async function bootstrap() {
  wireEvents();
  render();
  await Promise.all([refreshApiStatus(), loadKnowledgeBase(), loadSavedLogicLibrary()]);
}

function bindEvent(element, eventName, handler) {
  if (!element) return false;
  element.addEventListener(eventName, handler);
  return true;
}

function wireEvents() {
  bindEvent(dom.saveDraftBtn, "click", async () => {
    try {
      await saveKnowledgeBase("manual");
      flashButton(dom.saveDraftBtn, "已保存");
    } catch (error) {
      setKnowledgeStatus("保存失败", "error");
      addChatMessage("assistant", `保存知识库失败：${error.message}`);
    }
  });

  bindEvent(dom.exportBtn, "click", exportWorkspace);
  bindEvent(dom.newDashboardBtn, "click", createNewDashboard);
  bindEvent(dom.deleteDashboardBtn, "click", deleteCurrentDashboard);
  bindEvent(dom.dashboardSelect, "change", switchDashboard);

  bindEvent(dom.clearModelBtn, "click", () => {
    state.tables = [];
    state.primaryTableId = "";
    state.joins = [];
    state.blocks = [];
    state.shelves = emptyShelves();
    state.metricConfigs = {};
    state.filterConfigs = {};
    state.parameterConfigs = {};
    state.havingConfigs = {};
    state.previewMode = "auto";
    state.sqlDialect = "adb";
    state.selectedBlockId = null;
    state.aiSql = "";
    state.sqlView = "rule";
    state.requirementPlan = null;
    state.sampleProfiler = { tableId: "", profiles: [] };
    dom.requirementInput.value = "";
    dom.sampleDataInput.value = "";
    renderRequirementPlan();
    render();
  });

  bindEvent(dom.chooseSchemaFileBtn, "click", () => dom.schemaFile?.click());
  bindEvent(dom.schemaFile, "change", handleSchemaFile);
  bindEvent(dom.parseSchemaTextBtn, "click", parseSchemaText);
  bindEvent(dom.savedLogicSearch, "input", () => {
    state.tableKnowledge.search = dom.savedLogicSearch.value.trim();
    renderSavedLogicLibrary();
  });
  bindEvent(dom.savedLogicSelect, "change", () => {
    state.tableKnowledge.selectedId = dom.savedLogicSelect.value;
    renderSavedLogicLibrary();
  });
  bindEvent(dom.refreshSavedLogicBtn, "click", () => loadSavedLogicLibrary({ preserveSelection: true }));
  bindEvent(dom.fillSavedLogicBtn, "click", fillSavedLogicIntoImportBox);
  bindEvent(dom.applySavedLogicBtn, "click", applySavedLogicToWorkspace);
  bindEvent(dom.sampleProfileTableSelect, "change", () => {
    state.sampleProfiler.tableId = dom.sampleProfileTableSelect.value;
    state.sampleProfiler.profiles = [];
    renderSampleProfiler();
  });
  bindEvent(dom.copySampleSqlBtn, "click", copySampleSql);
  bindEvent(dom.refreshSampleSqlBtn, "click", renderSampleProfiler);
  bindEvent(dom.analyzeSampleBtn, "click", analyzeSampleAndSaveProfile);
  bindEvent(dom.skipSampleProfileBtn, "click", skipSampleProfileAndSave);
  bindEvent(dom.parseRequirementBtn, "click", parseRequirementWorkflow);
  bindEvent(dom.clearRequirementBtn, "click", clearRequirementWorkflow);
  bindEvent(dom.applyRequirementBtn, "click", applyRequirementPlan);
  bindEvent(dom.addTableBtn, "click", addManualTable);
  bindEvent(dom.primaryTableSelect, "change", () => {
    state.primaryTableId = dom.primaryTableSelect.value;
    renderSql();
  });
  bindEvent(dom.sqlDialectSelect, "change", () => {
    state.sqlDialect = normalizeSqlDialect(dom.sqlDialectSelect.value);
    renderSql();
  });
  bindEvent(dom.addJoinBtn, "click", addJoin);
  bindEvent(dom.inferJoinsBtn, "click", inferJoins);
  bindEvent(dom.parseMetricBtn, "click", parseNaturalMetric);
  bindEvent(dom.blockSearchInput, "input", () => {
    state.blockLibrary.search = dom.blockSearchInput.value.trim();
    renderBlocks();
  });
  bindEvent(dom.blockTableFilter, "change", () => {
    state.blockLibrary.tableId = dom.blockTableFilter.value || "all";
    renderBlocks();
  });
  bindEvent(dom.addManualBlockBtn, "click", addManualBlock);
  bindEvent(dom.clearBlocksBtn, "click", () => {
    state.blocks = [];
    removeMissingShelfBlocks();
    render();
  });
  bindEvent(dom.copySqlBtn, "click", copySql);
  bindEvent(dom.aiSqlBtn, "click", generateAiSql);
  bindEvent(dom.sqlReviewBtn, "click", reviewCurrentSql);
  bindEvent(dom.askAiBtn, "click", askAssistant);

  document.querySelectorAll(".tab").forEach((tab) => {
    bindEvent(tab, "click", () => switchTab(tab.dataset.tab));
  });

  Object.entries(zoneMap()).forEach(([zone, element]) => {
    if (!element) return;
    bindEvent(element, "dragover", (event) => {
      event.preventDefault();
      element.classList.add("drag-over");
    });
    bindEvent(element, "dragleave", () => element.classList.remove("drag-over"));
    bindEvent(element, "drop", (event) => {
      event.preventDefault();
      element.classList.remove("drag-over");
      placeBlock(event.dataTransfer.getData("text/plain"), zone);
    });
  });
}

async function refreshApiStatus() {
  try {
    const status = await requestJson("/api/status");
    dom.apiStatus.textContent = status.hasOpenAIKey ? `OpenAI 已连接 · ${status.model}` : "本地解析模式";
    dom.apiStatus.className = `status-pill ${status.hasOpenAIKey ? "ready" : "local"}`;
  } catch {
    dom.apiStatus.textContent = "服务未连接";
    dom.apiStatus.className = "status-pill";
  }
}

async function loadKnowledgeBase() {
  setKnowledgeStatus("看板读取中", "pending");
  try {
    const data = await requestJson("/api/dashboards");
    state.dashboards = Array.isArray(data.dashboards) ? data.dashboards : [];
    renderDashboardSelect();
    const preferredId = localStorage.getItem("sqlBiCurrentDashboardId");
    const dashboardId = state.dashboards.some((dashboard) => dashboard.id === preferredId)
      ? preferredId
      : data.currentDashboardId || state.dashboards[0]?.id || "";
    if (!dashboardId) {
      throw new Error("没有可用看板。");
    }
    const dashboard = await requestJson(`/api/dashboards/${encodeURIComponent(dashboardId)}`);
    applyDashboard(dashboard);
    render();
    knowledgeBaseReady = true;
    setKnowledgeStatus("看板已同步", "ready");
  } catch (error) {
    knowledgeBaseReady = true;
    setKnowledgeStatus("看板未连接", "error");
    addChatMessage("assistant", `看板读取失败：${error.message}`);
  }
}

async function loadSavedLogicLibrary(options = {}) {
  if (!dom.savedLogicSelect) return;
  try {
    const data = await requestJson("/api/table-knowledge-base");
    const tables = Array.isArray(data.tables) ? data.tables : [];
    state.tableKnowledge.tables = tables;
    if (!options.preserveSelection || !tables.some((table) => table.id === state.tableKnowledge.selectedId)) {
      state.tableKnowledge.selectedId = tables[0]?.id || "";
    }
    renderSavedLogicLibrary();
  } catch (error) {
    state.tableKnowledge.tables = [];
    state.tableKnowledge.selectedId = "";
    dom.savedLogicPreview.textContent = `字段逻辑库读取失败：${error.message}`;
    renderSavedLogicLibrary();
  }
}

function applyDashboard(dashboard) {
  const meta = dashboard.meta || {};
  state.currentDashboardId = String(meta.id || "");
  state.currentDashboardName = String(meta.name || "未命名看板");
  if (state.currentDashboardId) {
    localStorage.setItem("sqlBiCurrentDashboardId", state.currentDashboardId);
  }
  applyWorkspace(dashboard.workspace || {});
  renderDashboardSelect();
  renderChatHistory(dashboard.aiContext?.messages || []);
  lastSavedSnapshot = JSON.stringify(createKnowledgePayload());
}

function applyWorkspace(workspace) {
  state.tables = Array.isArray(workspace.tables) ? clone(workspace.tables) : [];
  state.primaryTableId = String(workspace.primaryTableId || state.tables[0]?.id || "");
  state.joins = Array.isArray(workspace.joins) ? clone(workspace.joins) : [];
  state.blocks = Array.isArray(workspace.blocks) ? clone(workspace.blocks) : [];
  state.shelves = normalizeClientShelves(workspace.shelves);
  state.metricConfigs = normalizeMetricConfigs(workspace.metricConfigs);
  state.filterConfigs = normalizeFilterConfigs(workspace.filterConfigs);
  state.parameterConfigs = normalizeParameterConfigs(workspace.parameterConfigs);
  state.havingConfigs = normalizeHavingConfigs(workspace.havingConfigs);
  state.previewMode = workspace.previewMode === "table" ? "table" : "auto";
  state.sqlDialect = normalizeSqlDialect(workspace.sqlDialect);
  state.selectedBlockId = null;
  state.aiSql = "";
  state.sqlView = "rule";
  state.sqlReview = null;
  state.requirementPlan = null;
  if (dom.requirementInput) dom.requirementInput.value = String(workspace.requirementText || "");
  state.requirementPlan = workspace.requirementPlan ? normalizeRequirementPlanClient(workspace.requirementPlan) : null;
  state.sampleProfiler = {
    tableId: state.primaryTableId || state.tables[0]?.id || "",
    profiles: []
  };
  renderRequirementPlan();
}

function renderDashboardSelect() {
  if (!dom.dashboardSelect) return;
  dom.dashboardSelect.innerHTML = "";
  state.dashboards.forEach((dashboard) => {
    const option = document.createElement("option");
    option.value = dashboard.id;
    option.textContent = dashboard.name || dashboard.id;
    option.selected = dashboard.id === state.currentDashboardId;
    dom.dashboardSelect.appendChild(option);
  });
  dom.dashboardSelect.title = state.currentDashboardName
    ? `当前看板：${state.currentDashboardName}`
    : "当前看板";
}

async function createNewDashboard() {
  const name = prompt("给这个看板需求起个名字");
  if (!name?.trim()) return;

  try {
    if (state.currentDashboardId) {
      await saveKnowledgeBase("manual");
    }
    setButtonLoading(dom.newDashboardBtn, true, "新建中...");
    const dashboard = await requestJson("/api/dashboards", {
      method: "POST",
      body: { name: name.trim() }
    });
    upsertDashboardMeta(dashboard.meta);
    applyDashboard(dashboard);
    render();
    setKnowledgeStatus("新看板已创建", "ready");
    addChatMessage("assistant", `已创建看板「${dashboard.meta.name}」，并单独保存到 data/dashboards/${dashboard.meta.folderName}/。`);
  } catch (error) {
    addChatMessage("assistant", `新建看板失败：${error.message}`);
  } finally {
    setButtonLoading(dom.newDashboardBtn, false, "新建看板");
  }
}

async function switchDashboard() {
  const dashboardId = dom.dashboardSelect.value;
  if (!dashboardId || dashboardId === state.currentDashboardId) return;

  try {
    if (state.currentDashboardId) {
      await saveKnowledgeBase("manual");
    }
    setKnowledgeStatus("切换看板中", "pending");
    const dashboard = await requestJson(`/api/dashboards/${encodeURIComponent(dashboardId)}`);
    upsertDashboardMeta(dashboard.meta);
    applyDashboard(dashboard);
    render();
    setKnowledgeStatus("看板已同步", "ready");
  } catch (error) {
    setKnowledgeStatus("切换失败", "error");
    addChatMessage("assistant", `切换看板失败：${error.message}`);
    renderDashboardSelect();
  }
}

async function deleteCurrentDashboard() {
  const dashboardId = state.currentDashboardId;
  if (!dashboardId) return;

  const dashboardName = state.currentDashboardName || dashboardId;
  if (!confirm(`确定删除看板「${dashboardName}」吗？\n该看板文件夹、草稿和 AI 上下文都会被删除。`)) {
    return;
  }

  try {
    setButtonLoading(dom.deleteDashboardBtn, true, "删除中...");
    setKnowledgeStatus("删除看板中", "pending");
    const result = await requestJson(`/api/dashboards/${encodeURIComponent(dashboardId)}`, {
      method: "DELETE"
    });

    state.dashboards = Array.isArray(result.dashboards) ? result.dashboards : [];
    const nextDashboardId = result.currentDashboardId || state.dashboards[0]?.id || "";
    if (!nextDashboardId) {
      throw new Error("删除后没有可切换的看板。");
    }

    const dashboard = await requestJson(`/api/dashboards/${encodeURIComponent(nextDashboardId)}`);
    applyDashboard(dashboard);
    render();
    setKnowledgeStatus("看板已删除", "ready");
    addChatMessage("assistant", `已删除看板「${dashboardName}」，当前切换到「${state.currentDashboardName}」。`);
  } catch (error) {
    setKnowledgeStatus("删除失败", "error");
    addChatMessage("assistant", `删除看板失败：${error.message}`);
    renderDashboardSelect();
  } finally {
    setButtonLoading(dom.deleteDashboardBtn, false, "删除看板");
  }
}

function upsertDashboardMeta(meta) {
  if (!meta?.id) return;
  const index = state.dashboards.findIndex((dashboard) => dashboard.id === meta.id);
  if (index === -1) {
    state.dashboards.unshift(meta);
  } else {
    state.dashboards[index] = { ...state.dashboards[index], ...meta };
  }
  state.dashboards.sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)));
}

function renderChatHistory(messages) {
  dom.chatLog.innerHTML = "";
  const visibleMessages = Array.isArray(messages) ? messages.filter((message) => ["user", "assistant"].includes(message.role)) : [];
  visibleMessages.slice(-50).forEach((message) => {
    addChatMessage(message.role, message.content, { persist: false });
  });
}

function scheduleKnowledgeSave() {
  if (!knowledgeBaseReady) return;
  setKnowledgeStatus("看板有未保存更改", "dirty");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveKnowledgeBase("auto").catch((error) => {
      setKnowledgeStatus("自动保存失败", "error");
      addChatMessage("assistant", `自动保存看板失败：${error.message}`);
    });
  }, 700);
}

async function saveKnowledgeBase(mode = "auto") {
  const payload = createKnowledgePayload();
  const snapshot = JSON.stringify(payload);
  if (mode === "auto" && snapshot === lastSavedSnapshot) {
    return;
  }

  setKnowledgeStatus("保存中", "pending");
  const endpoint = state.currentDashboardId
    ? `/api/dashboards/${encodeURIComponent(state.currentDashboardId)}/workspace`
    : "/api/knowledge-base";
  const saved = await requestJson(endpoint, {
    method: "POST",
    body: payload
  });
  if (saved.meta) {
    upsertDashboardMeta(saved.meta);
    renderDashboardSelect();
  }
  lastSavedSnapshot = JSON.stringify(createKnowledgePayload());
  setKnowledgeStatus(saved.updatedAt ? `已保存 ${formatTime(saved.updatedAt)}` : "已保存", "ready");
}

function createKnowledgePayload() {
  return {
    version: 1,
    notes: [],
    workspace: {
      tables: serializeTables(),
      primaryTableId: state.primaryTableId,
      joins: state.joins,
      blocks: state.blocks,
      shelves: normalizeClientShelves(state.shelves),
      metricConfigs: serializeMetricConfigs(),
      filterConfigs: serializeFilterConfigs(),
      parameterConfigs: serializeParameterConfigs(),
      havingConfigs: serializeHavingConfigs(),
      requirementText: dom.requirementInput?.value || "",
      requirementPlan: state.requirementPlan,
      previewMode: state.previewMode,
      sqlDialect: state.sqlDialect
    }
  };
}

function exportWorkspace() {
  const payload = {
    ...createKnowledgePayload(),
    exportedAt: new Date().toISOString(),
    generatedSql: generateSql(),
    aiGeneratedSql: state.aiSql || ""
  };
  const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `sql-bi-studio-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  flashButton(dom.exportBtn, "已导出");
}

function setKnowledgeStatus(text, status) {
  if (!dom.knowledgeStatus) return;
  dom.knowledgeStatus.textContent = text;
  dom.knowledgeStatus.dataset.status = status;
}

function formatTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
}

function formatDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value || "");
  return date.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function render() {
  pruneModel();
  renderPrimarySelect();
  renderTables();
  renderSampleProfiler();
  renderJoins();
  renderBlocks();
  renderShelves();
  renderSelectedBlock();
  renderSql();
}

function renderPrimarySelect() {
  dom.primaryTableSelect.innerHTML = "";

  if (!state.tables.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "先导入表结构";
    dom.primaryTableSelect.appendChild(option);
    dom.primaryTableSelect.disabled = true;
    return;
  }

  dom.primaryTableSelect.disabled = false;
  if (!state.primaryTableId || !state.tables.some((table) => table.id === state.primaryTableId)) {
    state.primaryTableId = state.tables[0].id;
  }

  state.tables.forEach((table) => {
    const option = document.createElement("option");
    option.value = table.id;
    option.textContent = `${table.name} ${table.alias ? `(${table.alias})` : ""}`;
    option.selected = table.id === state.primaryTableId;
    dom.primaryTableSelect.appendChild(option);
  });
}

function renderTables() {
  dom.tableList.innerHTML = "";

  if (!state.tables.length) {
    dom.tableList.appendChild(emptyState("还没有表结构，上传 DDL / CSV 或粘贴字段清单后开始。"));
    return;
  }

  state.tables.forEach((table) => {
    const card = document.createElement("article");
    card.className = "table-card";

    const header = document.createElement("div");
    header.className = "table-card-header";

    const nameInput = document.createElement("input");
    nameInput.value = table.name;
    nameInput.placeholder = "表名";
    nameInput.spellcheck = false;
    nameInput.addEventListener("input", () => {
      table.name = nameInput.value.trim();
      renderBlocksAndSql();
    });

    const aliasInput = document.createElement("input");
    aliasInput.value = table.alias;
    aliasInput.placeholder = "别名";
    aliasInput.spellcheck = false;
    aliasInput.addEventListener("input", () => {
      table.alias = normalizeAlias(aliasInput.value, table);
      aliasInput.value = table.alias;
      renderBlocksAndSql();
    });

    const remove = document.createElement("button");
    remove.className = "delete-button";
    remove.textContent = "×";
    remove.title = "删除表";
    remove.addEventListener("click", () => {
      state.tables = state.tables.filter((item) => item.id !== table.id);
      if (state.primaryTableId === table.id) {
        state.primaryTableId = state.tables[0]?.id || "";
      }
      render();
    });

    header.append(nameInput, aliasInput, remove);
    card.appendChild(header);

    const fields = document.createElement("div");
    fields.className = "table-fields";

    if (!table.fields.length) {
      fields.appendChild(emptyState("这张表还没有字段。"));
    }

    table.fields.forEach((field, index) => {
      const row = document.createElement("div");
      row.className = "table-field-row";

      const fieldInput = document.createElement("input");
      fieldInput.value = field.name;
      fieldInput.placeholder = "字段名";
      fieldInput.spellcheck = false;
      fieldInput.addEventListener("input", () => {
        field.name = fieldInput.value.trim();
        renderBlocksAndSql();
      });

      const typeSelect = document.createElement("select");
      schemaTypes.forEach((type) => {
        const option = document.createElement("option");
        option.value = type;
        option.textContent = type;
        option.selected = field.type === type;
        typeSelect.appendChild(option);
      });
      typeSelect.addEventListener("change", () => {
        field.type = typeSelect.value;
        renderBlocksAndSql();
      });

      const removeField = document.createElement("button");
      removeField.className = "delete-button";
      removeField.textContent = "×";
      removeField.title = "删除字段";
      removeField.addEventListener("click", () => {
        table.fields.splice(index, 1);
        render();
      });

      row.append(fieldInput, typeSelect, removeField);
      fields.appendChild(row);
    });

    const addField = document.createElement("button");
    addField.className = "secondary-button table-add-field";
    addField.textContent = "+ 字段";
    addField.addEventListener("click", () => {
      table.fields.push({ name: "", type: "string", note: "" });
      renderTables();
      renderBlocksAndSql();
    });

    card.append(fields, addField);
    dom.tableList.appendChild(card);
  });
}

function renderJoins() {
  dom.joinList.innerHTML = "";

  if (state.tables.length < 2) {
    dom.joinList.appendChild(emptyState("导入至少两张表后配置关联。"));
    return;
  }

  if (!state.joins.length) {
    dom.joinList.appendChild(emptyState("还没有关联关系。"));
    return;
  }

  state.joins.forEach((join, index) => {
    const row = document.createElement("div");
    row.className = "join-row";

    const typeSelect = document.createElement("select");
    joinTypes.forEach((type) => {
      const option = document.createElement("option");
      option.value = type;
      option.textContent = type.replace(" JOIN", "");
      option.selected = join.type === type;
      typeSelect.appendChild(option);
    });
    typeSelect.addEventListener("change", () => {
      join.type = typeSelect.value;
      renderSql();
    });

    const leftTable = tableSelect(join.leftTableId, (value) => {
      join.leftTableId = value;
      join.leftField = firstFieldName(value);
      render();
    });
    const leftField = fieldSelect(join.leftTableId, join.leftField, (value) => {
      join.leftField = value;
      renderSql();
    });
    const rightTable = tableSelect(join.rightTableId, (value) => {
      join.rightTableId = value;
      join.rightField = firstFieldName(value);
      render();
    });
    const rightField = fieldSelect(join.rightTableId, join.rightField, (value) => {
      join.rightField = value;
      renderSql();
    });

    const remove = document.createElement("button");
    remove.className = "delete-button";
    remove.textContent = "×";
    remove.title = "删除关联";
    remove.addEventListener("click", () => {
      state.joins.splice(index, 1);
      render();
    });

    row.append(typeSelect, leftTable, leftField, rightTable, rightField, remove);
    dom.joinList.appendChild(row);
  });
}

function renderBlocks() {
  if (!dom.blockList) return;
  dom.blockList.innerHTML = "";
  const allBlocks = getAvailableBlocks();
  renderBlockLibraryControls(allBlocks);
  const blocks = filterBlockLibrary(allBlocks);
  if (dom.blockCount) {
    dom.blockCount.textContent = allBlocks.length
      ? `${blocks.length} / ${allBlocks.length} 个字段`
      : "0 个字段";
  }

  if (!allBlocks.length) {
    dom.blockList.appendChild(emptyState("导入表结构后，真实字段会自动出现在这里。"));
    return;
  }

  if (!blocks.length) {
    dom.blockList.appendChild(emptyState("没有匹配的字段。可以换一个搜索词或切回全部表。"));
    return;
  }

  blocks.forEach((block) => {
    dom.blockList.appendChild(renderBlock(block, { placed: false }));
  });
}

function renderBlockLibraryControls(blocks) {
  if (dom.blockSearchInput && dom.blockSearchInput.value !== state.blockLibrary.search) {
    dom.blockSearchInput.value = state.blockLibrary.search;
  }
  if (!dom.blockTableFilter) return;

  const current = state.blockLibrary.tableId || "all";
  const tableOptions = state.tables
    .filter((table) => table.name)
    .map((table) => ({
      value: table.id,
      label: `${table.name}${table.alias ? ` (${table.alias})` : ""}`
    }));
  const hasCustomBlocks = blocks.some((block) => block.source !== "schema");
  const options = [
    { value: "all", label: "全部表和自定义字段" },
    ...tableOptions,
    ...(hasCustomBlocks ? [{ value: "custom", label: "自定义字段" }] : [])
  ];

  if (!options.some((option) => option.value === current)) {
    state.blockLibrary.tableId = "all";
  }

  dom.blockTableFilter.innerHTML = "";
  options.forEach((item) => {
    const option = document.createElement("option");
    option.value = item.value;
    option.textContent = item.label;
    option.selected = item.value === state.blockLibrary.tableId;
    dom.blockTableFilter.appendChild(option);
  });
}

function filterBlockLibrary(blocks) {
  const tableId = state.blockLibrary.tableId || "all";
  const query = normalizeBlockSearch(state.blockLibrary.search);
  return blocks.filter((block) => {
    const tableMatches = tableId === "all" ||
      (tableId === "custom" ? block.source !== "schema" : block.tableId === tableId);
    if (!tableMatches) return false;
    if (!query) return true;

    const haystack = normalizeBlockSearch([
      block.name,
      block.expression,
      block.description,
      block.fieldName,
      block.dataType,
      block.semanticType,
      block.storageFormat,
      block.profileNote,
      blockTypeLabels[block.type]
    ].join(" "));
    return haystack.includes(query);
  });
}

function normalizeBlockSearch(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/[.`"'\[\]\-\/\\:：·、,，;；()（）]/g, "");
}

function renderShelves() {
  Object.entries(zoneMap()).forEach(([zone, element]) => {
    element.innerHTML = "";
    state.shelves[zone].forEach((id) => {
      const block = findBlock(id);
      if (!block) return;
      if (zone === "metrics") {
        element.appendChild(renderMetricConfig(block));
      } else if (zone === "filters") {
        element.appendChild(renderFilterConfig(block));
      } else if (zone === "parameters") {
        element.appendChild(renderParameterConfig(block));
      } else if (zone === "postFilters") {
        element.appendChild(renderHavingConfig(block));
      } else {
        element.appendChild(renderBlock(block, { placed: true, zone }));
      }
    });
  });
}

function renderMetricConfig(block) {
  const config = ensureMetricConfig(block);
  const card = document.createElement("article");
  card.className = "metric-card";
  card.dataset.blockId = block.id;

  const head = document.createElement("div");
  head.className = "filter-card-head";

  const title = document.createElement("div");
  title.className = "filter-card-title";

  const name = document.createElement("strong");
  name.textContent = metricDisplayName(block);
  const expression = document.createElement("span");
  expression.textContent = block.expression || "";
  title.append(name, expression);

  const remove = document.createElement("button");
  remove.className = "delete-button";
  remove.textContent = "×";
  remove.title = "移除指标";
  remove.addEventListener("click", () => {
    state.shelves.metrics = state.shelves.metrics.filter((id) => id !== block.id);
    delete state.metricConfigs[block.id];
    renderShelves();
    renderSql();
  });

  head.append(title, remove);

  const controls = document.createElement("div");
  controls.className = "metric-controls";

  const aggregation = document.createElement("select");
  aggregation.className = "filter-operator";
  aggregationOptions().forEach((item) => {
    const option = document.createElement("option");
    option.value = item.value;
    option.textContent = item.label;
    option.selected = item.value === config.aggregation;
    aggregation.appendChild(option);
  });
  aggregation.addEventListener("change", () => {
    ensureMetricConfig(block).aggregation = normalizeAggregation(aggregation.value);
    renderShelves();
    renderSql();
  });

  const alias = document.createElement("input");
  alias.className = "filter-value";
  alias.value = config.alias;
  alias.placeholder = "显示名，可留空";
  alias.addEventListener("input", () => {
    ensureMetricConfig(block).alias = alias.value.trim();
    name.textContent = metricDisplayName(block);
    preview.textContent = metricPreviewText(block);
    renderSql();
  });

  controls.append(aggregation, alias);

  const preview = document.createElement("div");
  preview.className = "filter-preview metric-preview";
  preview.textContent = metricPreviewText(block);

  card.append(head, controls, preview);
  return card;
}

function renderFilterConfig(block) {
  const config = ensureFilterConfig(block);
  const card = document.createElement("article");
  card.className = "filter-card";
  card.dataset.blockId = block.id;

  const head = document.createElement("div");
  head.className = "filter-card-head";

  const title = document.createElement("div");
  title.className = "filter-card-title";

  const name = document.createElement("strong");
  name.textContent = block.name;
  const expression = document.createElement("span");
  expression.textContent = block.expression || "";
  title.append(name, expression);

  const remove = document.createElement("button");
  remove.className = "delete-button";
  remove.textContent = "×";
  remove.title = "移除条件";
  remove.addEventListener("click", () => {
    state.shelves.filters = state.shelves.filters.filter((id) => id !== block.id);
    delete state.filterConfigs[block.id];
    renderShelves();
    renderSql();
  });

  head.append(title, remove);

  const controls = document.createElement("div");
  controls.className = "filter-controls";

  const operator = document.createElement("select");
  operator.className = "filter-operator";
  filterOperatorOptions().forEach((item) => {
    const option = document.createElement("option");
    option.value = item.value;
    option.textContent = item.label;
    option.selected = item.value === config.operator;
    operator.appendChild(option);
  });
  operator.addEventListener("change", () => {
    state.filterConfigs[block.id] = {
      ...ensureFilterConfig(block),
      operator: operator.value
    };
    renderShelves();
    renderSql();
  });

  controls.appendChild(operator);

  if (!["is_null", "is_not_null"].includes(config.operator)) {
    const value = document.createElement("input");
    value.className = "filter-value";
    value.value = config.value;
    value.placeholder = filterValuePlaceholder(config.operator);
    value.addEventListener("input", () => {
      ensureFilterConfig(block).value = value.value;
      renderSql();
    });
    controls.appendChild(value);
  }

  if (config.operator === "between") {
    const value2 = document.createElement("input");
    value2.className = "filter-value";
    value2.value = config.value2;
    value2.placeholder = "结束值";
    value2.addEventListener("input", () => {
      ensureFilterConfig(block).value2 = value2.value;
      renderSql();
    });
    controls.appendChild(value2);
  }

  const preview = document.createElement("div");
  preview.className = "filter-preview";
  preview.textContent = filterExpression(block) || "条件未完整设置";

  card.append(head, controls, preview);
  return card;
}

function renderParameterConfig(block) {
  const config = ensureParameterConfig(block);
  const card = document.createElement("article");
  card.className = "parameter-card";
  card.dataset.blockId = block.id;

  const head = document.createElement("div");
  head.className = "filter-card-head";

  const title = document.createElement("div");
  title.className = "filter-card-title";

  const name = document.createElement("strong");
  name.textContent = block.name;
  const expression = document.createElement("span");
  expression.textContent = block.expression || "";
  title.append(name, expression);

  const remove = document.createElement("button");
  remove.className = "delete-button";
  remove.textContent = "×";
  remove.title = "移除筛选器";
  remove.addEventListener("click", () => {
    state.shelves.parameters = state.shelves.parameters.filter((id) => id !== block.id);
    delete state.parameterConfigs[block.id];
    renderShelves();
    renderSql();
  });

  head.append(title, remove);

  const controls = document.createElement("div");
  controls.className = "parameter-controls";

  const mode = document.createElement("select");
  mode.className = "filter-operator";
  parameterModeOptions().forEach((item) => {
    const option = document.createElement("option");
    option.value = item.value;
    option.textContent = item.label;
    option.selected = item.value === config.mode;
    mode.appendChild(option);
  });
  mode.addEventListener("change", () => {
    ensureParameterConfig(block).mode = normalizeParameterMode(mode.value);
    renderShelves();
    renderSql();
  });

  const nameInput = document.createElement("input");
  nameInput.className = "filter-value";
  nameInput.value = config.name;
  nameInput.placeholder = "占位符名，如 analysis_date";
  nameInput.addEventListener("input", () => {
    ensureParameterConfig(block).name = sanitizeParameterName(nameInput.value);
    preview.textContent = parameterExpression(block) || "筛选器占位符未完整设置";
    renderSql();
  });

  controls.append(mode, nameInput);

  const preview = document.createElement("div");
  preview.className = "filter-preview parameter-preview";
  preview.textContent = parameterExpression(block) || "筛选器占位符未完整设置";

  card.append(head, controls, preview);
  return card;
}

function renderHavingConfig(block) {
  const config = ensureHavingConfig(block);
  const card = document.createElement("article");
  card.className = "having-card";
  card.dataset.blockId = block.id;

  const head = document.createElement("div");
  head.className = "filter-card-head";

  const title = document.createElement("div");
  title.className = "filter-card-title";

  const name = document.createElement("strong");
  name.textContent = block.name;
  const expression = document.createElement("span");
  expression.textContent = block.expression || "";
  title.append(name, expression);

  const remove = document.createElement("button");
  remove.className = "delete-button";
  remove.textContent = "×";
  remove.title = "移除聚合条件";
  remove.addEventListener("click", () => {
    state.shelves.postFilters = state.shelves.postFilters.filter((id) => id !== block.id);
    delete state.havingConfigs[block.id];
    renderShelves();
    renderSql();
  });

  head.append(title, remove);

  const controls = document.createElement("div");
  controls.className = "having-controls";

  const aggregation = document.createElement("select");
  aggregation.className = "filter-operator";
  aggregationOptions().forEach((item) => {
    const option = document.createElement("option");
    option.value = item.value;
    option.textContent = item.label;
    option.selected = item.value === config.aggregation;
    aggregation.appendChild(option);
  });
  aggregation.addEventListener("change", () => {
    ensureHavingConfig(block).aggregation = normalizeAggregation(aggregation.value);
    renderShelves();
    renderSql();
  });

  const operator = document.createElement("select");
  operator.className = "filter-operator";
  havingOperatorOptions().forEach((item) => {
    const option = document.createElement("option");
    option.value = item.value;
    option.textContent = item.label;
    option.selected = item.value === config.operator;
    operator.appendChild(option);
  });
  operator.addEventListener("change", () => {
    state.havingConfigs[block.id] = {
      ...ensureHavingConfig(block),
      operator: normalizeHavingOperator(operator.value)
    };
    renderShelves();
    renderSql();
  });

  controls.append(aggregation, operator);

  if (!["is_null", "is_not_null"].includes(config.operator)) {
    const value = document.createElement("input");
    value.className = "filter-value";
    value.value = config.value;
    value.placeholder = havingValuePlaceholder(config.operator);
    value.addEventListener("input", () => {
      ensureHavingConfig(block).value = value.value;
      preview.textContent = havingExpression(block) || "聚合条件未完整设置";
      renderSql();
    });
    controls.appendChild(value);
  }

  if (config.operator === "between") {
    const value2 = document.createElement("input");
    value2.className = "filter-value";
    value2.value = config.value2;
    value2.placeholder = "结束值";
    value2.addEventListener("input", () => {
      ensureHavingConfig(block).value2 = value2.value;
      preview.textContent = havingExpression(block) || "聚合条件未完整设置";
      renderSql();
    });
    controls.appendChild(value2);
  }

  const preview = document.createElement("div");
  preview.className = "filter-preview having-preview";
  preview.textContent = havingExpression(block) || "聚合条件未完整设置";

  card.append(head, controls, preview);
  return card;
}

function renderBlock(block, options = {}) {
  const node = dom.blockTemplate.content.firstElementChild.cloneNode(true);
  node.classList.add(block.type);
  if (block.source === "schema") node.classList.add("schema-field");
  if (options.placed) node.classList.add("placed");
  if (state.selectedBlockId === block.id) node.classList.add("selected");
  node.dataset.blockId = block.id;
  node.querySelector(".block-name").textContent = block.name;
  node.querySelector(".block-type").textContent = blockTypeLabels[block.type] || block.type;
  node.querySelector(".block-expression").textContent = describeBlockExpression(block);

  node.addEventListener("dragstart", (event) => {
    event.dataTransfer.setData("text/plain", block.id);
    event.dataTransfer.effectAllowed = "copyMove";
  });

  node.addEventListener("click", () => {
    state.selectedBlockId = block.id;
    renderSelectedBlock();
    renderBlocks();
    renderShelves();
  });

  if (options.placed) {
    node.addEventListener("dblclick", () => {
      state.shelves[options.zone] = state.shelves[options.zone].filter((id) => id !== block.id);
      renderShelves();
      renderSql();
    });
    node.title = "双击从该区域移除";
  }

  return node;
}

function renderSelectedBlock() {
  const block = findBlock(state.selectedBlockId);
  if (!block) {
    dom.selectedBlockPanel.innerHTML = '<span class="muted">选中一个字段块后，可以围绕它提问。</span>';
    return;
  }

  dom.selectedBlockPanel.innerHTML = `
    <strong>${escapeHtml(block.name)}</strong>
    <div class="muted">${escapeHtml(blockTypeLabels[block.type] || block.type)} · ${escapeHtml(describeBlockExpression(block))}</div>
    <div class="muted">${escapeHtml(block.description || "暂无说明")}</div>
  `;
}

function renderSql() {
  const ruleSql = generateSql();
  const sqlPayloadSnapshot = JSON.stringify(createSqlGenerationPayload(ruleSql));
  if (sqlPayloadSnapshot !== lastSqlPayloadSnapshot) {
    state.aiSql = "";
    state.sqlView = "rule";
    state.sqlReview = null;
    lastSqlPayloadSnapshot = sqlPayloadSnapshot;
  }

  const currentSql = currentSqlText(ruleSql);
  dom.sqlOutput.textContent = currentSql;
  dom.sqlDialectSelect.value = state.sqlDialect;
  const count = Object.values(state.shelves).reduce((sum, ids) => sum + ids.length, 0);
  const sourceLabel = state.sqlView === "ai" && state.aiSql ? "AI 协同" : "规则引擎";
  dom.sqlMeta.textContent = `${sqlDialects[state.sqlDialect].label} · ${sourceLabel} · ${count} 个字段 · ${state.tables.length} 张表 · ${state.joins.length} 条关联`;
  if (dom.aiSqlBtn) {
    dom.aiSqlBtn.textContent = state.sqlView === "ai" && state.aiSql
      ? "显示规则 SQL"
      : state.aiSql ? "显示 AI SQL" : "AI 协同 SQL";
  }
  renderSqlReviewResult(currentSql);
  renderDashboardPreview();
  scheduleKnowledgeSave();
}

function renderDashboardPreview() {
  const shelf = normalizeClientShelves(state.shelves);
  const dimensionBlocks = shelf.dimensions.map(findBlock).filter(Boolean);
  const metrics = shelf.metrics
    .map((id) => {
      const block = findBlock(id);
      return block ? metricDisplayBlock(block) : null;
    })
    .filter(Boolean);
  const filters = shelf.filters.map(findBlock).filter(Boolean);
  const parameters = shelf.parameters.map(findBlock).filter(Boolean);
  const postFilters = shelf.postFilters.map(findBlock).filter(Boolean);
  const dimensions = [...dimensionBlocks];

  if (!dom.dashboardPreview) return;

  dom.previewTitle.textContent = buildPreviewTitle(dimensions, metrics);
  dom.dashboardPreview.className = "preview-canvas mode-crosstab";

  if (!metrics.length && !dimensions.length) {
    dom.dashboardPreview.innerHTML = `
      <div class="preview-empty">
        <div class="preview-empty-title">拖入维度和指标后，这里会生成交叉表</div>
        <div class="preview-empty-grid">
          <span></span><span></span><span></span>
          <strong></strong>
          <em></em><em></em><em></em><em></em>
        </div>
      </div>
    `;
    return;
  }

  dom.dashboardPreview.innerHTML = `
    <section class="cross-table-card">
      <div class="preview-card-head">
        <div>
          <span class="eyebrow">交叉表</span>
          <strong>${escapeHtml(buildCrossTableName(dimensions, metrics))}</strong>
        </div>
        <span>${dimensions.length} 维度 / ${metrics.length} 指标</span>
      </div>
      ${renderCrossTable(dimensions, metrics)}
    </section>
    <aside class="preview-insights cross-table-summary">
      <div class="preview-card-head compact">
        <strong>字段配置</strong>
      </div>
      ${renderPreviewSummary(dimensions, metrics, filters, parameters, postFilters)}
    </aside>
  `;
}

function buildPreviewTitle(dimensions, metrics) {
  if (metrics.length && dimensions.length) {
    return `${dimensions.map((block) => block.name).join(" / ")} 交叉表`;
  }
  if (metrics.length) {
    return "整体指标交叉表";
  }
  if (dimensions.length) {
    return `${dimensions.map((block) => block.name).join(" / ")} 维度表`;
  }
  return "未命名分析看板";
}

function buildCrossTableName(dimensions, metrics) {
  if (dimensions.length && metrics.length) {
    return `${dimensions[0].name} × ${metrics.map((block) => block.name).join("、")}`;
  }
  if (metrics.length) {
    return metrics.map((block) => block.name).join("、");
  }
  return dimensions.map((block) => block.name).join("、") || "交叉表";
}

function renderCrossTable(dimensions, metrics) {
  const rowDimensions = dimensions.length ? dimensions : [{ name: "汇总", type: "dimension", expression: "total" }];
  const valueMetrics = metrics.length ? metrics : [];
  const rows = buildCrossTableRows(rowDimensions, valueMetrics);

  return `
    <div class="cross-table-wrap">
      <table class="cross-table">
        <thead>
          <tr>
            ${rowDimensions.map((dimension) => `<th class="dimension-head">${escapeHtml(dimension.name)}</th>`).join("")}
            ${valueMetrics.map((metric) => `<th class="metric-head">${escapeHtml(metric.name)}</th>`).join("")}
          </tr>
        </thead>
        <tbody>
          ${rows.map((row) => `
            <tr class="${row.isTotal ? "total-row" : ""}">
              ${row.dimensions.map((cell) => `<th scope="row">${escapeHtml(cell)}</th>`).join("")}
              ${row.metrics.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function buildCrossTableRows(dimensions, metrics) {
  const rowCount = dimensions[0]?.expression === "total" ? 1 : 6;
  const rows = Array.from({ length: rowCount }, (_, rowIndex) => {
    const dimensionCells = dimensions.map((dimension, dimIndex) => {
      if (dimension.expression === "total") return "整体";
      const labels = sampleLabels(dimension);
      return labels[(rowIndex + dimIndex) % labels.length];
    });
    const metricCells = metrics.map((metric, metricIndex) => formatSampleNumber(sampleNumber(metric, rowIndex + metricIndex)));
    return { dimensions: dimensionCells, metrics: metricCells, isTotal: false };
  });

  if (metrics.length && dimensions[0]?.expression !== "total") {
    rows.push({
      dimensions: dimensions.map((_, index) => (index === 0 ? "总计" : "")),
      metrics: metrics.map((metric, index) => formatSampleNumber(sampleNumber(metric, index + 20) * 3)),
      isTotal: true
    });
  }

  return rows;
}

function renderPreviewKpi(block, index) {
  const value = block.type === "metric" ? formatSampleNumber(sampleNumber(block, index)) : `${sampleNumber(block, index) % 8 + 3} 类`;
  const delta = ((sampleNumber(block, index + 3) % 19) - 6) / 10;
  const direction = delta >= 0 ? "up" : "down";
  return `
    <article class="preview-kpi ${direction}">
      <span>${escapeHtml(blockTypeLabels[block.type] || "字段")}</span>
      <strong>${escapeHtml(value)}</strong>
      <div>
        <em>${escapeHtml(block.name)}</em>
        <small>${delta >= 0 ? "+" : ""}${delta.toFixed(1)}%</small>
      </div>
    </article>
  `;
}

function renderBarChart(dimension, metric) {
  const labels = sampleLabels(dimension);
  const values = labels.map((label, index) => sampleNumber({ name: `${dimension.name}${metric?.name || ""}${label}` }, index) % 78 + 18);
  const max = Math.max(...values);

  return `
    <div class="bar-chart" role="img" aria-label="模拟柱状图">
      ${labels.map((label, index) => `
        <div class="bar-item">
          <div class="bar-track">
            <span style="height:${Math.round(values[index] / max * 100)}%"></span>
          </div>
          <small>${escapeHtml(label)}</small>
        </div>
      `).join("")}
    </div>
  `;
}

function renderTrendChart(metric) {
  const values = Array.from({ length: 8 }, (_, index) => sampleNumber(metric || { name: "trend" }, index) % 70 + 20);
  const max = Math.max(...values);
  const points = values.map((value, index) => {
    const x = index * (280 / (values.length - 1));
    const y = 90 - (value / max) * 72;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");

  return `
    <div class="trend-chart" role="img" aria-label="模拟趋势图">
      <svg viewBox="0 0 280 100" preserveAspectRatio="none">
        <polyline points="${points}" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"></polyline>
      </svg>
      <div class="trend-axis"><span>周一</span><span>周三</span><span>周五</span><span>周日</span></div>
    </div>
  `;
}

function renderPreviewTable(columns) {
  const activeColumns = columns.length ? columns : [{ name: "字段", expression: "-" }];
  const rows = Array.from({ length: 5 }, (_, rowIndex) => activeColumns.map((column, colIndex) => {
    if (column.type === "metric") return formatSampleNumber(sampleNumber(column, rowIndex + colIndex));
    return sampleLabels(column)[rowIndex % sampleLabels(column).length];
  }));

  return `
    <div class="preview-table-wrap">
      <table class="preview-table">
        <thead>
          <tr>${activeColumns.map((column) => `<th>${escapeHtml(column.name)}</th>`).join("")}</tr>
        </thead>
        <tbody>
          ${rows.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderPreviewSummary(dimensions, metrics, filters, parameters, postFilters) {
  const items = [
    ["维度", dimensions.map((block) => block.name).join("、") || "未配置"],
    ["指标", metrics.map((block) => block.name).join("、") || "未配置"],
    ["条件", filters.map(filterDisplayText).join("、") || "无"],
    ["筛选器", parameters.map(parameterDisplayText).join("、") || "无"],
    ["聚合条件", postFilters.map(havingDisplayText).join("、") || "无"],
    ["数据模型", `${state.tables.length} 张表 / ${state.joins.length} 条关联`]
  ];

  return `
    <dl class="preview-summary">
      ${items.map(([label, value]) => `
        <div>
          <dt>${label}</dt>
          <dd>${escapeHtml(value)}</dd>
        </div>
      `).join("")}
    </dl>
  `;
}

function sampleLabels(block) {
  const name = String(block?.name || "").toLowerCase();
  if (/date|time|日期|时间|天|月/.test(name)) return ["周一", "周二", "周三", "周四", "周五", "周六"];
  if (/city|城市|地区|region/.test(name)) return ["上海", "杭州", "北京", "深圳", "成都", "武汉"];
  if (/channel|渠道|source/.test(name)) return ["自然", "投放", "直播", "搜索", "私域", "联盟"];
  if (/user|用户|member/.test(name)) return ["新客", "老客", "高频", "沉睡", "会员", "游客"];
  return ["A", "B", "C", "D", "E", "F"];
}

function sampleNumber(block, offset = 0) {
  const text = `${block?.name || ""}${block?.expression || ""}${offset}`;
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) {
    hash = (hash * 31 + text.charCodeAt(index)) >>> 0;
  }
  return 1200 + (hash % 98000);
}

function formatSampleNumber(value) {
  if (value >= 10000) {
    return `${(value / 10000).toFixed(1)}万`;
  }
  return String(value);
}

function renderBlocksAndSql() {
  pruneModel();
  renderPrimarySelect();
  renderBlocks();
  renderSampleProfiler();
  renderShelves();
  renderSelectedBlock();
  renderJoins();
  renderSql();
}

async function handleSchemaFile() {
  const file = dom.schemaFile.files?.[0];
  if (!file) return;

  try {
    const text = await file.text();
    const fallbackName = file.name.replace(/\.[^.]+$/, "");
    const result = await parseSchemaInput(text, fallbackName);
    upsertTables(result.tables);
    focusSampleProfiler(result.tables?.[0]?.name);
    await maybeRecordTableKnowledge(result.tables, {
      sourceText: text,
      source: `file:${file.name}`
    });
    addChatMessage("assistant", result.note || `已解析 ${result.tables.length} 张表。`);
  } catch (error) {
    addChatMessage("assistant", `解析失败：${error.message}`);
  } finally {
    dom.schemaFile.value = "";
  }
}

async function parseSchemaText() {
  const text = dom.schemaText.value.trim();
  if (!text) {
    flashButton(dom.parseSchemaTextBtn, "先粘贴内容");
    return;
  }

  setButtonLoading(dom.parseSchemaTextBtn, true, "解析中...");
  try {
    const result = await parseSchemaInput(text, dom.importTableName.value.trim());
    upsertTables(result.tables);
    focusSampleProfiler(result.tables?.[0]?.name);
    await maybeRecordTableKnowledge(result.tables, {
      sourceText: text,
      source: result.source || "schema-text"
    });
    dom.schemaText.value = "";
    addChatMessage("assistant", result.note || `已解析 ${result.tables.length} 张表。`);
  } catch (error) {
    addChatMessage("assistant", `解析失败：${error.message}`);
  } finally {
    setButtonLoading(dom.parseSchemaTextBtn, false, "AI 解析");
  }
}

async function parseSchemaInput(text, fallbackName) {
  const result = await requestJson("/api/ai/parse-schema", {
    method: "POST",
    body: {
      text,
      tableName: fallbackName
    }
  });

  if (Array.isArray(result.tables) && result.tables.length) {
    return result;
  }

  const tables = parseTablesFromText(text, fallbackName);
  return {
    source: "local",
    tables,
    note: `本地兜底解析 ${tables.length} 张表。`
  };
}

async function maybeRecordTableKnowledge(tables, options = {}) {
  const sourceText = String(options.sourceText || "");
  if (!Array.isArray(tables) || !tables.length || !looksLikeCreateTable(sourceText)) {
    return;
  }

  try {
    const checked = await requestJson("/api/table-knowledge-base/check", {
      method: "POST",
      body: { tables }
    });
    const newTables = Array.isArray(checked.newTables) ? checked.newTables : [];
    if (!newTables.length) {
      const existingNames = (checked.existingTables || []).map((table) => table.name).join("、");
      if (existingNames) {
        addChatMessage("assistant", `底表知识库已存在「${existingNames}」，本次不重复询问录入。`);
      }
      return;
    }

    const names = newTables.map((table) => table.name).join("、");
    const shouldRecord = confirm([
      `发现 ${newTables.length} 张新的底表：${names}`,
      "是否录入底表知识库？",
      "录入后会保存到 data/table-knowledge-base.json，以后相同表名不会重复询问。"
    ].join("\n"));
    if (!shouldRecord) {
      addChatMessage("assistant", `已跳过录入底表知识库：${names}`);
      return;
    }

    const saved = await requestJson("/api/table-knowledge-base/upsert", {
      method: "POST",
      body: {
        tables: newTables,
        sourceText,
        source: options.source || "schema-text"
      }
    });
    const insertedNames = (saved.inserted || []).map((table) => table.name).join("、");
    addChatMessage("assistant", `已录入底表知识库：${insertedNames || names}。文件：data/table-knowledge-base.json`);
    await loadSavedLogicLibrary({ preserveSelection: true });
  } catch (error) {
    addChatMessage("assistant", `底表知识库检查失败：${error.message}`);
  }
}

function renderSavedLogicLibrary() {
  if (!dom.savedLogicSelect) return;
  const query = state.tableKnowledge.search;
  const tables = filteredSavedLogicTables();
  dom.savedLogicSelect.innerHTML = "";

  if (!state.tableKnowledge.tables.length) {
    dom.savedLogicSelect.disabled = true;
    dom.fillSavedLogicBtn.disabled = true;
    dom.applySavedLogicBtn.disabled = true;
    dom.savedLogicPreview.textContent = "还没有保存过字段逻辑。导入 CREATE TABLE 或字段清单后，可以录入公共知识库。";
    return;
  }

  if (!tables.length) {
    dom.savedLogicSelect.disabled = true;
    dom.fillSavedLogicBtn.disabled = true;
    dom.applySavedLogicBtn.disabled = true;
    dom.savedLogicPreview.textContent = `没有匹配“${query}”的历史字段逻辑。`;
    return;
  }

  if (!tables.some((table) => table.id === state.tableKnowledge.selectedId)) {
    state.tableKnowledge.selectedId = tables[0].id;
  }

  dom.savedLogicSelect.disabled = false;
  dom.fillSavedLogicBtn.disabled = false;
  dom.applySavedLogicBtn.disabled = false;

  tables.forEach((table) => {
    const option = document.createElement("option");
    option.value = table.id;
    option.textContent = `${table.name} · ${table.fields?.length || 0} 字段`;
    option.selected = table.id === state.tableKnowledge.selectedId;
    dom.savedLogicSelect.appendChild(option);
  });

  const selected = selectedSavedLogicRecord();
  renderSavedLogicPreview(selected, tables.length);
}

function filteredSavedLogicTables() {
  const query = normalizeSavedLogicSearch(state.tableKnowledge.search);
  const tables = state.tableKnowledge.tables || [];
  if (!query) return tables;
  return tables.filter((table) => normalizeSavedLogicSearch([
    table.name,
    table.source,
    table.createSql,
    ...(Array.isArray(table.fields) ? table.fields.flatMap((field) => [
      field.name,
      field.note,
      field.semanticType,
      field.storageFormat,
      field.profileNote
    ]) : [])
  ].join(" ")).includes(query));
}

function normalizeSavedLogicSearch(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/[.`"'\[\]-]/g, "");
}

function selectedSavedLogicRecord() {
  return state.tableKnowledge.tables.find((table) => table.id === state.tableKnowledge.selectedId) ||
    filteredSavedLogicTables()[0] ||
    null;
}

function renderSavedLogicPreview(record, visibleCount) {
  if (!record) {
    dom.savedLogicPreview.textContent = "选择一个已保存字段逻辑后，可以载入当前看板或填回导入框。";
    return;
  }

  const fields = Array.isArray(record.fields) ? record.fields : [];
  const profileCount = fields.filter((field) => field.storageFormat || field.semanticType || field.profileNote).length;
  const fieldNames = fields.slice(0, 8).map((field) => field.name).join("、");
  const updated = record.updatedAt ? formatDateTime(record.updatedAt) : "未知时间";
  dom.savedLogicPreview.innerHTML = `
    <div class="saved-logic-meta">
      <strong>${escapeHtml(record.name)}</strong>
      <span>${visibleCount} 个匹配结果 · ${fields.length} 字段 · ${profileCount} 个画像</span>
    </div>
    <code>${escapeHtml(fieldNames || "暂无字段")}${fields.length > 8 ? " ..." : ""}</code>
    <small>更新时间：${escapeHtml(updated)}</small>
  `;
}

function fillSavedLogicIntoImportBox() {
  const record = selectedSavedLogicRecord();
  if (!record) {
    flashButton(dom.fillSavedLogicBtn, "先选择");
    return;
  }
  dom.importTableName.value = record.name || "";
  dom.schemaText.value = savedLogicToText(record);
  flashButton(dom.fillSavedLogicBtn, "已填入");
}

function applySavedLogicToWorkspace() {
  const record = selectedSavedLogicRecord();
  if (!record) {
    flashButton(dom.applySavedLogicBtn, "先选择");
    return;
  }
  const table = savedLogicToTable(record);
  upsertTables([table]);
  focusSampleProfiler(record.name);
  addChatMessage("assistant", `已从字段逻辑库载入「${record.name}」，可直接用于需求拆解和 SQL 生成。`);
  flashButton(dom.applySavedLogicBtn, "已载入");
}

function savedLogicToTable(record) {
  return {
    name: String(record.name || "").trim(),
    fields: Array.isArray(record.fields) ? clone(record.fields) : []
  };
}

function savedLogicToText(record) {
  if (record.createSql?.trim()) {
    return record.createSql.trim();
  }

  const lines = [
    `表名：${record.name}`,
    "字段名称\t类型\t描述"
  ];
  (record.fields || []).forEach((field) => {
    const profile = field.storageFormat ? `；格式：${field.storageFormat}` : "";
    lines.push(`${field.name}\t${field.type || "string"}\t${field.note || ""}${profile}`);
  });
  return lines.join("\n");
}

function focusSampleProfiler(tableName) {
  const table = state.tables.find((item) => item.name === tableName) ||
    state.tables.find((item) => item.id === state.primaryTableId) ||
    state.tables[0];
  if (!table) return;
  state.sampleProfiler.tableId = table.id;
  state.sampleProfiler.profiles = [];
  if (dom.sampleDataInput) dom.sampleDataInput.value = "";
  renderSampleProfiler();
}

function renderSampleProfiler() {
  if (!dom.sampleProfileTableSelect) return;
  dom.sampleProfileTableSelect.innerHTML = "";

  if (!state.tables.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "先导入表结构";
    dom.sampleProfileTableSelect.appendChild(option);
    dom.sampleProfileTableSelect.disabled = true;
    dom.sampleSqlOutput.value = "";
    dom.copySampleSqlBtn.disabled = true;
    dom.refreshSampleSqlBtn.disabled = true;
    dom.analyzeSampleBtn.disabled = true;
    dom.skipSampleProfileBtn.disabled = true;
    dom.sampleProfileResult.textContent = "导入表结构后，我会先生成一段少量取数 SQL。";
    return;
  }

  dom.sampleProfileTableSelect.disabled = false;
  state.tables.forEach((table) => {
    const option = document.createElement("option");
    option.value = table.id;
    option.textContent = table.name;
    dom.sampleProfileTableSelect.appendChild(option);
  });

  const table = getSampleProfileTable();
  state.sampleProfiler.tableId = table.id;
  dom.sampleProfileTableSelect.value = table.id;
  dom.sampleSqlOutput.value = generateSampleSql(table);
  dom.copySampleSqlBtn.disabled = false;
  dom.refreshSampleSqlBtn.disabled = false;
  dom.analyzeSampleBtn.disabled = false;
  dom.skipSampleProfileBtn.disabled = false;
  renderSampleProfileSummary(table);
}

function getSampleProfileTable() {
  return state.tables.find((table) => table.id === state.sampleProfiler.tableId) ||
    state.tables.find((table) => table.id === state.primaryTableId) ||
    state.tables[0];
}

function generateSampleSql(table) {
  const alias = normalizeAlias(table.alias || "a", table);
  const fields = table.fields.filter((field) => field.name).slice(0, 60);
  if (!table.name || !fields.length) return "-- 先补全表名和字段";

  const selectLines = fields.map((field) => `  ${alias}.${quoteIdentifier(field.name)}`);
  return [
    "SELECT",
    selectLines.join(",\n"),
    `FROM ${quoteTableName(table.name)} ${alias}`,
    "WHERE 1 = 1",
    "LIMIT 50;"
  ].join("\n");
}

async function copySampleSql() {
  try {
    await navigator.clipboard.writeText(dom.sampleSqlOutput.value || "");
    flashButton(dom.copySampleSqlBtn, "已复制");
  } catch {
    flashButton(dom.copySampleSqlBtn, "复制失败");
  }
}

async function skipSampleProfileAndSave() {
  const table = getSampleProfileTable();
  if (!table) {
    flashButton(dom.skipSampleProfileBtn, "先导入表");
    return;
  }
  try {
    setButtonLoading(dom.skipSampleProfileBtn, true, "保存中...");
    await saveTableProfile(table, [], "已跳过体检，仅保存字段逻辑。");
  } catch (error) {
    addChatMessage("assistant", `保存失败：${error.message}`);
  } finally {
    setButtonLoading(dom.skipSampleProfileBtn, false, "跳过并保存");
  }
}

async function analyzeSampleAndSaveProfile() {
  const table = getSampleProfileTable();
  const sampleText = dom.sampleDataInput.value.trim();
  if (!table) {
    flashButton(dom.analyzeSampleBtn, "先导入表");
    return;
  }
  if (!sampleText) {
    flashButton(dom.analyzeSampleBtn, "先粘贴样例");
    return;
  }

  try {
    setButtonLoading(dom.analyzeSampleBtn, true, "识别中...");
    const parsed = parseSampleData(sampleText, table.fields);
    const profiles = inferProfilesFromSamples(table.fields, parsed);
    if (!profiles.length) {
      flashButton(dom.analyzeSampleBtn, "未识别字段");
      dom.sampleProfileResult.textContent = "没有从样例里匹配到当前表字段。建议粘贴带表头的查询结果。";
      return;
    }

    applyProfilesToTable(table, profiles);
    state.sampleProfiler.profiles = profiles;
    await saveTableProfile(table, profiles, `已识别 ${profiles.length} 个字段格式，并保存到公共知识库。`);
    renderSampleProfileSummary(table, profiles);
    renderBlocksAndSql();
  } catch (error) {
    dom.sampleProfileResult.textContent = `识别失败：${error.message}`;
    addChatMessage("assistant", `字段体检失败：${error.message}`);
  } finally {
    setButtonLoading(dom.analyzeSampleBtn, false, "识别格式并保存知识库");
  }
}

async function saveTableProfile(table, profiles, successMessage) {
  const saved = await requestJson("/api/table-knowledge-base/profile", {
    method: "POST",
    body: {
      table: serializeKnowledgeTable(table),
      profiles,
      sampleSql: generateSampleSql(table),
      source: profiles.length ? "manual_sample" : "skip_sample_profile"
    }
  });
  if (!saved.ok) {
    throw new Error(saved.error || "知识库保存失败");
  }
  addChatMessage("assistant", `${successMessage} 文件：data/table-knowledge-base.json`);
  setKnowledgeStatus(saved.updatedAt ? `已保存 ${formatTime(saved.updatedAt)}` : "已保存", "ready");
  await loadSavedLogicLibrary({ preserveSelection: true });
}

function serializeKnowledgeTable(table) {
  return {
    name: table.name,
    fields: table.fields.filter((field) => field.name).map((field) => ({
      name: field.name,
      type: field.type || "string",
      note: field.note || "",
      semanticType: field.semanticType || "",
      storageFormat: field.storageFormat || "",
      profileConfidence: field.profileConfidence,
      sampleValues: field.sampleValues || [],
      profileNote: field.profileNote || "",
      profileSource: field.profileSource || "",
      profiledAt: field.profiledAt || ""
    }))
  };
}

function parseSampleData(text, fields) {
  const jsonRows = parseJsonSample(text);
  if (jsonRows) return jsonRows;

  const lines = String(text || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => !/^\|?\s*-{2,}/.test(line));
  if (!lines.length) return { headers: [], rows: [] };

  const delimiter = chooseSampleDelimiter(lines[0]);
  const rawRows = lines.map((line) => splitSampleLine(line, delimiter).map((cell) => cell.trim()));
  const fieldNames = new Set(fields.map((field) => normalizeFieldKey(field.name)));
  const firstRow = rawRows[0] || [];
  const hasHeader = firstRow.some((cell) => fieldNames.has(normalizeFieldKey(cell)) || fieldNames.has(normalizeFieldKey(cell.split(".").pop())));
  const headers = hasHeader ? firstRow : fields.slice(0, firstRow.length).map((field) => field.name);
  const rows = hasHeader ? rawRows.slice(1) : rawRows;
  return { headers, rows };
}

function parseJsonSample(text) {
  try {
    const parsed = JSON.parse(text);
    const rows = Array.isArray(parsed) ? parsed : Array.isArray(parsed.rows) ? parsed.rows : null;
    if (!rows?.length || typeof rows[0] !== "object" || Array.isArray(rows[0])) return null;
    const headers = Object.keys(rows[0]);
    return {
      headers,
      rows: rows.map((row) => headers.map((header) => row[header]))
    };
  } catch {
    return null;
  }
}

function chooseSampleDelimiter(line) {
  if (line.includes("\t")) return "\t";
  const pipeCount = (line.match(/\|/g) || []).length;
  const commaCount = (line.match(/,/g) || []).length;
  return pipeCount > commaCount ? "|" : ",";
}

function splitSampleLine(line, delimiter) {
  const cleaned = delimiter === "|" ? String(line).replace(/^\|/, "").replace(/\|$/, "") : String(line);
  if (delimiter !== ",") return cleaned.split(delimiter);

  const cells = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < cleaned.length; index += 1) {
    const char = cleaned[index];
    if (char === '"' && cleaned[index + 1] === '"') {
      current += '"';
      index += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      cells.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current);
  return cells;
}

function inferProfilesFromSamples(fields, parsed) {
  const fieldByKey = new Map(fields.map((field) => [normalizeFieldKey(field.name), field]));
  const valuesByField = new Map(fields.map((field) => [field.name, []]));
  const headers = parsed.headers || [];

  headers.forEach((header, index) => {
    const field = fieldByKey.get(normalizeFieldKey(header)) || fieldByKey.get(normalizeFieldKey(String(header).split(".").pop()));
    if (!field) return;
    parsed.rows.forEach((row) => {
      const value = row[index];
      if (value !== undefined && value !== null && String(value).trim() !== "") {
        valuesByField.get(field.name).push(String(value).trim());
      }
    });
  });

  return fields
    .map((field) => inferFieldProfile(field, valuesByField.get(field.name) || []))
    .filter((profile) => profile.sampleValues.length);
}

function inferFieldProfile(field, values) {
  const sampleValues = dedupe(values.map((value) => String(value).trim()).filter((value) => value && !/^null$/i.test(value))).slice(0, 8);
  if (!sampleValues.length) {
    return {
      field: field.name,
      semanticType: "unknown",
      storageFormat: "unknown",
      confidence: 0.1,
      sampleValues: [],
      note: "样例为空，无法判断。"
    };
  }

  const dateLike = isFieldNameDateLike(field) || ["date", "datetime"].includes(field.type);
  const booleanLike = isBooleanField(field);
  const detectors = [
    [dateLike && sampleValues.every(isYyyyMMdd), "date", "yyyyMMdd", 0.95, "字段样例是 8 位日期字符串。"],
    [dateLike && sampleValues.every((value) => /^\d{4}-\d{2}-\d{2}$/.test(value)), "date", "yyyy-MM-dd", 0.95, "字段样例是横杠日期字符串。"],
    [dateLike && sampleValues.every((value) => /^\d{4}\/\d{2}\/\d{2}$/.test(value)), "date", "yyyy/MM/dd", 0.9, "字段样例是斜杠日期字符串。"],
    [dateLike && sampleValues.every((value) => /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}$/.test(value)), "datetime", "yyyy-MM-dd HH:mm:ss", 0.95, "字段样例是日期时间字符串。"],
    [dateLike && sampleValues.every(isUnixSeconds), "timestamp", "unix_seconds", 0.88, "字段样例像秒级时间戳。"],
    [dateLike && sampleValues.every(isUnixMilliseconds), "timestamp", "unix_milliseconds", 0.88, "字段样例像毫秒级时间戳。"],
    [booleanLike && sampleValues.every((value) => /^(0|1|true|false|是|否)$/i.test(value)), "boolean", "boolean_0_1", 0.86, "字段样例像布尔/是否枚举。"],
    [sampleValues.every(isNumericValue), "number", "number", 0.82, "字段样例都是数值。"],
    [dedupe(sampleValues).length <= Math.min(10, sampleValues.length), "enum", "enum", 0.72, "字段样例离散值较少，先按枚举理解。"]
  ];

  const matched = detectors.find(([ok]) => ok);
  if (matched) {
    return {
      field: field.name,
      semanticType: matched[1],
      storageFormat: matched[2],
      confidence: matched[3],
      sampleValues,
      note: matched[4]
    };
  }

  return {
    field: field.name,
    semanticType: "string",
    storageFormat: "string",
    confidence: 0.65,
    sampleValues,
    note: "未识别出特殊格式，按普通字符串保存。"
  };
}

function applyProfilesToTable(table, profiles) {
  const profileByField = new Map(profiles.map((profile) => [profile.field, profile]));
  const now = new Date().toISOString();
  table.fields.forEach((field) => {
    const profile = profileByField.get(field.name);
    if (!profile) return;
    Object.assign(field, {
      semanticType: profile.semanticType,
      storageFormat: profile.storageFormat,
      profileConfidence: profile.confidence,
      sampleValues: profile.sampleValues,
      profileNote: profile.note,
      profileSource: "manual_sample",
      profiledAt: now
    });
  });
}

function renderSampleProfileSummary(table, profiles = state.sampleProfiler.profiles) {
  const currentProfiles = profiles?.length
    ? profiles
    : table.fields
      .filter((field) => field.storageFormat || field.semanticType)
      .map((field) => ({
        field: field.name,
        semanticType: field.semanticType || "unknown",
        storageFormat: field.storageFormat || "unknown",
        confidence: field.profileConfidence || 0,
        sampleValues: field.sampleValues || [],
        note: field.profileNote || "已保存字段画像。"
      }));

  if (!currentProfiles.length) {
    dom.sampleProfileResult.textContent = "复制上面的 SQL 去数据库平台取少量数据，粘贴结果后我会识别日期、时间戳、枚举、数值等格式。";
    return;
  }

  dom.sampleProfileResult.innerHTML = `
    <div class="sample-profile-list">
      ${currentProfiles.slice(0, 12).map((profile) => `
        <div class="sample-profile-item">
          <strong>${escapeHtml(profile.field)} · ${escapeHtml(profile.semanticType)} · ${escapeHtml(profile.storageFormat)}</strong>
          <code>${escapeHtml((profile.sampleValues || []).join(" / ") || "无样例值")}</code>
          <span>${escapeHtml(profile.note || "")} · 置信度 ${Math.round((Number(profile.confidence) || 0) * 100)}%</span>
        </div>
      `).join("")}
    </div>
  `;
}

function normalizeFieldKey(value) {
  return String(value || "")
    .trim()
    .replace(/^[`"'\[]|[`"'\]]$/g, "")
    .toLowerCase();
}

function isFieldNameDateLike(field) {
  const text = `${field.name || ""} ${field.note || ""}`.toLowerCase();
  return /(analysis_date|biz_date|\bds\b|\bdt\b|date|day|time|created_at|create_time|pay_time|start_time|end_time|日期|时间|统计日|分区日)/i.test(text);
}

function isBooleanField(field) {
  const text = `${field.name || ""} ${field.note || ""} ${field.type || ""}`.toLowerCase();
  return /(^|_)is_|flag|bool|boolean|是否/.test(text);
}

function isYyyyMMdd(value) {
  if (!/^\d{8}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(4, 6));
  const day = Number(value.slice(6, 8));
  return year >= 2000 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31;
}

function isUnixSeconds(value) {
  if (!/^\d{10}$/.test(value)) return false;
  const number = Number(value);
  return number >= 946684800 && number <= 4102444800;
}

function isUnixMilliseconds(value) {
  if (!/^\d{13}$/.test(value)) return false;
  const number = Number(value);
  return number >= 946684800000 && number <= 4102444800000;
}

function isNumericValue(value) {
  return /^-?\d+(\.\d+)?$/.test(String(value || "").trim());
}

function looksLikeCreateTable(text) {
  return /create\s+(?:or\s+replace\s+)?table\b/i.test(String(text || ""));
}

function parseTablesFromText(text, fallbackName) {
  const ddlTables = parseCreateTables(text);
  if (ddlTables.length) {
    return ddlTables;
  }

  const extracted = extractLooseTableName(text, fallbackName);

  if (!extracted.tableName) {
    throw new Error("没有识别到表名。可以在表名输入框里填表名，或在文本第一行写表名。");
  }

  const fields = parseLooseFields(extracted.fieldText, extracted.tableName);
  if (!fields.length) {
    throw new Error("没有识别到字段。");
  }

  return [{ name: extracted.tableName, fields }];
}

function extractLooseTableName(text, fallbackName) {
  const lines = String(text || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  let tableName = fallbackName;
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

function parseCreateTables(text) {
  const tables = [];
  const createPattern = /create\s+(?:or\s+replace\s+)?table\s+(?:if\s+not\s+exists\s+)?/ig;
  let match;

  while ((match = createPattern.exec(text))) {
    let cursor = match.index + match[0].length;
    while (/\s/.test(text[cursor])) cursor += 1;

    const nameStart = cursor;
    if (["`", '"', "["].includes(text[cursor])) {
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

    const body = text.slice(openIndex + 1, closeIndex);
    const fields = parseDdlFields(body);
    if (fields.length) {
      tables.push({ name: tableName, fields });
    }

    createPattern.lastIndex = closeIndex + 1;
  }

  return tables;
}

function parseDdlFields(body) {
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

function parseLooseFields(text, tableName = "") {
  const lines = text.split(/\r?\n/)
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
        .map(parseFieldSegment)
        .filter((field) => field.name);
    }
  }

  return lines
    .filter((line) => !isTableLine(line, tableName))
    .map(parseFieldSegment)
    .filter((field) => field.name);
}

function parseFieldSegment(segment) {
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
    return { name: cleanSqlName(parts[0]), type: mapSqlType(parts[1]), note: "" };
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

function upsertTables(parsedTables) {
  parsedTables.forEach((parsed) => {
    const existing = state.tables.find((table) => table.name === parsed.name);
    if (existing) {
      existing.fields = parsed.fields;
    } else {
      state.tables.push({
        id: `table_${crypto.randomUUID()}`,
        name: parsed.name,
        alias: nextAlias(),
        fields: parsed.fields
      });
    }
  });

  if (!state.primaryTableId && state.tables.length) {
    state.primaryTableId = state.tables[0].id;
  }

  render();
}

function addManualTable() {
  const name = prompt("输入表名");
  if (!name?.trim()) return;

  state.tables.push({
    id: `table_${crypto.randomUUID()}`,
    name: name.trim(),
    alias: nextAlias(),
    fields: []
  });
  if (!state.primaryTableId) {
    state.primaryTableId = state.tables[0].id;
  }
  render();
}

function addJoin() {
  if (state.tables.length < 2) {
    flashButton(dom.addJoinBtn, "需要两张表");
    return;
  }

  const leftTable = getPrimaryTable() || state.tables[0];
  const rightTable = state.tables.find((table) => table.id !== leftTable.id) || state.tables[1];
  const inferred = findJoinFieldPair(leftTable, rightTable);

  state.joins.push({
    id: `join_${crypto.randomUUID()}`,
    type: "LEFT JOIN",
    leftTableId: leftTable.id,
    leftField: inferred?.left || firstFieldName(leftTable.id),
    rightTableId: rightTable.id,
    rightField: inferred?.right || firstFieldName(rightTable.id)
  });
  render();
}

function inferJoins() {
  if (state.tables.length < 2) {
    flashButton(dom.inferJoinsBtn, "需要两张表");
    return;
  }

  let added = 0;
  for (let i = 0; i < state.tables.length; i += 1) {
    for (let j = i + 1; j < state.tables.length; j += 1) {
      const left = state.tables[i];
      const right = state.tables[j];
      const pair = findJoinFieldPair(left, right);
      if (!pair) continue;
      const exists = state.joins.some((join) =>
        join.leftTableId === left.id &&
        join.rightTableId === right.id &&
        join.leftField === pair.left &&
        join.rightField === pair.right
      );
      if (exists) continue;
      state.joins.push({
        id: `join_${crypto.randomUUID()}`,
        type: "LEFT JOIN",
        leftTableId: left.id,
        leftField: pair.left,
        rightTableId: right.id,
        rightField: pair.right
      });
      added += 1;
    }
  }

  flashButton(dom.inferJoinsBtn, added ? `新增 ${added} 条` : "未找到");
  render();
}

async function parseNaturalMetric() {
  const promptText = dom.naturalInput.value.trim();
  if (!promptText) {
    flashButton(dom.parseMetricBtn, "先输入逻辑");
    return;
  }

  if (!flattenFields().length) {
    flashButton(dom.parseMetricBtn, "先导入表结构");
    addChatMessage("assistant", "先导入真实表结构，我不会在没有字段清单时编造字段。");
    return;
  }

  setButtonLoading(dom.parseMetricBtn, true, "生成中...");
  try {
    const result = await requestJson("/api/ai/parse-metric", {
      method: "POST",
      body: {
        prompt: promptText,
        dashboardId: state.currentDashboardId,
        tables: serializeTables(),
        primaryTableId: state.primaryTableId,
        joins: state.joins
      }
    });

    for (const block of result.blocks || []) {
      state.blocks.unshift({
        ...block,
        id: block.id || `ai_${crypto.randomUUID()}`
      });
    }
    dom.naturalInput.value = "";
    render();
    addChatMessage("assistant", result.note || "已生成字段块，可以拖进看板。");
    switchTab("blocks");
  } catch (error) {
    addChatMessage("assistant", `生成失败：${error.message}`);
  } finally {
    setButtonLoading(dom.parseMetricBtn, false, "生成拖拽块");
  }
}

async function parseRequirementWorkflow() {
  const prompt = dom.requirementInput.value.trim();
  if (!prompt) {
    flashButton(dom.parseRequirementBtn, "先输入需求");
    return;
  }
  if (state.requirementParsing) return;

  state.requirementParsing = true;
  state.requirementPlan = null;
  renderRequirementLoading(prompt);
  setButtonLoading(dom.parseRequirementBtn, true, "拆解中...");
  try {
    const result = await requestJson("/api/ai/parse-requirement", {
      method: "POST",
      body: {
        prompt,
        dashboardId: state.currentDashboardId,
        tables: serializeTables(),
        primaryTableId: state.primaryTableId,
        joins: state.joins,
        shelves: state.shelves,
        sqlDialect: state.sqlDialect
      }
    });
    state.requirementPlan = normalizeRequirementPlanClient(result);
    renderRequirementPlan();
    addChatMessage("assistant", `已拆解需求「${state.requirementPlan.title || "未命名看板"}」，请先确认再应用到字段架。`);
    await recordDashboardContext([{
      role: "user",
      kind: "requirement",
      content: prompt
    }, {
      role: "assistant",
      kind: "requirement_plan",
      content: requirementPlanContextText(state.requirementPlan)
    }]);
  } catch (error) {
    renderRequirementError(error.message);
    addChatMessage("assistant", `需求拆解失败：${error.message}`);
  } finally {
    state.requirementParsing = false;
    setButtonLoading(dom.parseRequirementBtn, false, "AI 拆解需求");
  }
}

function clearRequirementWorkflow() {
  state.requirementPlan = null;
  dom.requirementInput.value = "";
  renderRequirementPlan();
}

function renderRequirementPlan() {
  if (!dom.requirementResult) return;
  const plan = state.requirementPlan;
  dom.applyRequirementBtn.disabled = !plan?.suggestions?.length || Boolean(plan?.needsConfirmation);

  if (!plan) {
    dom.requirementResult.innerHTML = "<span>输入需求后，AI 会结合当前底表、字段说明、字段画像和多表关联，拆成标题、分析粒度、维度、指标、条件、筛选器、聚合条件和待确认问题。</span>";
    return;
  }

  const groups = groupRequirementSuggestions(plan.suggestions || []);
  dom.requirementResult.innerHTML = `
    <div class="requirement-summary">
      <strong>${escapeHtml(plan.title || "未命名看板方案")}</strong>
      <p>${escapeHtml(plan.summary || "已生成需求拆解方案。")}</p>
      ${plan.grain ? `<small>分析粒度：${escapeHtml(plan.grain)}</small>` : ""}
    </div>
    ${renderRequirementFieldOptions()}
    ${plan.needsConfirmation ? renderRequirementConfirmation(plan) : ""}
    <div class="requirement-groups">
      ${Object.entries(groups).map(([zone, items]) => `
        <section class="requirement-group ${zone}">
          <b>${escapeHtml(zoneLabel(zone))}</b>
          ${items.length ? items.map(({ item, index }) => renderRequirementSuggestion(item, index)).join("") : "<em>未识别</em>"}
        </section>
      `).join("")}
    </div>
    ${plan.questions?.length ? `
      <div class="requirement-questions">
        <b>需要确认</b>
        ${plan.questions.slice(0, plan.needsConfirmation ? 1 : 8).map((item) => `<span>${escapeHtml(item)}</span>`).join("")}
      </div>
    ` : ""}
    ${plan.notes ? `<div class="requirement-notes">${escapeHtml(plan.notes)}</div>` : ""}
  `;
  bindRequirementConfirmation();
  bindRequirementSuggestionEditors();
}

function renderRequirementLoading(prompt) {
  if (!dom.requirementResult) return;
  if (dom.applyRequirementBtn) dom.applyRequirementBtn.disabled = true;
  dom.requirementResult.innerHTML = `
    <div class="requirement-loading" aria-live="polite">
      <div class="requirement-loading-mark"></div>
      <div>
        <strong>AI 正在拆解需求</strong>
        <p>会结合当前看板、底表字段、字段说明、字段画像、多表关联和历史上下文生成可修改方案。复杂需求通常需要 10 到 30 秒。</p>
        <small>本次输入 ${Number(prompt?.length || 0)} 字，当前可用底表 ${state.tables.length} 张。</small>
      </div>
    </div>
  `;
}

function renderRequirementError(message) {
  if (!dom.requirementResult) return;
  if (dom.applyRequirementBtn) dom.applyRequirementBtn.disabled = true;
  dom.requirementResult.innerHTML = `
    <div class="requirement-error" role="alert">
      <strong>AI 拆解没有完成</strong>
      <p>${escapeHtml(message || "接口请求失败，请稍后重试。")}</p>
      <small>按钮已经恢复，可以检查服务状态或重新点击。</small>
    </div>
  `;
}

function renderRequirementConfirmation(plan) {
  const question = plan.confirmationQuestion || plan.questions?.[0] || "请先确认一个不确定口径。";
  const options = Array.isArray(plan.confirmationOptions) ? plan.confirmationOptions.filter(Boolean).slice(0, 8) : [];
  return `
    <div class="requirement-confirmation">
      <b>先确认一个问题</b>
      <p>${escapeHtml(question)}</p>
      ${options.length ? `
        <div class="confirmation-options">
          ${options.map((option) => `<button type="button" class="confirmation-option" data-value="${escapeHtml(option)}">${escapeHtml(option)}</button>`).join("")}
        </div>
      ` : ""}
      <div class="confirmation-row">
        <input id="requirementConfirmationInput" class="confirmation-input" placeholder="输入确认结果，例如 analysis_date">
        <button id="requirementConfirmationBtn" class="primary-button compact-button" type="button">确认并继续拆解</button>
      </div>
    </div>
  `;
}

function renderRequirementFieldOptions() {
  const options = flattenFields().map((field) => {
    const expression = `${field.table.alias}.${quoteIdentifier(field.name)}`;
    const label = `${field.table.name}.${field.name}${field.note ? ` · ${field.note}` : ""}`;
    return `<option value="${escapeHtml(expression)}" label="${escapeHtml(label)}"></option>`;
  });
  return `<datalist id="requirementFieldOptions">${options.join("")}</datalist>`;
}

function bindRequirementConfirmation() {
  const input = dom.requirementResult.querySelector("#requirementConfirmationInput");
  const button = dom.requirementResult.querySelector("#requirementConfirmationBtn");
  if (!input || !button) return;

  dom.requirementResult.querySelectorAll(".confirmation-option").forEach((option) => {
    option.addEventListener("click", () => {
      input.value = option.dataset.value || option.textContent || "";
      input.focus();
    });
  });

  button.addEventListener("click", continueRequirementAfterConfirmation);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      continueRequirementAfterConfirmation();
    }
  });
}

function continueRequirementAfterConfirmation() {
  const input = dom.requirementResult.querySelector("#requirementConfirmationInput");
  const answer = input?.value.trim();
  if (!answer) {
    flashButton(dom.requirementResult.querySelector("#requirementConfirmationBtn"), "先填写答案");
    return;
  }

  const question = state.requirementPlan?.confirmationQuestion || state.requirementPlan?.questions?.[0] || "补充确认";
  const current = dom.requirementInput.value.trim();
  dom.requirementInput.value = [
    current,
    "",
    `补充确认：${question}`,
    `回答：${answer}`
  ].join("\n");
  parseRequirementWorkflow();
}

function renderRequirementSuggestion(item, index) {
  const confidence = Math.round((Number(item.confidence) || 0) * 100);
  const showAggregation = item.zone === "metrics" || item.zone === "postFilters";
  const showParameter = item.zone === "parameters";
  const showCondition = item.zone === "filters" || item.zone === "postFilters";
  return `
    <article class="requirement-suggestion editable" data-suggestion-index="${index}">
      <div class="suggestion-edit-grid">
        <label>
          <span>字段架</span>
          <select data-edit="zone">${renderSelectOptions(requirementZoneOptions(), item.zone)}</select>
        </label>
        <label>
          <span>名称</span>
          <input data-edit="name" value="${escapeHtml(item.name)}">
        </label>
      </div>
      <label class="suggestion-expression">
        <span>字段 / 公式</span>
        <input data-edit="expression" list="requirementFieldOptions" value="${escapeHtml(item.expression)}">
      </label>
      ${showAggregation ? `
        <label class="suggestion-expression">
          <span>聚合方式</span>
          <select data-edit="aggregation">${renderSelectOptions(requirementAggregationOptions(), item.aggregation)}</select>
        </label>
      ` : ""}
      ${showParameter ? `
        <div class="suggestion-edit-grid">
          <label>
            <span>占位符</span>
            <input data-edit="parameterName" value="${escapeHtml(item.parameterName || "")}">
          </label>
          <label>
            <span>筛选方式</span>
            <select data-edit="parameterMode">${renderSelectOptions(parameterModeOptions(), item.parameterMode)}</select>
          </label>
        </div>
      ` : ""}
      ${showCondition ? `
        <div class="suggestion-edit-grid">
          <label>
            <span>条件符</span>
            <select data-edit="operator">${renderSelectOptions(requirementOperatorOptions(item.zone), item.operator)}</select>
          </label>
          <label>
            <span>值</span>
            <input data-edit="value" value="${escapeHtml(item.value || "")}">
          </label>
        </div>
        ${item.operator === "between" ? `
          <label class="suggestion-expression">
            <span>结束值</span>
            <input data-edit="value2" value="${escapeHtml(item.value2 || "")}">
          </label>
        ` : ""}
      ` : ""}
      <small>${escapeHtml(item.reason || "根据需求和字段匹配")} · ${confidence}%</small>
    </article>
  `;
}

function bindRequirementSuggestionEditors() {
  dom.requirementResult.querySelectorAll("[data-suggestion-index] [data-edit]").forEach((control) => {
    const eventName = control.tagName === "SELECT" ? "change" : "input";
    control.addEventListener(eventName, () => {
      const card = control.closest("[data-suggestion-index]");
      const index = Number(card?.dataset.suggestionIndex);
      const shouldRender = updateRequirementSuggestion(index, control.dataset.edit, control.value, eventName);
      if (shouldRender) renderRequirementPlan();
    });
    if (control.tagName !== "SELECT") {
      control.addEventListener("change", () => {
        const card = control.closest("[data-suggestion-index]");
        const index = Number(card?.dataset.suggestionIndex);
        const shouldRender = updateRequirementSuggestion(index, control.dataset.edit, control.value, "change");
        if (shouldRender) renderRequirementPlan();
      });
    }
  });
}

function updateRequirementSuggestion(index, key, value, eventName = "input") {
  const suggestion = state.requirementPlan?.suggestions?.[index];
  if (!suggestion) return false;

  if (key === "zone") {
    const zone = normalizeAssistantZone(value);
    if (!zone) return false;
    suggestion.zone = zone;
    suggestion.type = zone === "metrics" || zone === "postFilters" ? "metric" : zone === "filters" ? "filter" : "dimension";
    if (zone === "parameters" && !suggestion.parameterName) {
      suggestion.parameterName = defaultParameterName({ expression: suggestion.expression, name: suggestion.name });
    }
    return true;
  }

  if (key === "name") {
    suggestion.name = String(value || "").trim();
    return false;
  }

  if (key === "expression") {
    suggestion.expression = String(value || "").trim();
    if (suggestion.zone === "parameters" && eventName === "change") {
      suggestion.parameterName = defaultParameterName({ expression: suggestion.expression, name: suggestion.name });
      suggestion.parameterMode = isDateLikeRequirementSuggestion(suggestion, suggestion.expression) ? "date_between" : suggestion.parameterMode;
      return true;
    }
    return false;
  }

  if (key === "aggregation") {
    suggestion.aggregation = normalizeAggregation(value);
    return false;
  }

  if (key === "parameterName") {
    suggestion.parameterName = sanitizeParameterName(value);
    return false;
  }

  if (key === "parameterMode") {
    suggestion.parameterMode = normalizeParameterMode(value);
    return false;
  }

  if (key === "operator") {
    suggestion.operator = suggestion.zone === "postFilters" ? normalizeHavingOperator(value) : normalizeFilterOperator(value);
    return true;
  }

  if (key === "value" || key === "value2") {
    suggestion[key] = String(value || "").trim();
    return false;
  }

  return false;
}

function requirementZoneOptions() {
  return [
    { value: "dimensions", label: "维度" },
    { value: "metrics", label: "指标" },
    { value: "filters", label: "条件" },
    { value: "parameters", label: "筛选器" },
    { value: "postFilters", label: "聚合条件" }
  ];
}

function requirementAggregationOptions() {
  return Object.entries(aggregationLabels).map(([value, label]) => ({ value, label }));
}

function requirementOperatorOptions(zone) {
  return zone === "postFilters" ? havingOperatorOptions() : filterOperatorOptions();
}

function renderSelectOptions(options, selectedValue) {
  return options.map((option) =>
    `<option value="${escapeHtml(option.value)}" ${option.value === selectedValue ? "selected" : ""}>${escapeHtml(option.label)}</option>`
  ).join("");
}

function groupRequirementSuggestions(suggestions) {
  const groups = {
    dimensions: [],
    metrics: [],
    filters: [],
    parameters: [],
    postFilters: []
  };
  suggestions.forEach((item, index) => {
    if (groups[item.zone]) groups[item.zone].push({ item, index });
  });
  return groups;
}

function normalizeRequirementPlanClient(result) {
  const suggestions = Array.isArray(result.suggestions)
    ? result.suggestions.map(normalizeRequirementSuggestionClient).filter(Boolean)
    : [];
  return {
    source: result.source || "local",
    title: String(result.title || "").trim(),
    summary: String(result.summary || "").trim(),
    grain: String(result.grain || "").trim(),
    suggestions,
    questions: Array.isArray(result.questions) ? result.questions.map(String).filter(Boolean) : [],
    notes: String(result.notes || "").trim(),
    needsConfirmation: Boolean(result.needsConfirmation),
    confirmationKey: String(result.confirmationKey || ""),
    confirmationQuestion: String(result.confirmationQuestion || "").trim(),
    confirmationOptions: Array.isArray(result.confirmationOptions) ? result.confirmationOptions.map(String).filter(Boolean) : []
  };
}

function normalizeRequirementSuggestionClient(item) {
  let zone = normalizeAssistantZone(item.zone);
  const expression = String(item.expression || "").trim();
  if (!zone || !expression) return null;
  const dateLike = isDateLikeRequirementSuggestion(item, expression);
  if (dateLike && (zone === "filters" || zone === "parameters")) {
    zone = "parameters";
  }

  const parameterName = dateLike
    ? defaultParameterName({
      name: item.name,
      expression,
      fieldName: item.parameterName || item.fieldName,
      dataType: item.dataType
    })
    : item.parameterName || item.name || "param";
  const inferredType = zone === "metrics" || zone === "postFilters"
    ? "metric"
    : zone === "filters" ? "filter" : "dimension";

  return {
    zone,
    name: String(item.name || expression).trim(),
    expression,
    type: zone === "parameters" ? "dimension" : item.type || inferredType,
    aggregation: normalizeAggregation(item.aggregation),
    operator: String(item.operator || (zone === "postFilters" ? ">" : "=")).trim(),
    value: String(item.value || "").trim(),
    value2: String(item.value2 || "").trim(),
    parameterMode: dateLike && zone === "parameters" ? "date_between" : normalizeParameterMode(item.parameterMode),
    parameterName: sanitizeParameterName(parameterName),
    reason: String(item.reason || "").trim(),
    confidence: Math.max(0, Math.min(1, Number(item.confidence) || 0.5))
  };
}

function isDateLikeRequirementSuggestion(item, expression) {
  return isDateLikeBlock({
    name: item?.name,
    fieldName: item?.fieldName || item?.parameterName,
    expression,
    dataType: item?.dataType || item?.type,
    description: item?.reason
  });
}

function applyRequirementPlan() {
  const plan = state.requirementPlan;
  if (plan?.needsConfirmation) {
    flashButton(dom.applyRequirementBtn, "先确认问题");
    return;
  }
  if (!plan?.suggestions?.length) {
    flashButton(dom.applyRequirementBtn, "没有可应用项");
    return;
  }

  let applied = 0;
  plan.suggestions.forEach((suggestion) => {
    const block = ensureRequirementBlock(suggestion);
    if (!block) return;
    addBlockIdToShelf(block.id, suggestion.zone);
    applySuggestionConfig(block, suggestion);
    applied += 1;
  });

  render();
  flashButton(dom.applyRequirementBtn, `已应用 ${applied} 项`);
  addChatMessage("assistant", `已把需求拆解中的 ${applied} 项应用到字段架。`);
}

function ensureRequirementBlock(suggestion) {
  const existing = getAvailableBlocks().find((block) =>
    block.expression === suggestion.expression &&
    block.name === suggestion.name &&
    block.type === suggestion.type
  );
  if (existing) return existing;

  const block = {
    id: `req_${crypto.randomUUID()}`,
    name: suggestion.name,
    type: suggestion.type,
    expression: suggestion.expression,
    aggregation: suggestion.aggregation,
    filters: [],
    description: `由需求拆解生成：${suggestion.reason || "待确认"}`
  };
  state.blocks.unshift(block);
  return block;
}

function applySuggestionConfig(block, suggestion) {
  if (suggestion.zone === "metrics") {
    state.metricConfigs[block.id] = {
      aggregation: normalizeAggregation(suggestion.aggregation),
      alias: suggestion.name
    };
  } else if (suggestion.zone === "filters") {
    state.filterConfigs[block.id] = {
      operator: normalizeFilterOperator(suggestion.operator),
      value: suggestion.value,
      value2: suggestion.value2
    };
  } else if (suggestion.zone === "parameters") {
    state.parameterConfigs[block.id] = {
      mode: normalizeParameterMode(suggestion.parameterMode),
      name: sanitizeParameterName(suggestion.parameterName)
    };
  } else if (suggestion.zone === "postFilters") {
    state.havingConfigs[block.id] = {
      aggregation: normalizeAggregation(suggestion.aggregation),
      operator: normalizeHavingOperator(suggestion.operator),
      value: suggestion.value,
      value2: suggestion.value2
    };
  }
}

function requirementPlanContextText(plan) {
  const count = plan.suggestions?.length || 0;
  const questions = plan.questions?.length ? `待确认：${plan.questions.join("；")}` : "";
  return `需求拆解方案：${plan.title || "未命名"}，${count} 个配置项。${questions}`;
}

function addManualBlock() {
  const name = dom.blockNameInput.value.trim();
  const expression = dom.blockExpressionInput.value.trim();
  if (!name || !expression) {
    flashButton(dom.addManualBlockBtn, "补全名称和公式");
    return;
  }

  state.blocks.unshift({
    id: `manual_${crypto.randomUUID()}`,
    name,
    type: dom.blockTypeInput.value,
    expression,
    aggregation: dom.blockAggInput.value,
    filters: [],
    description: "手动新增字段块"
  });

  dom.blockNameInput.value = "";
  dom.blockExpressionInput.value = "";
  render();
}

function createMetricDuplicate(block) {
  const duplicate = {
    id: `metric_${crypto.randomUUID()}`,
    name: block.name,
    type: "metric",
    expression: block.expression,
    aggregation: nextDuplicateAggregation(block),
    filters: Array.isArray(block.filters) ? [...block.filters] : [],
    description: `${block.name} 的指标副本，可设置不同聚合方式。`,
    dataType: block.dataType,
    tableId: block.tableId,
    fieldName: block.fieldName
  };
  state.blocks.unshift(duplicate);
  return duplicate;
}

function nextDuplicateAggregation(block) {
  const used = state.shelves.metrics
    .map(findBlock)
    .filter((item) => item && item.expression === block.expression)
    .map((item) => ensureMetricConfig(item).aggregation);
  return ["sum", "avg", "count", "count_distinct", "max", "min"].find((item) => !used.includes(item)) || defaultMetricAggregation(block);
}

function placeBlock(id, zone) {
  let block = findBlock(id);
  if (!block || !state.shelves[zone]) return;

  if (zone === "metrics" && state.shelves.metrics.includes(id)) {
    block = createMetricDuplicate(block);
    id = block.id;
  }

  if (!state.shelves[zone].includes(id)) {
    state.shelves[zone].push(id);
  }
  if (zone === "metrics") {
    ensureMetricConfig(block);
  } else if (zone === "filters") {
    ensureFilterConfig(block);
  } else if (zone === "parameters") {
    ensureParameterConfig(block);
  } else if (zone === "postFilters") {
    ensureHavingConfig(block);
  }
  state.selectedBlockId = id;
  render();
}

function generateSql() {
  const dialect = normalizeSqlDialect(state.sqlDialect);
  const primaryTable = getPrimaryTable();
  if (!primaryTable) {
    return [
      "-- 请先在左侧导入真实表结构",
      "-- 支持 CREATE TABLE、CSV 表头、字段清单",
      `-- 当前 SQL 版本：${sqlDialects[dialect].label}`
    ].join("\n");
  }

  const shelf = normalizeClientShelves(state.shelves);
  const dimensions = shelf.dimensions.map(findBlock).filter(Boolean);
  const metricSelections = shelf.metrics
    .map((id) => ({ id, block: findBlock(id) }))
    .filter((item) => item.block);
  const metrics = metricSelections.map((item) => item.block);
  const filters = shelf.filters.map(findBlock).filter(Boolean);
  const parameters = shelf.parameters.map(findBlock).filter(Boolean);
  const postFilters = shelf.postFilters.map(findBlock).filter(Boolean);
  const allSelected = [...dimensions, ...metrics, ...filters, ...parameters, ...postFilters];
  const requiredTableIds = inferRequiredTableIds(allSelected);
  const from = buildFromClause(requiredTableIds);

  const filterExpressions = [
    ...filters.map((block) => filterExpression(block)),
    ...parameters.map((block) => parameterExpression(block)),
    ...metrics.flatMap((block) => block.filters || [])
  ].filter(Boolean);

  const havingExpressions = [
    ...postFilters.map((block) => havingExpression(block))
  ].filter(Boolean);

  if (!dimensions.length && !metrics.length) {
    const lines = [
      ...from.warnings.map((warning) => `-- ${warning}`),
      "SELECT *",
      ...from.lines
    ];

    if (filterExpressions.length) {
      lines.push("WHERE");
      lines.push(`  ${dedupe(filterExpressions).join("\n  AND ")}`);
    }

    if (havingExpressions.length) {
      lines.push("-- 聚合条件需要至少一个指标；当前先保留为 SQL 审核提示");
      lines.push(`-- HAVING ${dedupe(havingExpressions).join(" AND ")}`);
    }

    return lines.join("\n");
  }

  const selectLines = [];
  dimensions.forEach((block) => {
    selectLines.push(`  ${dimensionExpression(block, dialect)} AS ${quoteIdentifier(aliasName(block.name))}`);
  });
  metricSelections.forEach(({ block }) => {
    selectLines.push(`  ${metricExpression(block)} AS ${quoteIdentifier(aliasName(metricDisplayName(block)))}`);
  });

  const lines = [
    `-- SQL 版本：${sqlDialects[dialect].label}（${sqlDialects[dialect].description}）`,
    ...from.warnings.map((warning) => `-- ${warning}`),
    "SELECT",
    selectLines.join(",\n"),
    ...from.lines
  ];

  if (filterExpressions.length) {
    lines.push("WHERE");
    lines.push(`  ${dedupe(filterExpressions).join("\n  AND ")}`);
  }

  if (dimensions.length) {
    lines.push("GROUP BY");
    lines.push(`  ${dimensions.map((block) => dimensionExpression(block, dialect)).join(",\n  ")}`);
  }

  if (havingExpressions.length) {
    lines.push("HAVING");
    lines.push(`  ${dedupe(havingExpressions).join("\n  AND ")}`);
  }

  return lines.join("\n");
}

function buildFromClause(requiredTableIds) {
  const primary = getPrimaryTable();
  const joined = new Set([primary.id]);
  const lines = [`FROM ${quoteTableName(primary.name)} ${primary.alias}`];
  const pending = state.joins.filter(isCompleteJoin).slice();
  const warnings = [];

  let progressed = true;
  while (progressed) {
    progressed = false;
    for (let index = pending.length - 1; index >= 0; index -= 1) {
      const join = pending[index];
      const left = findTable(join.leftTableId);
      const right = findTable(join.rightTableId);
      if (!left || !right) {
        pending.splice(index, 1);
        continue;
      }

      if (joined.has(left.id) && !joined.has(right.id)) {
        lines.push(`${join.type} ${quoteTableName(right.name)} ${right.alias} ON ${joinCondition(join)}`);
        joined.add(right.id);
        pending.splice(index, 1);
        progressed = true;
      } else if (joined.has(right.id) && !joined.has(left.id)) {
        lines.push(`${join.type} ${quoteTableName(left.name)} ${left.alias} ON ${joinCondition(join)}`);
        joined.add(left.id);
        pending.splice(index, 1);
        progressed = true;
      } else if (joined.has(left.id) && joined.has(right.id)) {
        pending.splice(index, 1);
      }
    }
  }

  requiredTableIds.forEach((tableId) => {
    const table = findTable(tableId);
    if (table && !joined.has(tableId)) {
      warnings.push(`${table.name} 已被字段引用，但还没有从主表关联进来`);
    }
  });

  return { lines, warnings };
}

function metricExpression(block, aggregationOverride = "") {
  const expression = block.expression || "*";
  const aggregation = normalizeAggregation(aggregationOverride || ensureMetricConfig(block).aggregation || block.aggregation);
  switch (aggregation) {
    case "sum":
      return `SUM(${expression})`;
    case "count":
      return `COUNT(${expression || "*"})`;
    case "count_distinct":
      return `COUNT(DISTINCT ${expression})`;
    case "avg":
      return `AVG(${expression})`;
    case "min":
      return `MIN(${expression})`;
    case "max":
      return `MAX(${expression})`;
    case "none":
    default:
      return expression;
  }
}

function ensureMetricConfig(block) {
  if (!state.metricConfigs[block.id]) {
    state.metricConfigs[block.id] = defaultMetricConfig(block);
  }
  return state.metricConfigs[block.id];
}

function defaultMetricConfig(block) {
  return {
    aggregation: defaultMetricAggregation(block),
    alias: ""
  };
}

function defaultMetricAggregation(block) {
  if (block.type === "metric" && ["sum", "count", "count_distinct", "avg", "min", "max", "none"].includes(block.aggregation)) {
    return block.aggregation;
  }
  return block.dataType === "number" ? "sum" : "count";
}

function aggregationOptions() {
  return [
    { value: "sum", label: "合计 SUM" },
    { value: "avg", label: "平均 AVG" },
    { value: "count", label: "计数 COUNT" },
    { value: "count_distinct", label: "去重 COUNTD" },
    { value: "max", label: "最大 MAX" },
    { value: "min", label: "最小 MIN" },
    { value: "none", label: "原值" }
  ];
}

function normalizeAggregation(value) {
  const aggregation = String(value || "sum").trim().toLowerCase();
  return aggregationOptions().some((item) => item.value === aggregation) ? aggregation : "sum";
}

function metricDisplayName(block) {
  const config = ensureMetricConfig(block);
  if (config.alias) return config.alias;
  const label = aggregationLabels[normalizeAggregation(config.aggregation)] || "指标";
  return `${label}${block.name}`;
}

function metricDisplayBlock(block) {
  return {
    ...block,
    name: metricDisplayName(block),
    aggregation: ensureMetricConfig(block).aggregation
  };
}

function metricPreviewText(block) {
  return `${metricExpression(block)} AS ${quoteIdentifier(aliasName(metricDisplayName(block)))}`;
}

function filterExpression(block) {
  const config = ensureFilterConfig(block);
  const expression = block.expression || "";
  const operator = config.operator || "=";
  const value = String(config.value || "").trim();
  const value2 = String(config.value2 || "").trim();

  if (!expression) return "";

  if (operator === "raw") {
    return value || (looksLikeCondition(expression) ? expression : "");
  }

  if (looksLikeCondition(expression) && !value && !["is_null", "is_not_null"].includes(operator)) {
    return expression;
  }

  if (operator === "is_null") return `${expression} IS NULL`;
  if (operator === "is_not_null") return `${expression} IS NOT NULL`;
  if (!value) return "";

  if (operator === "contains") {
    return `${expression} LIKE ${sqlLiteral(`%${value}%`)}`;
  }

  if (operator === "in" || operator === "not_in") {
    const values = value.split(/[,，\n]/).map((item) => item.trim()).filter(Boolean);
    if (!values.length) return "";
    return `${expression} ${operator === "not_in" ? "NOT " : ""}IN (${values.map(sqlLiteral).join(", ")})`;
  }

  if (operator === "between") {
    if (!value || !value2) return "";
    return `${expression} BETWEEN ${sqlLiteral(value)} AND ${sqlLiteral(value2)}`;
  }

  if (["=", "!=", ">", ">=", "<", "<="].includes(operator)) {
    return `${expression} ${operator} ${sqlLiteral(value)}`;
  }

  return "";
}

function ensureFilterConfig(block) {
  if (!state.filterConfigs[block.id]) {
    state.filterConfigs[block.id] = defaultFilterConfig(block);
  }
  return state.filterConfigs[block.id];
}

function defaultFilterConfig(block) {
  if (block.type === "filter" && looksLikeCondition(block.expression)) {
    return {
      operator: "raw",
      value: block.expression,
      value2: ""
    };
  }

  return {
    operator: "=",
    value: "",
    value2: ""
  };
}

function filterOperatorOptions() {
  return [
    { value: "=", label: "等于" },
    { value: "!=", label: "不等于" },
    { value: ">", label: "大于" },
    { value: ">=", label: "大于等于" },
    { value: "<", label: "小于" },
    { value: "<=", label: "小于等于" },
    { value: "contains", label: "包含" },
    { value: "in", label: "属于" },
    { value: "not_in", label: "不属于" },
    { value: "between", label: "介于" },
    { value: "is_null", label: "为空" },
    { value: "is_not_null", label: "不为空" },
    { value: "raw", label: "自定义 SQL" }
  ];
}

function filterValuePlaceholder(operator) {
  if (operator === "between") return "开始值";
  if (operator === "in" || operator === "not_in") return "多个值用逗号分隔";
  if (operator === "raw") return "完整 SQL 条件，如 t1.status = 'paid'";
  return "条件值";
}

function filterDisplayText(block) {
  return filterExpression(block) || `${block.name} 未设置`;
}

function ensureParameterConfig(block) {
  if (!state.parameterConfigs[block.id]) {
    state.parameterConfigs[block.id] = defaultParameterConfig(block);
  }
  return state.parameterConfigs[block.id];
}

function defaultParameterConfig(block) {
  return {
    mode: isDateLikeBlock(block) ? "date_between" : "in",
    name: defaultParameterName(block)
  };
}

function parameterModeOptions() {
  return [
    { value: "date_between", label: "日期区间 replace" },
    { value: "in", label: "多选 IN" },
    { value: "equals", label: "单值等于" },
    { value: "between", label: "普通区间" }
  ];
}

function parameterExpression(block) {
  const config = ensureParameterConfig(block);
  const expression = block.expression || "";
  const name = sanitizeParameterName(config.name || defaultParameterName(block));
  const mode = normalizeParameterMode(config.mode);

  if (!expression || !name) return "";

  if (mode === "date_between") {
    return dateParameterExpression(block, name);
  }

  if (mode === "between") {
    return `${expression} BETWEEN '$val{${name}.get(0)}' AND '$val{${name}.get(1)}'`;
  }

  if (mode === "equals") {
    return `${expression} = '$val{${name}}'`;
  }

  return `${expression} IN ('$val{${name}}')`;
}

function dateParameterExpression(block, name) {
  const expression = block.expression || "";
  const format = String(block.storageFormat || lookupFieldProfile(block)?.storageFormat || "").trim();

  if (format === "yyyy-MM-dd") {
    return `${expression} BETWEEN '$val{${name}.get(0)}' AND '$val{${name}.get(1)}'`;
  }

  if (format === "yyyy/MM/dd") {
    return `${expression} BETWEEN replace('$val{${name}.get(0)}', '-', '/') AND replace('$val{${name}.get(1)}', '-', '/')`;
  }

  if (format === "yyyy-MM-dd HH:mm:ss" || format === "iso_datetime") {
    return `${expression} BETWEEN concat('$val{${name}.get(0)}', ' 00:00:00') AND concat('$val{${name}.get(1)}', ' 23:59:59')`;
  }

  if (format === "unix_seconds") {
    return `${expression} BETWEEN '$val{${name}.get(0)}' AND '$val{${name}.get(1)}'`;
  }

  if (format === "unix_milliseconds") {
    return `${expression} BETWEEN '$val{${name}.get(0)}' AND '$val{${name}.get(1)}'`;
  }

  return `${expression} BETWEEN replace('$val{${name}.get(0)}', '-', '') AND replace('$val{${name}.get(1)}', '-', '')`;
}

function lookupFieldProfile(block) {
  if (!block?.tableId || !block?.fieldName) return null;
  const table = state.tables.find((item) => item.id === block.tableId);
  return table?.fields.find((field) => field.name === block.fieldName) || null;
}

function parameterDisplayText(block) {
  return parameterExpression(block) || `${block.name} 未设置`;
}

function ensureHavingConfig(block) {
  if (!state.havingConfigs[block.id]) {
    state.havingConfigs[block.id] = defaultHavingConfig(block);
  }
  return state.havingConfigs[block.id];
}

function defaultHavingConfig(block) {
  return {
    aggregation: defaultMetricAggregation(block),
    operator: ">",
    value: "",
    value2: ""
  };
}

function havingOperatorOptions() {
  return [
    { value: ">", label: "大于" },
    { value: ">=", label: "大于等于" },
    { value: "<", label: "小于" },
    { value: "<=", label: "小于等于" },
    { value: "=", label: "等于" },
    { value: "!=", label: "不等于" },
    { value: "between", label: "介于" },
    { value: "raw", label: "自定义 SQL" }
  ];
}

function normalizeHavingOperator(value) {
  const operator = String(value || ">").trim().toLowerCase();
  return havingOperatorOptions().some((item) => item.value === operator) ? operator : ">";
}

function havingExpression(block) {
  const config = ensureHavingConfig(block);
  const expression = metricExpression(block, config.aggregation);
  const operator = normalizeHavingOperator(config.operator);
  const value = String(config.value || "").trim();
  const value2 = String(config.value2 || "").trim();

  if (!expression) return "";

  if (operator === "raw") {
    return value || "";
  }

  if (operator === "between") {
    if (!value || !value2) return "";
    return `${expression} BETWEEN ${sqlLiteral(value)} AND ${sqlLiteral(value2)}`;
  }

  if (!value) return "";

  if (["=", "!=", ">", ">=", "<", "<="].includes(operator)) {
    return `${expression} ${operator} ${sqlLiteral(value)}`;
  }

  return "";
}

function havingDisplayText(block) {
  return havingExpression(block) || `${block.name} 未设置`;
}

function havingValuePlaceholder(operator) {
  if (operator === "between") return "开始值";
  if (operator === "raw") return "完整 HAVING 条件，如 SUM(t1.amount) > 1000";
  return "聚合后阈值";
}

function defaultParameterName(block) {
  const candidate = block.fieldName || String(block.expression || "").split(".").pop() || block.name;
  return sanitizeParameterName(candidate || block.name);
}

function normalizeParameterMode(value) {
  const mode = String(value || "in").trim().toLowerCase();
  return parameterModeOptions().some((item) => item.value === mode) ? mode : "in";
}

function sanitizeParameterName(value) {
  const cleaned = String(value || "")
    .trim()
    .replace(/^[`"'\[]|[`"'\]]$/g, "")
    .replace(/[^\w.$\u4e00-\u9fa5]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned || "param";
}

function looksLikeCondition(value) {
  return /\s(=|!=|<>|>=|<=|>|<|like|in|between|is\s+null|is\s+not\s+null)\s/i.test(String(value || ""));
}

function sqlLiteral(value) {
  const text = String(value || "").trim();
  if (/^-?\d+(\.\d+)?$/.test(text)) return text;
  if (/^date\s*['"]/i.test(text)) return text;
  if (/^'.*'$/.test(text) || /^".*"$/.test(text)) return text;
  return `'${text.replace(/'/g, "''")}'`;
}

function dimensionExpression(block, dialect = state.sqlDialect) {
  return block.expression || "";
}

function isDateLikeBlock(block) {
  const text = `${block.name || ""} ${block.fieldName || ""} ${block.expression || ""} ${block.dataType || ""} ${block.semanticType || ""} ${block.storageFormat || ""}`.toLowerCase();
  return /(analysis_date|biz_date|\bdt\b|date|day|time|created_at|create_time|pay_time|日期|时间|统计日|分区日)/i.test(text);
}

function isDateLikeDimension(block) {
  return block.type === "dimension" && isDateLikeBlock(block);
}

async function askAssistant() {
  const question = dom.chatInput.value.trim();
  if (!question) {
    flashButton(dom.askAiBtn, "先输入问题");
    return;
  }

  addChatMessage("user", question);
  dom.chatInput.value = "";
  setButtonLoading(dom.askAiBtn, true, "发送中...");

  try {
    const result = await requestJson("/api/ai/chat", {
      method: "POST",
      body: {
        question,
        dashboardId: state.currentDashboardId,
        tables: serializeTables(),
        primaryTableId: state.primaryTableId,
        joins: state.joins,
        blocks: state.blocks,
        shelves: state.shelves,
        metricConfigs: serializeMetricConfigs(),
        filterConfigs: serializeFilterConfigs(),
        parameterConfigs: serializeParameterConfigs(),
        havingConfigs: serializeHavingConfigs(),
        requirementText: dom.requirementInput?.value || "",
        requirementPlan: state.requirementPlan,
        previewMode: state.previewMode,
        sqlDialect: state.sqlDialect,
        selectedBlock: findBlock(state.selectedBlockId),
        sql: currentSqlText(),
        ruleSql: generateSql(),
        aiSql: state.aiSql
      }
    });
    addChatMessage("assistant", result.answer);
    const actionSummary = await applyAssistantActions(result.actions || []);
    if (actionSummary) {
      addChatMessage("assistant", actionSummary);
      recordDashboardContext([{
        role: "assistant",
        kind: "action_summary",
        content: actionSummary,
        actions: result.actions || [],
        sql: generateSql()
      }]).catch((error) => {
        console.warn(`保存 AI 操作上下文失败：${error.message}`);
      });
    } else if (looksLikeWorkspaceMutation(question)) {
      addChatMessage("assistant", "这次没有收到可执行操作，所以我没有修改字段架或 SQL。你可以直接说：把「字段名」放到指标、把「指标名」聚合改成平均、或重写当前 SQL。");
    }
  } catch (error) {
    addChatMessage("assistant", `调用失败：${error.message}`);
  } finally {
    setButtonLoading(dom.askAiBtn, false, "发送");
  }
}

async function generateAiSql() {
  const ruleSql = generateSql();

  if (state.aiSql) {
    state.sqlView = state.sqlView === "ai" ? "rule" : "ai";
    renderSql();
    return;
  }

  setButtonLoading(dom.aiSqlBtn, true, "协同中...");
  try {
    const result = await requestJson("/api/ai/generate-sql", {
      method: "POST",
      body: createSqlGenerationPayload(ruleSql)
    });

    state.aiSql = String(result.sql || ruleSql).trim() || ruleSql;
    state.sqlView = "ai";
    const note = result.notes || "AI 已基于当前字段架和规则 SQL 生成协同 SQL。";
    addChatMessage("assistant", note);
    recordDashboardContext([{
      role: "assistant",
      kind: "ai_sql",
      content: note,
      sql: state.aiSql
    }]).catch((error) => {
      console.warn(`保存 AI SQL 上下文失败：${error.message}`);
    });
    renderSql();
  } catch (error) {
    addChatMessage("assistant", `AI 协同 SQL 失败：${error.message}`);
  } finally {
    setButtonLoading(dom.aiSqlBtn, false, state.aiSql ? "显示规则 SQL" : "AI 协同 SQL");
  }
}

async function reviewCurrentSql() {
  const ruleSql = generateSql();
  const sql = currentSqlText(ruleSql);
  if (!sql.trim()) {
    flashButton(dom.sqlReviewBtn, "暂无 SQL");
    return;
  }

  setButtonLoading(dom.sqlReviewBtn, true, "自检中...");
  try {
    const result = await requestJson("/api/ai/review-sql", {
      method: "POST",
      body: {
        ...createSqlGenerationPayload(ruleSql),
        sql,
        aiSql: state.aiSql,
        sqlView: state.sqlView
      }
    });

    state.sqlReview = normalizeSqlReviewClient(result, sql);
    renderSqlReviewResult(sql);
    addChatMessage("assistant", `SQL 自检完成：${state.sqlReview.summary}`);
    recordDashboardContext([{
      role: "assistant",
      kind: "sql_review",
      content: `SQL 自检：${state.sqlReview.summary}`,
      review: state.sqlReview,
      sql
    }]).catch((error) => {
      console.warn(`保存 SQL 自检上下文失败：${error.message}`);
    });
  } catch (error) {
    addChatMessage("assistant", `SQL 自检失败：${error.message}`);
  } finally {
    setButtonLoading(dom.sqlReviewBtn, false, "SQL 自检");
  }
}

function normalizeSqlReviewClient(result, reviewedSql) {
  const review = result && typeof result === "object" ? result : {};
  const findings = Array.isArray(review.findings) && review.findings.length
    ? review.findings.map((finding) => ({
      level: normalizeReviewLevel(finding.level),
      title: String(finding.title || "检查项"),
      detail: String(finding.detail || ""),
      suggestion: String(finding.suggestion || "")
    }))
    : [{
      level: "info",
      title: "没有返回检查项",
      detail: "自检没有生成明确检查项。",
      suggestion: "可以重新点击 SQL 自检，或在右侧对话里让 AI 解释当前 SQL。"
    }];

  return {
    source: String(review.source || "local"),
    reviewedSql,
    score: Number.isFinite(Number(review.score)) ? Math.max(0, Math.min(100, Math.round(Number(review.score)))) : 70,
    severity: normalizeReviewLevel(review.severity || worstReviewLevel(findings)),
    summary: String(review.summary || "SQL 自检完成。"),
    findings,
    suggestedFixSql: String(review.suggestedFixSql || ""),
    notes: String(review.notes || "")
  };
}

function renderSqlReviewResult(activeSql = currentSqlText()) {
  if (!dom.sqlReviewResult) return;
  const review = state.sqlReview;
  if (!review || review.reviewedSql !== activeSql) {
    dom.sqlReviewResult.hidden = true;
    dom.sqlReviewResult.innerHTML = "";
    return;
  }

  dom.sqlReviewResult.hidden = false;
  dom.sqlReviewResult.className = `sql-review-result ${review.severity}`;
  const sourceLabel = review.source === "openai" ? "AI + 规则自检" : "本地规则自检";
  const findingsHtml = review.findings.map((finding) => `
    <div class="sql-review-finding ${escapeHtml(finding.level)}">
      <div class="sql-review-finding-title">
        <span>${escapeHtml(reviewLevelLabel(finding.level))}</span>
        <strong>${escapeHtml(finding.title)}</strong>
      </div>
      <p>${escapeHtml(finding.detail)}</p>
      <small>${escapeHtml(finding.suggestion)}</small>
    </div>
  `).join("");
  const fixHtml = review.suggestedFixSql
    ? `<details class="sql-review-fix"><summary>建议修正版 SQL</summary><pre>${escapeHtml(review.suggestedFixSql)}</pre></details>`
    : "";

  dom.sqlReviewResult.innerHTML = `
    <div class="sql-review-summary">
      <strong>${escapeHtml(String(review.score))}</strong>
      <div>
        <span>${escapeHtml(sourceLabel)} · ${escapeHtml(reviewLevelLabel(review.severity))}</span>
        <p>${escapeHtml(review.summary)}</p>
      </div>
    </div>
    <div class="sql-review-findings">${findingsHtml}</div>
    ${fixHtml}
    ${review.notes ? `<div class="sql-review-notes">${escapeHtml(review.notes)}</div>` : ""}
  `;
}

function normalizeReviewLevel(value) {
  const level = String(value || "").toLowerCase();
  return ["pass", "info", "warning", "error"].includes(level) ? level : "info";
}

function worstReviewLevel(findings) {
  const order = ["pass", "info", "warning", "error"];
  return findings.reduce((worst, finding) => (
    order.indexOf(finding.level) > order.indexOf(worst) ? finding.level : worst
  ), "pass");
}

function reviewLevelLabel(level) {
  return {
    pass: "通过",
    info: "提示",
    warning: "注意",
    error: "错误"
  }[normalizeReviewLevel(level)] || "提示";
}

function currentSqlText(ruleSql = generateSql()) {
  return state.sqlView === "ai" && state.aiSql ? state.aiSql : ruleSql;
}

function looksLikeWorkspaceMutation(text) {
  return /(修改|改成|调整|设置|新增|添加|删除|移除|放到|拖到|放入|清空|切换|重写|优化|生成|替换|更新).*(字段架|字段|指标|维度|条件|筛选器|聚合条件|sql|SQL|看板|表|关联|join|JOIN)|^(修改|改成|调整|设置|新增|添加|删除|移除|清空|切换|重写|优化|替换|更新)/.test(String(text || ""));
}

function createSqlGenerationPayload(ruleSql = generateSql()) {
  return {
    ruleSql,
    dashboardId: state.currentDashboardId,
    sqlDialect: state.sqlDialect,
    workspace: createKnowledgePayload().workspace,
    tables: serializeTables(),
    primaryTableId: state.primaryTableId,
    joins: state.joins,
    shelves: normalizeClientShelves(state.shelves),
    metricConfigs: serializeMetricConfigs(),
    filterConfigs: serializeFilterConfigs(),
    parameterConfigs: serializeParameterConfigs(),
    havingConfigs: serializeHavingConfigs()
  };
}

async function applyAssistantActions(actions) {
  if (!Array.isArray(actions) || !actions.length) {
    return "";
  }

  const summaries = [];
  let changed = false;
  let pendingAiSql = "";

  for (const action of actions) {
    if (!action || typeof action !== "object") continue;

    if (action.type === "create_block") {
      const block = normalizeAssistantBlock(action.block);
      if (!block) {
        summaries.push("有一个字段块没有足够信息，已跳过");
        continue;
      }
      state.blocks.unshift(block);
      const zone = normalizeAssistantZone(action.placeIn || action.zone || block.type);
      if (zone) addBlockIdToShelf(block.id, zone);
      state.selectedBlockId = block.id;
      summaries.push(zone ? `新增「${block.name}」并放入${zoneLabel(zone)}` : `新增「${block.name}」`);
      changed = true;
    } else if (action.type === "update_block") {
      const target = findBlockByName(action.blockName);
      const patch = normalizeAssistantBlock(action.patch, { keepId: target?.source === "schema" ? undefined : target?.id });
      if (!target || !patch) {
        summaries.push(`未找到可更新的字段块「${action.blockName || "未命名"}」`);
        continue;
      }
      const block = materializeBlockForUpdate(target, patch);
      Object.assign(block, {
        name: patch.name || block.name,
        type: patch.type || block.type,
        expression: patch.expression || block.expression,
        aggregation: patch.aggregation || block.aggregation,
        filters: patch.filters,
        description: patch.description || block.description
      });
      const zone = normalizeAssistantZone(action.placeIn || action.zone);
      if (zone) addBlockIdToShelf(block.id, zone);
      state.selectedBlockId = block.id;
      summaries.push(`更新「${block.name}」`);
      changed = true;
    } else if (action.type === "delete_block") {
      const block = findCustomBlockByName(action.blockName);
      if (!block) {
        summaries.push(`未找到可删除的自定义字段块「${action.blockName || "未命名"}」`);
        continue;
      }
      state.blocks = state.blocks.filter((item) => item.id !== block.id);
      removeBlockIdFromShelves(block.id);
      summaries.push(`删除自定义字段块「${block.name}」`);
      changed = true;
    } else if (action.type === "place_block") {
      const block = findBlockByName(action.blockName);
      const zone = normalizeAssistantZone(action.zone || action.placeIn);
      if (!block || !zone) {
        summaries.push(`未能放置「${action.blockName || "字段"}」`);
        continue;
      }
      addBlockIdToShelf(block.id, zone);
      state.selectedBlockId = block.id;
      summaries.push(`把「${block.name}」放入${zoneLabel(zone)}`);
      changed = true;
    } else if (action.type === "remove_block_from_shelf") {
      const block = findBlockByName(action.blockName);
      const zone = normalizeAssistantZone(action.zone || action.placeIn);
      if (!block || !zone) {
        summaries.push(`未能从字段架移除「${action.blockName || "字段"}」`);
        continue;
      }
      state.shelves[zone] = state.shelves[zone].filter((id) => id !== block.id);
      if (zone === "metrics") delete state.metricConfigs[block.id];
      if (zone === "filters") delete state.filterConfigs[block.id];
      if (zone === "parameters") delete state.parameterConfigs[block.id];
      if (zone === "postFilters") delete state.havingConfigs[block.id];
      summaries.push(`从${zoneLabel(zone)}移除「${block.name}」`);
      changed = true;
    } else if (action.type === "clear_shelf") {
      const zone = normalizeAssistantZone(action.zone || action.placeIn);
      if (!zone) {
        summaries.push("未识别要清空的字段架");
        continue;
      }
      state.shelves[zone] = [];
      if (zone === "metrics") state.metricConfigs = {};
      if (zone === "filters") state.filterConfigs = {};
      if (zone === "parameters") state.parameterConfigs = {};
      if (zone === "postFilters") state.havingConfigs = {};
      summaries.push(`清空${zoneLabel(zone)}`);
      changed = true;
    } else if (action.type === "clear_all_shelves") {
      state.shelves = emptyShelves();
      state.metricConfigs = {};
      state.filterConfigs = {};
      state.parameterConfigs = {};
      state.havingConfigs = {};
      summaries.push("清空全部字段架");
      changed = true;
    } else if (action.type === "set_shelf_blocks") {
      const zone = normalizeAssistantZone(action.zone || action.placeIn);
      const names = Array.isArray(action.blockNames) ? action.blockNames : [];
      if (!zone || !names.length) {
        summaries.push("字段架批量配置缺少区域或字段名");
        continue;
      }
      if (action.mode === "replace") {
        clearShelfZoneConfig(zone);
        state.shelves[zone] = [];
      }
      const placed = [];
      names.forEach((name) => {
        const block = findBlockByName(name);
        if (!block) return;
        addBlockIdToShelf(block.id, zone);
        placed.push(block.name);
      });
      if (!placed.length) {
        summaries.push(`没有找到可放入${zoneLabel(zone)}的字段`);
        continue;
      }
      summaries.push(`${action.mode === "replace" ? "重设" : "追加"}${zoneLabel(zone)}：${placed.join("、")}`);
      changed = true;
    } else if (action.type === "set_primary_table") {
      const table = findTable(action.tableId) || findTableByName(action.tableName);
      if (!table) {
        summaries.push(`未找到主表「${action.tableName || ""}」`);
        continue;
      }
      state.primaryTableId = table.id;
      summaries.push(`设置主表为「${table.name}」`);
      changed = true;
    } else if (action.type === "create_table") {
      const table = normalizeAssistantTable(action.table);
      if (!table) {
        summaries.push("建表信息不完整，已跳过");
        continue;
      }
      state.tables.push(table);
      if (!state.primaryTableId) state.primaryTableId = table.id;
      summaries.push(`新增表「${table.name}」`);
      changed = true;
    } else if (action.type === "update_table") {
      const table = findTable(action.tableId) || findTableByName(action.tableName);
      const patch = normalizeAssistantTable(action.table);
      if (!table || !patch) {
        summaries.push(`未找到可更新表「${action.tableName || ""}」`);
        continue;
      }
      table.name = patch.name || table.name;
      table.alias = normalizeAlias(patch.alias || table.alias, table);
      if (patch.fields.length) table.fields = patch.fields;
      summaries.push(`更新表「${table.name}」`);
      changed = true;
    } else if (action.type === "delete_table") {
      const table = findTable(action.tableId) || findTableByName(action.tableName);
      if (!table) {
        summaries.push(`未找到可删除表「${action.tableName || ""}」`);
        continue;
      }
      state.tables = state.tables.filter((item) => item.id !== table.id);
      state.joins = state.joins.filter((join) => join.leftTableId !== table.id && join.rightTableId !== table.id);
      if (state.primaryTableId === table.id) state.primaryTableId = state.tables[0]?.id || "";
      summaries.push(`删除表「${table.name}」`);
      changed = true;
    } else if (action.type === "add_table_field") {
      const table = findTable(action.tableId) || findTableByName(action.tableName);
      const field = normalizeAssistantField(action.field);
      if (!table || !field) {
        summaries.push("新增表字段信息不完整，已跳过");
        continue;
      }
      const old = table.fields.find((item) => item.name === field.name);
      if (old) {
        Object.assign(old, field);
        summaries.push(`更新「${table.name}.${field.name}」`);
      } else {
        table.fields.push(field);
        summaries.push(`新增「${table.name}.${field.name}」`);
      }
      changed = true;
    } else if (action.type === "update_table_field") {
      const table = findTable(action.tableId) || findTableByName(action.tableName);
      const field = normalizeAssistantField(action.field);
      const fieldName = String(action.fieldName || field?.name || "").trim();
      const old = table?.fields.find((item) => item.name === fieldName);
      if (!table || !field || !old) {
        summaries.push(`未找到可更新字段「${action.fieldName || ""}」`);
        continue;
      }
      Object.assign(old, field);
      summaries.push(`更新「${table.name}.${old.name}」`);
      changed = true;
    } else if (action.type === "delete_table_field") {
      const table = findTable(action.tableId) || findTableByName(action.tableName);
      const fieldName = String(action.fieldName || action.field?.name || "").trim();
      if (!table || !fieldName) {
        summaries.push(`未找到可删除字段「${fieldName || ""}」`);
        continue;
      }
      const before = table.fields.length;
      table.fields = table.fields.filter((field) => field.name !== fieldName);
      removeBlockIdFromShelves(fieldBlockId(table.id, fieldName));
      summaries.push(table.fields.length < before ? `删除「${table.name}.${fieldName}」` : `未找到字段「${table.name}.${fieldName}」`);
      changed = table.fields.length < before || changed;
    } else if (action.type === "add_join") {
      if (addAssistantJoin(action.join)) {
        summaries.push("新增一条表关联");
        changed = true;
      } else {
        summaries.push("关联信息不完整，已跳过");
      }
    } else if (action.type === "update_join") {
      const index = state.joins.findIndex((join) => join.id === action.joinId);
      const join = normalizeAssistantJoinClient({ ...action.join, id: action.joinId });
      if (index < 0 || !join) {
        summaries.push("未能更新表关联");
        continue;
      }
      state.joins[index] = join;
      summaries.push("更新一条表关联");
      changed = true;
    } else if (action.type === "infer_joins") {
      const before = state.joins.length;
      inferJoins();
      const added = state.joins.length - before;
      summaries.push(added ? `自动推断 ${added} 条关联` : "没有找到可自动推断的关联");
    } else if (action.type === "remove_join") {
      const before = state.joins.length;
      state.joins = state.joins.filter((join) => join.id !== action.joinId);
      summaries.push(state.joins.length < before ? "删除一条表关联" : "未找到要删除的表关联");
      changed = state.joins.length < before || changed;
    } else if (action.type === "clear_joins") {
      state.joins = [];
      summaries.push("清空全部表关联");
      changed = true;
    } else if (action.type === "set_sql_dialect") {
      state.sqlDialect = normalizeSqlDialect(action.dialect);
      summaries.push(`切换 SQL 版本为 ${sqlDialects[state.sqlDialect].label}`);
      changed = true;
    } else if (action.type === "set_metric_config") {
      const block = findBlockByName(action.blockName);
      if (!block) {
        summaries.push(`未找到指标「${action.blockName || ""}」`);
        continue;
      }
      addBlockIdToShelf(block.id, "metrics");
      const config = ensureMetricConfig(block);
      config.aggregation = normalizeAggregation(action.aggregation || config.aggregation);
      if (typeof action.alias === "string") config.alias = action.alias.trim();
      state.selectedBlockId = block.id;
      summaries.push(`更新指标「${metricDisplayName(block)}」配置`);
      changed = true;
    } else if (action.type === "set_filter_config") {
      const block = findBlockByName(action.blockName);
      if (!block) {
        summaries.push(`未找到条件字段「${action.blockName || ""}」`);
        continue;
      }
      addBlockIdToShelf(block.id, "filters");
      state.filterConfigs[block.id] = {
        operator: normalizeFilterOperator(action.operator),
        value: String(action.value || ""),
        value2: String(action.value2 || "")
      };
      state.selectedBlockId = block.id;
      summaries.push(`更新条件「${block.name}」`);
      changed = true;
    } else if (action.type === "set_parameter_config") {
      const block = findBlockByName(action.blockName);
      if (!block) {
        summaries.push(`未找到筛选器字段「${action.blockName || ""}」`);
        continue;
      }
      addBlockIdToShelf(block.id, "parameters");
      state.parameterConfigs[block.id] = {
        mode: normalizeParameterMode(action.parameterMode),
        name: sanitizeParameterName(action.parameterName || defaultParameterName(block))
      };
      state.selectedBlockId = block.id;
      summaries.push(`更新筛选器「${block.name}」`);
      changed = true;
    } else if (action.type === "set_having_config") {
      const block = findBlockByName(action.blockName);
      if (!block) {
        summaries.push(`未找到聚合条件字段「${action.blockName || ""}」`);
        continue;
      }
      addBlockIdToShelf(block.id, "postFilters");
      state.havingConfigs[block.id] = {
        aggregation: normalizeAggregation(action.aggregation),
        operator: normalizeHavingOperator(action.operator),
        value: String(action.value || ""),
        value2: String(action.value2 || "")
      };
      state.selectedBlockId = block.id;
      summaries.push(`更新聚合条件「${block.name}」`);
      changed = true;
    } else if (action.type === "set_ai_sql") {
      const sql = String(action.sql || "").trim();
      if (!sql) {
        summaries.push("AI SQL 为空，已跳过");
        continue;
      }
      pendingAiSql = sql;
      summaries.push("更新 SQL 预览为 AI 改写版本");
    } else if (action.type === "clear_ai_sql") {
      state.aiSql = "";
      state.sqlView = "rule";
      summaries.push("清除 AI SQL，恢复规则 SQL");
      changed = true;
    } else if (action.type === "generate_ai_sql") {
      await generateAiSql();
      summaries.push("触发 AI 协同 SQL");
    } else if (action.type === "set_requirement_text") {
      dom.requirementInput.value = String(action.requirementText || "");
      state.requirementPlan = null;
      renderRequirementPlan();
      summaries.push("更新需求文本");
      changed = true;
    } else if (action.type === "set_requirement_plan") {
      const plan = parseAssistantRequirementPlan(action.requirementPlanJson);
      if (!plan) {
        summaries.push("需求拆解方案格式无效，已跳过");
        continue;
      }
      state.requirementPlan = plan;
      renderRequirementPlan();
      summaries.push("更新需求拆解方案");
      changed = true;
    } else if (action.type === "apply_requirement_plan") {
      if (!state.requirementPlan?.suggestions?.length || state.requirementPlan.needsConfirmation) {
        summaries.push("当前没有可直接应用的需求拆解方案");
        continue;
      }
      applyRequirementPlan();
      summaries.push("应用当前需求拆解到字段架");
      changed = true;
    } else if (action.type === "clear_requirement_plan") {
      state.requirementPlan = null;
      renderRequirementPlan();
      summaries.push("清除需求拆解方案");
      changed = true;
    } else if (action.type === "set_preview_mode") {
      state.previewMode = action.previewMode === "table" ? "table" : "auto";
      summaries.push(`切换预览模式为${state.previewMode === "table" ? "交叉表" : "自动"}`);
      changed = true;
    } else if (action.type === "save_workspace") {
      await saveKnowledgeBase("ai");
      summaries.push("保存当前看板");
    } else if (action.type === "clear_workspace") {
      clearWorkspaceState();
      summaries.push("清空当前工作区");
      changed = true;
    }
  }

  if (changed) {
    render();
    switchTab("blocks");
  }
  if (pendingAiSql) {
    lastSqlPayloadSnapshot = JSON.stringify(createSqlGenerationPayload(generateSql()));
    state.aiSql = pendingAiSql;
    state.sqlView = "ai";
    renderSql();
  }

  return summaries.length ? `已执行：${summaries.join("；")}。` : "";
}

function clearShelfZoneConfig(zone) {
  if (zone === "metrics") state.metricConfigs = {};
  if (zone === "filters") state.filterConfigs = {};
  if (zone === "parameters") state.parameterConfigs = {};
  if (zone === "postFilters") state.havingConfigs = {};
}

function parseAssistantRequirementPlan(value) {
  try {
    const parsed = JSON.parse(String(value || ""));
    return normalizeRequirementPlanClient(parsed);
  } catch {
    return null;
  }
}

function clearWorkspaceState() {
  state.tables = [];
  state.primaryTableId = "";
  state.joins = [];
  state.blocks = [];
  state.shelves = emptyShelves();
  state.metricConfigs = {};
  state.filterConfigs = {};
  state.parameterConfigs = {};
  state.havingConfigs = {};
  state.previewMode = "auto";
  state.selectedBlockId = null;
  state.aiSql = "";
  state.sqlView = "rule";
  state.requirementPlan = null;
  state.sampleProfiler = { tableId: "", profiles: [] };
  if (dom.requirementInput) dom.requirementInput.value = "";
  if (dom.sampleDataInput) dom.sampleDataInput.value = "";
  renderRequirementPlan();
}

function materializeBlockForUpdate(target, patch) {
  if (target.source !== "schema") {
    return target;
  }

  const custom = {
    ...target,
    ...patch,
    id: `assistant_${crypto.randomUUID()}`,
    source: "assistant",
    description: patch.description || `基于底表字段「${target.name}」由 AI 修改。`
  };
  state.blocks.unshift(custom);
  replaceShelfBlockId(target.id, custom.id);
  copyBlockConfigs(target.id, custom.id);
  return custom;
}

function replaceShelfBlockId(oldId, newId) {
  Object.keys(state.shelves).forEach((zone) => {
    state.shelves[zone] = state.shelves[zone].map((id) => id === oldId ? newId : id);
  });
}

function copyBlockConfigs(oldId, newId) {
  if (state.metricConfigs[oldId]) {
    state.metricConfigs[newId] = { ...state.metricConfigs[oldId] };
    delete state.metricConfigs[oldId];
  }
  if (state.filterConfigs[oldId]) {
    state.filterConfigs[newId] = { ...state.filterConfigs[oldId] };
    delete state.filterConfigs[oldId];
  }
  if (state.parameterConfigs[oldId]) {
    state.parameterConfigs[newId] = { ...state.parameterConfigs[oldId] };
    delete state.parameterConfigs[oldId];
  }
  if (state.havingConfigs[oldId]) {
    state.havingConfigs[newId] = { ...state.havingConfigs[oldId] };
    delete state.havingConfigs[oldId];
  }
}

function normalizeAssistantBlock(block, options = {}) {
  if (!block || typeof block !== "object") return null;
  const name = String(block.name || "").trim();
  const expression = String(block.expression || "").trim();
  if (!name || !expression) return null;

  const type = ["dimension", "metric", "filter", "calculation"].includes(block.type) ? block.type : "calculation";
  const aggregation = ["none", "sum", "count", "count_distinct", "avg", "min", "max"].includes(block.aggregation)
    ? block.aggregation
    : type === "metric" ? "sum" : "none";

  return {
    id: options.keepId || block.id || `assistant_${crypto.randomUUID()}`,
    name,
    type,
    expression,
    aggregation,
    filters: Array.isArray(block.filters) ? block.filters.map(String).filter(Boolean) : [],
    description: String(block.description || "AI 自动新增字段块").trim()
  };
}

function normalizeAssistantZone(value) {
  const text = String(value || "").toLowerCase();
  if (["dimensions", "dimension", "row", "rows", "维度"].includes(text)) return "dimensions";
  if (["metrics", "metric", "value", "values", "measure", "measures", "指标"].includes(text)) return "metrics";
  if (["filters", "filter", "where", "condition", "conditions", "条件", "固定条件", "过滤"].includes(text)) return "filters";
  if (["parameters", "parameter", "params", "param", "筛选", "筛选器", "参数", "占位符", "$val"].includes(text) || text.includes("$val")) return "parameters";
  if (["postfilters", "post_filters", "having", "聚合条件", "指标条件", "聚合后条件", "度量条件"].includes(text)) return "postFilters";
  return "";
}

function zoneLabel(zone) {
  return {
    dimensions: "维度",
    metrics: "指标",
    filters: "条件",
    parameters: "筛选器",
    postFilters: "聚合条件"
  }[zone] || "字段架";
}

function addBlockIdToShelf(id, zone) {
  if (!state.shelves[zone]) return;
  if (!state.shelves[zone].includes(id)) {
    state.shelves[zone].push(id);
  }
  if (zone === "metrics") {
    const block = findBlock(id);
    if (block) ensureMetricConfig(block);
  } else if (zone === "filters") {
    const block = findBlock(id);
    if (block) ensureFilterConfig(block);
  } else if (zone === "parameters") {
    const block = findBlock(id);
    if (block) ensureParameterConfig(block);
  } else if (zone === "postFilters") {
    const block = findBlock(id);
    if (block) ensureHavingConfig(block);
  }
}

function removeBlockIdFromShelves(id) {
  Object.keys(state.shelves).forEach((zone) => {
    state.shelves[zone] = state.shelves[zone].filter((blockId) => blockId !== id);
  });
  delete state.metricConfigs[id];
  delete state.filterConfigs[id];
  delete state.parameterConfigs[id];
  delete state.havingConfigs[id];
}

function normalizeAssistantTable(table) {
  if (!table || typeof table !== "object") return null;
  const name = String(table.name || "").trim();
  if (!name) return null;
  const fallbackAlias = nextAlias();
  const alias = normalizeAlias(table.alias || fallbackAlias, { alias: fallbackAlias });
  return {
    id: table.id || `table_${crypto.randomUUID()}`,
    name,
    alias,
    fields: Array.isArray(table.fields)
      ? table.fields.map(normalizeAssistantField).filter(Boolean)
      : []
  };
}

function normalizeAssistantField(field) {
  if (!field || typeof field !== "object") return null;
  const name = String(field.name || "").trim();
  if (!name) return null;
  return {
    name,
    type: schemaTypes.includes(field.type) ? field.type : "string",
    note: String(field.note || "").trim()
  };
}

function findBlockByName(value) {
  const target = String(value || "").trim().toLowerCase();
  if (!target) return null;
  const blocks = getAvailableBlocks();
  const normalizedTarget = normalizeBlockSearch(target);
  const targetTokens = target
    .split(/[\/\\|、,，;；\s]+/)
    .map(normalizeBlockSearch)
    .filter(Boolean);
  return blocks.find((block) => block.id.toLowerCase() === target || block.name.toLowerCase() === target) ||
    blocks.find((block) => block.name.toLowerCase().includes(target)) ||
    blocks.find((block) => {
      const haystack = normalizeBlockSearch([
      block.name,
      block.expression,
      block.description,
      block.fieldName,
      block.note,
      block.dataType,
      block.semanticType
      ].join(" "));
      return haystack.includes(normalizedTarget) ||
        (targetTokens.length > 0 && targetTokens.every((token) => haystack.includes(token)));
    });
}

function findCustomBlockByName(value) {
  const target = String(value || "").trim().toLowerCase();
  if (!target) return null;
  return state.blocks.find((block) => block.id.toLowerCase() === target || block.name.toLowerCase() === target) ||
    state.blocks.find((block) => block.name.toLowerCase().includes(target));
}

function findTableByName(value) {
  const target = String(value || "").trim().toLowerCase();
  if (!target) return null;
  return state.tables.find((table) =>
    table.name.toLowerCase() === target ||
    table.alias.toLowerCase() === target ||
    table.id.toLowerCase() === target
  ) || state.tables.find((table) => table.name.toLowerCase().includes(target));
}

function addAssistantJoin(join) {
  const normalized = normalizeAssistantJoinClient(join);
  if (!normalized) return false;
  const duplicate = state.joins.some((item) =>
    item.id !== normalized.id &&
    item.leftTableId === normalized.leftTableId &&
    item.rightTableId === normalized.rightTableId &&
    item.leftField === normalized.leftField &&
    item.rightField === normalized.rightField
  );
  if (duplicate) return false;
  state.joins.push(normalized);
  return true;
}

function normalizeAssistantJoinClient(join) {
  if (!join || typeof join !== "object") return null;
  const leftTable = findTable(join.leftTableId) || findTableByName(join.leftTable || join.leftTableName);
  const rightTable = findTable(join.rightTableId) || findTableByName(join.rightTable || join.rightTableName);
  const leftField = String(join.leftField || "").trim();
  const rightField = String(join.rightField || "").trim();
  if (!leftTable || !rightTable || !leftField || !rightField) return null;
  if (!fieldExists(leftTable.id, leftField) || !fieldExists(rightTable.id, rightField)) return null;

  const type = joinTypes.includes(join.type) ? join.type : "LEFT JOIN";
  return {
    id: join.id || `join_${crypto.randomUUID()}`,
    type,
    leftTableId: leftTable.id,
    leftField,
    rightTableId: rightTable.id,
    rightField
  };
}

function getAvailableBlocks() {
  return [...schemaFieldBlocks(), ...state.blocks];
}

function schemaFieldBlocks() {
  const fields = flattenFields();
  const nameCounts = fields.reduce((map, field) => {
    map.set(field.name, (map.get(field.name) || 0) + 1);
    return map;
  }, new Map());

  return fields.map((field) => {
    const type = field.type === "number" ? "metric" : "dimension";
    const displayName = nameCounts.get(field.name) > 1 ? `${field.table.name}.${field.name}` : field.name;
    return {
      id: fieldBlockId(field.table.id, field.name),
      source: "schema",
      name: displayName,
      type,
      expression: `${field.table.alias}.${quoteIdentifier(field.name)}`,
      aggregation: type === "metric" ? "sum" : "none",
      filters: [],
      description: `${field.table.name}.${field.name}${field.note ? ` · ${field.note}` : ""}`,
      dataType: field.type,
      tableId: field.table.id,
      fieldName: field.name,
      note: field.note || "",
      semanticType: field.semanticType || "",
      storageFormat: field.storageFormat || "",
      profileConfidence: field.profileConfidence || 0,
      sampleValues: field.sampleValues || [],
      profileNote: field.profileNote || ""
    };
  });
}

function flattenFields() {
  return state.tables.flatMap((table) =>
    table.fields
      .filter((field) => field.name)
      .map((field) => ({ table, ...field }))
  );
}

function inferRequiredTableIds(blocks) {
  const aliases = new Map(state.tables.map((table) => [table.alias, table.id]));
  const ids = new Set([state.primaryTableId || state.tables[0]?.id].filter(Boolean));

  blocks.forEach((block) => {
    if (block.tableId) {
      ids.add(block.tableId);
    }
    const tokens = String(block.expression || "").match(/\b[a-zA-Z_][\w$]*\./g) || [];
    tokens.forEach((token) => {
      const alias = token.slice(0, -1);
      if (aliases.has(alias)) {
        ids.add(aliases.get(alias));
      }
    });
  });

  return ids;
}

function emptyShelves() {
  return {
    dimensions: [],
    metrics: [],
    filters: [],
    parameters: [],
    postFilters: []
  };
}

function normalizeSqlDialect(value) {
  const text = String(value || "").trim().toLowerCase();
  if (["doris", "apache doris"].includes(text)) return "doris";
  return "adb";
}

function normalizeClientShelves(shelves) {
  const dimensions = [
    ...(Array.isArray(shelves?.dimensions) ? shelves.dimensions : []),
    ...(Array.isArray(shelves?.rows) ? shelves.rows : []),
    ...(Array.isArray(shelves?.columns) ? shelves.columns : [])
  ];

  return {
    dimensions: dedupe(dimensions.map(String)),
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

function serializeMetricConfigs() {
  const metricIds = new Set(state.shelves.metrics);
  return Object.fromEntries(Object.entries(state.metricConfigs)
    .filter(([id]) => metricIds.has(id))
    .map(([id, config]) => [
      id,
      {
        aggregation: normalizeAggregation(config.aggregation),
        alias: String(config.alias || "").trim()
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

function serializeFilterConfigs() {
  const filterIds = new Set(state.shelves.filters);
  return Object.fromEntries(Object.entries(state.filterConfigs)
    .filter(([id]) => filterIds.has(id))
    .map(([id, config]) => [
      id,
      {
        operator: normalizeFilterOperator(config.operator),
        value: String(config.value || ""),
        value2: String(config.value2 || "")
      }
    ]));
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

function serializeParameterConfigs() {
  const parameterIds = new Set(state.shelves.parameters);
  return Object.fromEntries(Object.entries(state.parameterConfigs)
    .filter(([id]) => parameterIds.has(id))
    .map(([id, config]) => [
      id,
      {
        mode: normalizeParameterMode(config.mode),
        name: sanitizeParameterName(config.name || id)
      }
    ]));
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

function serializeHavingConfigs() {
  const havingIds = new Set(state.shelves.postFilters);
  return Object.fromEntries(Object.entries(state.havingConfigs)
    .filter(([id]) => havingIds.has(id))
    .map(([id, config]) => [
      id,
      {
        aggregation: normalizeAggregation(config.aggregation),
        operator: normalizeHavingOperator(config.operator),
        value: String(config.value || ""),
        value2: String(config.value2 || "")
      }
    ]));
}

function normalizeFilterOperator(value) {
  const operator = String(value || "=").trim().toLowerCase();
  return filterOperatorOptions().some((item) => item.value === operator) ? operator : "=";
}

function serializeTables() {
  return state.tables.map((table) => ({
    id: table.id,
    name: table.name,
    alias: table.alias,
    fields: table.fields.filter((field) => field.name)
  }));
}

function addChatMessage(role, message, options = {}) {
  const node = document.createElement("div");
  node.className = `chat-message ${role}`;
  node.textContent = message;
  dom.chatLog.appendChild(node);
  dom.chatLog.scrollTop = dom.chatLog.scrollHeight;
}

async function recordDashboardContext(entries) {
  if (!state.currentDashboardId || !Array.isArray(entries) || !entries.length) return null;
  return requestJson(`/api/dashboards/${encodeURIComponent(state.currentDashboardId)}/ai-context`, {
    method: "POST",
    body: { entries }
  });
}

async function copySql() {
  const sql = currentSqlText();
  try {
    await navigator.clipboard.writeText(sql);
    flashButton(dom.copySqlBtn, "已复制");
  } catch {
    flashButton(dom.copySqlBtn, "复制失败");
  }
}

function switchTab(name) {
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.tab === name);
  });
  document.querySelectorAll(".tab-page").forEach((page) => {
    page.classList.toggle("active", page.id === `${name}Page`);
  });
}

function tableSelect(value, onChange) {
  const select = document.createElement("select");
  state.tables.forEach((table) => {
    const option = document.createElement("option");
    option.value = table.id;
    option.textContent = table.alias ? `${table.name} (${table.alias})` : table.name;
    option.selected = table.id === value;
    select.appendChild(option);
  });
  select.addEventListener("change", () => onChange(select.value));
  return select;
}

function fieldSelect(tableId, value, onChange) {
  const select = document.createElement("select");
  const table = findTable(tableId);
  const fields = table?.fields.filter((field) => field.name) || [];

  if (!fields.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "无字段";
    select.appendChild(option);
  }

  fields.forEach((field) => {
    const option = document.createElement("option");
    option.value = field.name;
    option.textContent = field.name;
    option.selected = field.name === value;
    select.appendChild(option);
  });

  select.addEventListener("change", () => onChange(select.value));
  return select;
}

function findJoinFieldPair(leftTable, rightTable) {
  const leftFields = leftTable.fields.map((field) => field.name).filter(Boolean);
  const rightFields = rightTable.fields.map((field) => field.name).filter(Boolean);
  const leftSet = new Set(leftFields);
  const exact = rightFields.find((name) => leftSet.has(name) && /(^id$|_id$)/i.test(name));
  if (exact) return { left: exact, right: exact };

  const leftBase = tableBaseName(leftTable.name);
  const rightBase = tableBaseName(rightTable.name);

  const leftToRight = leftFields.find((name) => name.toLowerCase() === `${rightBase}_id`);
  if (leftToRight && rightFields.includes("id")) return { left: leftToRight, right: "id" };

  const rightToLeft = rightFields.find((name) => name.toLowerCase() === `${leftBase}_id`);
  if (rightToLeft && leftFields.includes("id")) return { left: "id", right: rightToLeft };

  const anyExact = rightFields.find((name) => leftSet.has(name));
  return anyExact ? { left: anyExact, right: anyExact } : null;
}

function isCompleteJoin(join) {
  return join.leftTableId && join.rightTableId && join.leftField && join.rightField;
}

function joinCondition(join) {
  const left = findTable(join.leftTableId);
  const right = findTable(join.rightTableId);
  return `${left.alias}.${quoteIdentifier(join.leftField)} = ${right.alias}.${quoteIdentifier(join.rightField)}`;
}

function firstFieldName(tableId) {
  return findTable(tableId)?.fields.find((field) => field.name)?.name || "";
}

function findTable(id) {
  return state.tables.find((table) => table.id === id);
}

function getPrimaryTable() {
  return findTable(state.primaryTableId) || state.tables[0] || null;
}

function pruneModel() {
  state.tables = state.tables.filter((table) => table.name);
  state.tables.forEach((table, index) => {
    table.alias = normalizeAlias(table.alias || `t${index + 1}`, table);
    table.fields = table.fields.filter((field) => field.name || field.type);
  });

  const tableIds = new Set(state.tables.map((table) => table.id));
  state.joins = state.joins.filter((join) => tableIds.has(join.leftTableId) && tableIds.has(join.rightTableId));
  state.joins.forEach((join) => {
    if (!fieldExists(join.leftTableId, join.leftField)) join.leftField = firstFieldName(join.leftTableId);
    if (!fieldExists(join.rightTableId, join.rightField)) join.rightField = firstFieldName(join.rightTableId);
  });

  removeMissingShelfBlocks();
}

function removeMissingShelfBlocks() {
  const ids = new Set(getAvailableBlocks().map((block) => block.id));
  Object.keys(state.shelves).forEach((zone) => {
    state.shelves[zone] = state.shelves[zone].filter((id) => ids.has(id));
  });
  Object.keys(state.metricConfigs).forEach((id) => {
    if (!ids.has(id) || !state.shelves.metrics.includes(id)) {
      delete state.metricConfigs[id];
    }
  });
  Object.keys(state.filterConfigs).forEach((id) => {
    if (!ids.has(id) || !state.shelves.filters.includes(id)) {
      delete state.filterConfigs[id];
    }
  });
  Object.keys(state.parameterConfigs).forEach((id) => {
    if (!ids.has(id) || !state.shelves.parameters.includes(id)) {
      delete state.parameterConfigs[id];
    }
  });
  Object.keys(state.havingConfigs).forEach((id) => {
    if (!ids.has(id) || !state.shelves.postFilters.includes(id)) {
      delete state.havingConfigs[id];
    }
  });
  if (state.selectedBlockId && !ids.has(state.selectedBlockId)) {
    state.selectedBlockId = null;
  }
}

function fieldExists(tableId, fieldName) {
  const table = findTable(tableId);
  return Boolean(table?.fields.some((field) => field.name === fieldName));
}

function fieldBlockId(tableId, fieldName) {
  return `field:${tableId}:${fieldName}`;
}

function nextAlias() {
  let index = state.tables.length + 1;
  const used = new Set(state.tables.map((table) => table.alias));
  while (used.has(`t${index}`)) index += 1;
  return `t${index}`;
}

function normalizeAlias(value, table) {
  const fallback = table.alias || "t";
  const cleaned = String(value || fallback).replace(/[^\w$]/g, "");
  return /^[a-zA-Z_]/.test(cleaned) ? cleaned : fallback;
}

function describeBlockExpression(block) {
  if (block.type === "metric" && block.aggregation && block.aggregation !== "none") {
    return `${block.aggregation}(${block.expression})`;
  }
  return block.expression || "未设置表达式";
}

function zoneMap() {
  return {
    dimensions: dom.dimensionsZone,
    metrics: dom.metricsZone,
    filters: dom.filtersZone,
    parameters: dom.parametersZone,
    postFilters: dom.postFiltersZone
  };
}

function findBlock(id) {
  return getAvailableBlocks().find((block) => block.id === id);
}

function emptyState(text) {
  const node = document.createElement("div");
  node.className = "empty-state";
  node.textContent = text;
  return node;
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
    if (char === "'" || char === '"') {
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
    if (char === "'" || char === '"') {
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
    } else if (char === '"' || char === "'") {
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

function tableBaseName(name) {
  return String(name || "")
    .toLowerCase()
    .split(".")
    .pop()
    .replace(/^(ods|dwd|dim|fact|ads|tmp)_/, "")
    .replace(/s$/, "");
}

function aliasName(name) {
  return String(name || "field")
    .trim()
    .replace(/\s+/g, "_")
    .replace(/[^\w\u4e00-\u9fa5]/g, "_");
}

function quoteIdentifier(identifier) {
  const text = String(identifier || "field").trim();
  if (/^[a-zA-Z_][\w$]*$/.test(text)) {
    return text;
  }
  return `\`${text.replace(/`/g, "``")}\``;
}

function quoteTableName(tableName) {
  const text = String(tableName || "table").trim();
  if (/^[a-zA-Z_][\w$]*(\.[a-zA-Z_][\w$]*)*$/.test(text)) {
    return text;
  }
  return text.split(".").map(quoteIdentifier).join(".");
}

function dedupe(values) {
  return [...new Set(values)];
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    method: options.method || "GET",
    headers: {
      "Content-Type": "application/json"
    },
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `请求失败：${response.status}`);
  }
  return data;
}

function setButtonLoading(button, loading, text) {
  if (!button) return;
  button.disabled = loading;
  button.textContent = text;
}

function flashButton(button, text) {
  if (!button) return;
  const old = button.textContent;
  button.textContent = text;
  setTimeout(() => {
    button.textContent = old;
  }, 1100);
}

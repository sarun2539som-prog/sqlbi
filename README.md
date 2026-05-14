# SQL BI Assistant

一个本地优先的 BI 需求到 SQL 工作台。它面向数据分析团队，用来把业务方的看板需求拆成可确认的分析方案，再通过字段架配置、交叉表预览、规则 SQL 和 AI 协同 SQL，生成一份可以由分析师审核并运行的 SQL 草稿。

这个项目不是为了让业务方直接写 SQL，而是为了减少需求澄清、字段匹配、口径确认和 SQL 初稿编写中的重复工作。

## 项目定位

在真实的数据分析流程里，提需方往往只知道自己想看什么，不一定知道该用哪张表、哪个字段、哪种聚合口径。SQL BI Assistant 尝试把流程拆成几个可控步骤：

1. 维护底表知识库。
2. 输入原始业务需求。
3. 让 AI 拆解维度、指标、筛选器、聚合条件和待确认问题。
4. 在字段架中手动校正配置。
5. 预览交叉表结构。
6. 生成规则 SQL 或 AI 协同 SQL。
7. 对 SQL 做结构自检。
8. 保存每个看板项目的上下文。

## 工作流

```mermaid
flowchart LR
  A["业务需求文本"] --> B["AI 需求拆解"]
  B --> C["字段匹配与待确认问题"]
  C --> D["字段架配置"]
  D --> E["交叉表预览"]
  E --> F["规则 SQL"]
  F --> G["AI 协同 SQL"]
  G --> H["SQL 自检"]
  H --> I["分析师审核并运行"]

  J["底表知识库"] --> B
  J --> C
  J --> D
```

## 功能亮点

| 模块 | 能力 |
| --- | --- |
| 看板项目管理 | 新建、保存、切换、删除看板，每个看板独立保存草稿和 AI 上下文 |
| 底表知识库 | 支持解析 DDL、字段清单、CSV 表头和非标准字段说明 |
| 字段取样画像 | 生成少量取数 SQL，手动粘贴样例后沉淀字段格式 |
| 需求拆解 | 将原始需求拆成维度、指标、筛选器、条件、HAVING 和待确认问题 |
| 字段架配置 | 拖拽字段到维度、指标、固定条件、筛选器、聚合条件 |
| 多表关联 | 支持维护主表、JOIN 和字段来源 |
| SQL 生成 | 本地规则 SQL 负责稳定结构，AI SQL 负责复杂口径协同 |
| SQL 自检 | 检查 GROUP BY、指标聚合、JOIN、筛选器占位符、方言和 LIMIT 风险 |
| 方言切换 | 支持 ADB 和 Doris 两种 SQL 风格 |

## 设计原则

- 不内置真实业务表和字段。
- 不在没有字段依据时编造物理字段。
- 默认不自动追加 `LIMIT` 到正式看板 SQL。
- 默认保持底表、字段和日期格式原样，除非用户明确要求转换。
- AI 可以辅助生成和修改，但关键配置仍然可人工校正。
- 所有看板草稿保存在本地，便于私有化使用。

## 快速开始

需要 Node.js 18 或更高版本。

```powershell
node server.js
```

然后打开：

```text
http://localhost:4173/
```

Windows 用户也可以双击：

```text
start-server.bat
```

如果希望自动启动服务并打开浏览器，可以双击：

```text
一键启动SQLBI.bat
```

## 配置 OpenAI

复制 `.env.example` 为 `.env`：

```text
OPENAI_API_KEY=
OPENAI_MODEL=gpt-5.5
PORT=4173
```

填入你自己的 `OPENAI_API_KEY` 后，AI 需求拆解、AI SQL 和 SQL 自检会使用 OpenAI API。未配置 Key 时，应用仍可用本地规则完成基础解析和 SQL 生成。

`.env` 已被 `.gitignore` 忽略，请不要提交真实 API Key。

## 本地数据说明

应用运行后会自动生成：

```text
data/
```

这个目录会保存：

- 公共底表知识库
- 看板草稿
- 字段架配置
- AI 对话上下文
- SQL 自检记录

`data/` 可能包含私有表名、字段名、业务需求和 SQL，因此默认被 `.gitignore` 忽略，不应该提交到公开仓库。

## 目录结构

```text
.
├─ public/
│  ├─ index.html       # 页面结构
│  ├─ app.js           # 前端状态、交互、规则 SQL 生成
│  └─ styles.css       # 界面样式
├─ scripts/
│  └─ smoke-test.mjs   # 本地接口冒烟测试
├─ server.js           # 本地 HTTP 服务与 AI API 代理
├─ package.json
├─ .env.example
└─ README.md
```

## 常用命令

```powershell
npm start
npm run smoke
```

也可以直接运行：

```powershell
node server.js
node scripts\smoke-test.mjs
```

## 发布前检查

发布到 GitHub 前，请确认：

- `.env` 不存在于提交内容中。
- `data/` 不存在于提交内容中。
- `reports/`、`server.log`、`server.err` 不存在于提交内容中。
- README 和测试脚本中没有真实业务表名、字段名或 API Key。

## 适用场景

- 数据分析团队收集和澄清看板需求。
- 将业务方描述转成可审核的数据方案。
- 为 ADB / Doris 平台生成 SQL 初稿。
- 沉淀常用底表字段、指标口径和 JOIN 关系。
- 在正式运行前做 SQL 结构自检。

## License

当前项目未指定开源协议。公开发布前请根据你的使用目标选择合适的 License。

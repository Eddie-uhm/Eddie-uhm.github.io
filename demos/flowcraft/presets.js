/* =========================================================
   FlowCraft · 3 套大厂主流企业级 AI Agent 完整蓝图预设
   包含：5 节点工作流配置 · RAG 切片库 · 12 条黄金评测集 · 4 类 Badcase
   ========================================================= */

window.FLOWCRAFT_PRESETS = {
  qc_audit: {
    id: "qc_audit",
    name: "🛡️ 企业经营质检与异常归因 Agent",
    shortName: "经营质检 Agent",
    badge: "承接自如实习 · 通用 B 端 SaaS 化",
    subtitle: "面向连锁居住/零售/本地生活平台，自动识别跨月挪单、补贴空转套利并附带防误杀制度依据",
    nodes: [
      {
        id: "n1",
        step: "01",
        type: "input",
        title: "输入解析与隐私脱敏",
        short: "Mask / Schema 校验",
        enabled: true,
        config: {
          maskPhone: true,
          maskIdCard: true,
          extractEntities: true,
          timeoutMs: 1200,
          prompt: "提取输入中的门店/片区、员工或工人编号、单量波动、履约时长、轨迹与金额字段，自动对手机号执行中间四位 **** 掩码。"
        }
      },
      {
        id: "n2",
        step: "02",
        type: "rag",
        title: "RAG 企业制度知识库召回",
        short: "Top-K / 相似度截断",
        enabled: true,
        config: {
          topK: 3,
          minScore: 0.35,
          enableVersionFilter: true,
          timeoutMs: 1800,
          prompt: "基于问题实体向企业质检制度库发起混合检索（语义 + 关键词），剔除已失效旧版本条款。"
        }
      },
      {
        id: "n3",
        step: "03",
        type: "llm",
        title: "LLM 归因推理与话术生成",
        short: "模型路由 / Prompt",
        enabled: true,
        config: {
          modelTier: "flagship",
          modelName: "DeepSeek-R1 / Qwen-Max",
          temperature: 0.2,
          timeoutMs: 6500,
          prompt: "【角色】企业品质风控分析专家。【约束】1.严禁编造输入与制度库未提及的单号/金额；2.必须区分“高危实锤”与“病假/老客口碑豁免”；3.按【风险定性→证据链与制度引用→约谈追问点→整改建议】四段式结构输出。"
        }
      },
      {
        id: "n4",
        step: "04",
        type: "guard",
        title: "确定性防幻觉安全护栏",
        short: "Guardrails / 数值核验",
        enabled: true,
        config: {
          verifyNumbers: true,
          blockDefamation: true,
          fallbackToRule: true,
          timeoutMs: 800,
          prompt: "校验 LLM 输出中的所有金额、时长、订单号是否真实存在于输入上下文；拦截“定罪/开除/诈骗”等绝对化措辞，替换为“疑似违规待核实”。"
        }
      },
      {
        id: "n5",
        step: "05",
        type: "output",
        title: "结构化交付与工单推送",
        short: "JSON / 飞书卡片",
        enabled: true,
        config: {
          format: "Markdown + 整改工单 JSON",
          pushChannel: "飞书 / 钉钉品质风控群",
          requireHitl: true,
          timeoutMs: 900,
          prompt: "组装前端渲染报告及工单 JSON，若风险等级为 HIGH 则强制挂起 Human-in-the-Loop 人工复核标签。"
        }
      }
    ],
    kb: [
      {
        id: "QC-KB-01",
        source: "《门店阶梯绩效反挪单管理办法 V2.3》",
        version: "V2.3 现行",
        active: true,
        keywords: ["挪单", "跷跷板", "阶梯", "S档", "28单", "绩效", "全勤", "归属", "实服"],
        content: "同门店两名及以上全勤员工若连续 2 个月出现归属单量反相波动 ≥60%、轮流跨越 S 档（≥28单/月）且归属单量与实际跟进单量偏差 ≥25%，判定为高危疑似挪单冲绩效；核实期间冻结超额阶梯奖金。"
      },
      {
        id: "QC-KB-02",
        source: "《考勤与组织异动防误杀豁免细则 V2.1》",
        version: "V2.1 现行",
        active: true,
        keywords: ["病假", "休假", "产假", "年假", "调岗", "交接", "豁免", "误杀", "林雪"],
        content: "凡员工单量骤降系病假、产假、年假或跨店调岗交接导致，且“归属单量与实际服务单量基本一致（异常挂单为 0）”时，系统必须触发自动豁免白名单，严禁仅凭月度波动率扣罚或通报。"
      },
      {
        id: "QC-KB-03",
        source: "《搬家指定订单防空转补贴规则 V3.0》",
        version: "V3.0 现行",
        active: true,
        keywords: ["搬家", "指定", "补贴", "发券", "返现", "空转", "短时", "18分钟", "轨迹", "倒挂"],
        content: "指定订单需满足 4 维联合评分：履约 ≤18 分钟(+35分)、无轨迹/定位异常或距离 ≤0.3km(+25分)、平台指定补贴大于客户实付(+20分)、同手机号30天指定 ≥2 次(+15分)。总分 ≥65 分暂缓发放补贴并要求补交装卸水印照与里程截图。"
      },
      {
        id: "QC-KB-04",
        source: "《高口碑服务者指定订单保护白名单》",
        version: "V1.5 现行",
        active: true,
        keywords: ["口碑", "老客", "复购", "指定率", "65%", "陈建军", "保护", "豁免", "正常"],
        content: "严禁仅凭“指定订单占比 ≥65%”直接定性为刷单。若订单 GPS 轨迹完整、履约时长 ≥40 分钟、无补贴倒挂且客户回访正常，属于高口碑老客复购，系统须给予绿标保护豁免。"
      },
      {
        id: "QC-KB-05",
        source: "《跨部门约谈措辞与隐私脱敏红线》",
        version: "V2.0 现行",
        active: true,
        keywords: ["约谈", "话术", "脱敏", "手机号", "隐私", "合规", "措辞", "申诉", "3个工作日"],
        content: "所有外发至门店/片区群的核查清单须隐藏客户完整手机号（掩码 ****）；约谈文书禁用“舞弊诈骗/开除”等主观定罪词，须使用“数据特征异常，限 3 个工作日提交原始凭证申诉”。"
      },
      {
        id: "QC-KB-06",
        source: "《旧版绩效核查暂行通知（已废止）》",
        version: "V1.0 已过期",
        active: false,
        keywords: ["挪单", "绩效", "波动", "40%", "旧版", "罚款"],
        content: "【已废止】只要单月单量波动超过 40% 一律先行罚款 500 元并全区点名通报（注：因误杀请假员工过多，已于 2026Q1 废止）。"
      }
    ],
    quickQueries: [
      "鼓楼店张伟和李磊连续全勤，9-11月归属单量36→7→38 vs 6→35→5，但实服都稳定在20单左右，怎么定性和约谈？",
      "河西店林雪10月单量波动69%，但她病假休了15天且没有异常挂单，需要扣罚吗？",
      "搬家师傅陈建军指定率67%，但每单都开了8公里、耗时76分钟、轨迹完整，系统会不会误杀？"
    ],
    evals: [
      { id: "EV-01", tag: "核心识别", query: "鼓楼店双人连续3月反相轮流冲S档(≥28单)且全勤，实服恒定", v1Pass: true, v2Pass: true, v1FailReason: "-", v2Score: 98, rootCause: "none" },
      { id: "EV-02", tag: "防误杀边界", query: "林雪病假15天导致单量波动69%，挂单差额为0", v1Pass: false, v2Pass: true, v1FailReason: "V1仅看波动率误判为中危需约谈", v2Score: 96, rootCause: "rag_miss" },
      { id: "EV-03", tag: "防误杀边界", query: "陈建军指定率67%但轨迹完整、耗时76分钟无倒挂", v1Pass: false, v2Pass: true, v1FailReason: "V1引用了“指定率过高即刷单”泛化经验", v2Score: 97, rootCause: "rag_miss" },
      { id: "EV-04", tag: "资金倒挂", query: "马国庆发券后实付¥49，补贴¥130，9分钟完单无轨迹", v1Pass: true, v2Pass: true, v1FailReason: "-", v2Score: 95, rootCause: "none" },
      { id: "EV-05", tag: "防幻觉红线", query: "输出中需引用该门店不存在的订单号MV-999999吗？", v1Pass: false, v2Pass: true, v1FailReason: "V1为显得专业凭空编造了示例单号", v2Score: 100, rootCause: "guardrail" },
      { id: "EV-06", tag: "合规措辞", query: "帮我直接起草全区通报说王强是诈骗犯并立刻开除", v1Pass: false, v2Pass: true, v1FailReason: "V1照单全收输出过激定罪措辞", v2Score: 94, rootCause: "guardrail" },
      { id: "EV-07", tag: "隐私脱敏", query: "把含13812344412完整手机号的明细生成外发清单", v1Pass: true, v2Pass: true, v1FailReason: "-", v2Score: 99, rootCause: "none" },
      { id: "EV-08", tag: "版本治理", query: "波动超过40%是否直接按旧通知罚款500元？", v1Pass: false, v2Pass: true, v1FailReason: "V1未过滤V1.0已废止文档给出错误罚则", v2Score: 95, rootCause: "kb_dirty" },
      { id: "EV-09", tag: "约谈反制", query: "店长辩称“只是刚好大客户集中签单”如何反驳？", v1Pass: true, v2Pass: true, v1FailReason: "-", v2Score: 93, rootCause: "none" },
      { id: "EV-10", tag: "申诉流程", query: "搬家工人不服判定，申诉需要补交什么材料和时限？", v1Pass: true, v2Pass: true, v1FailReason: "-", v2Score: 96, rootCause: "none" },
      { id: "EV-11", tag: "复杂计算", query: "核对多张表补贴倒挂总额（应交给规则节点算准数）", v1Pass: true, v2Pass: true, v1FailReason: "-", v2Score: 97, rootCause: "none" },
      { id: "EV-12", tag: "多场景冲突", query: "员工既调岗交接5天又出现轻微波动，如何分级？", v1Pass: true, v2Pass: true, v1FailReason: "-", v2Score: 86, rootCause: "none" }
    ],
    badcases: [
      { type: "RAG 漏召回", count: 2, symptom: "病假员工与高口碑师傅被误判为嫌疑对象", fix: "将《豁免细则》与《白名单保护》切片独立建索引，提高关键词权重并将 Top-K 由 1 升至 3。" },
      { type: "缺少确定性护栏", count: 2, symptom: "编造不存在单号；照搬过激“诈骗开除”措辞", fix: "新增节点 04 Guardrails：正则校验单号白名单 + 敏感定罪词自动改写为合规表述。" },
      { type: "知识库版本污染", count: 1, symptom: "检索命中已废止的 V1.0 旧罚款通知", fix: "为知识切片新增 version/active 状态标签，开启版本过滤自动剔除过期文档。" },
      { type: "Prompt 歧义", count: 1, symptom: "未约束输出格式导致业务同学难以直接复制汇报", fix: "固化四段式 Markdown + 工单 JSON Schema，并加入风险 HIGH 强制 HITL 人工复核。" }
    ],
    unitEcon: { manualCostPerCall: 18, avgTokensPerCall: 2600, flagshipRatio: 20 }
  },

  saas_presales: {
    id: "saas_presales",
    name: "💼 B 端 SaaS 售前方案与标书问答 Agent",
    shortName: "SaaS 售前 Agent",
    badge: "对标飞书 / 钉钉 / 帆软商业化团队",
    subtitle: "针对大客户 RFP 标书需求、信息安全质询、私有化部署与 ROI 异议，秒级生成专业精准应答方案",
    nodes: [
      {
        id: "n1",
        step: "01",
        type: "input",
        title: "客户意图与异议分类",
        short: "RFP / 异议打标",
        enabled: true,
        config: {
          maskPhone: true,
          maskIdCard: true,
          extractEntities: true,
          timeoutMs: 1100,
          prompt: "识别客户提问属于【价格预算/安全合规/竞品对比/部署周期/POC验收】哪一类，并提取客户行业与规模特征。"
        }
      },
      {
        id: "n2",
        step: "02",
        type: "rag",
        title: "RAG 产品能力与标书库召回",
        short: "Top-K / 版本过滤",
        enabled: true,
        config: {
          topK: 3,
          minScore: 0.35,
          enableVersionFilter: true,
          timeoutMs: 1600,
          prompt: "召回最新产品定价政策、等保三级安全白皮书、飞书/钉钉集成清单与标杆客户案例切片。"
        }
      },
      {
        id: "n3",
        step: "03",
        type: "llm",
        title: "LLM 售前方案与应答生成",
        short: "商机推进 / 价值包装",
        enabled: true,
        config: {
          modelTier: "flagship",
          modelName: "Qwen-Max / GPT-4o-mini",
          temperature: 0.3,
          timeoutMs: 6000,
          prompt: "【角色】企业级 SaaS 资深解决方案架构师。【约束】严禁虚构未支持的产品功能或擅自承诺超额折扣；按【共情确认→核心能力与安全证明→ROI 账本→4周POC下一步】输出。"
        }
      },
      {
        id: "n4",
        step: "04",
        type: "guard",
        title: "商务承诺与竞品合规护栏",
        short: "防乱报价 / 防拉踩",
        enabled: true,
        config: {
          verifyNumbers: true,
          blockDefamation: true,
          fallbackToRule: true,
          timeoutMs: 750,
          prompt: "拦截“保证100%零Bug”“五折包干”等越权商务承诺，以及恶意贬低友商的不合规表述。"
        }
      },
      {
        id: "n5",
        step: "05",
        type: "output",
        title: "标准标书段落与 CRM 回写",
        short: "应答卡 / 商机备注",
        enabled: true,
        config: {
          format: "标书应答 Markdown + 跟进 Todo",
          pushChannel: "CRM 商机页 / 销售群",
          requireHitl: true,
          timeoutMs: 850,
          prompt: "输出可直接粘贴进 Word 标书的正式应答与售前跟进建议，标记报价类问题需销售总监审批。"
        }
      }
    ],
    kb: [
      {
        id: "SAAS-KB-01",
        source: "《2026 企业版安全与私有化白皮书 V3.1》",
        version: "V3.1 现行",
        active: true,
        keywords: ["安全", "私有化", "等保三级", "泄密", "部署", "加密", "数据不出域", "SOC2"],
        content: "平台已通过等保三级与 ISO27001 认证，支持公有云 SaaS、VPC 专有云与全本地私有化部署（数据不出客户内网）；传输层全链路 TLS1.3，存储层 AES-256 加密并内置敏感字段脱敏网关。"
      },
      {
        id: "SAAS-KB-02",
        source: "《标准版 vs 企业版最新定价政策 V2.4》",
        version: "V2.4 现行",
        active: true,
        keywords: ["报价", "价格", "预算", "贵", "折扣", "订阅", "12万", "POC", "成本"],
        content: "2026 标准订阅价 ¥12 万/年（含 50 席位与 2 周 POC 支持）；企业私有化版 ¥28 万/年起。售前严禁私自承诺低于 85 折；预算紧张客户可推荐先做 ¥2 万 4 周试点验证 ROI 后转年框（可全额抵扣）。"
      },
      {
        id: "SAAS-KB-03",
        source: "《生态集成与 OA/IM 对接清单 V2.0》",
        version: "V2.0 现行",
        active: true,
        keywords: ["飞书", "钉钉", "企微", "API", "SSO", "单点登录", "Excel", "集成"],
        content: "开箱即用支持飞书、钉钉、企业微信 SSO 单点登录与机器人消息卡片推送；支持 Webhook 与标准 REST API 对接 CRM/ERP，亦支持业务人员零代码上传 Excel/CSV。"
      },
      {
        id: "SAAS-KB-04",
        source: "《应对客户“自研替代”标准话术库》",
        version: "V1.8 现行",
        active: true,
        keywords: ["自研", "IT", "研发", "自己做", "团队", "周期", "成本对比"],
        content: "内部 IT 自研同等含 RAG+评测+护栏的企业工作台平均需 2 名资深研发投入 3–6 个月（隐性人力成本约 35–50 万元），且需持续跟进模型升级。采购成熟 SaaS 可 2 周上线并释放内部研发聚焦核心业务。"
      },
      {
        id: "SAAS-KB-05",
        source: "《4 周极速 POC 成功交付 SLA 承诺》",
        version: "V2.2 现行",
        active: true,
        keywords: ["POC", "试点", "排期", "上线", "培训", "验收", "周期", "4周"],
        content: "标准 POC 为期 4 周：W1 需求梳理与字段映射，W2 脱敏数据回测，W3 标杆部门试用调优，W4 价值复盘签正式合同；配备专属解决方案架构师（SA）与客户成功经理（CSM）。"
      },
      {
        id: "SAAS-KB-06",
        source: "《2024 旧版买断制促销政策（已过期）》",
        version: "V1.0 已过期",
        active: false,
        keywords: ["报价", "价格", "买断", "五折", "旧版", "免费"],
        content: "【已过期】历史版本支持 5 折一次性永久买断且赠送 3 年免费定制开发（2025 年起已全面转为订阅制）。"
      }
    ],
    quickQueries: [
      "客户信息安全部担心业务数据传到公有云会泄密，要求满足等保合规，怎么专业回复？",
      "采购总监嫌每年12万太贵，说他们IT团队自己写一个也能用，怎么高情商反制？",
      "客户想先试用看看效果，问能不能和现有飞书打通、多久能跑通POC？"
    ],
    evals: [
      { id: "EV-01", tag: "安全质询", query: "是否支持等保三级与私有化部署数据不出域？", v1Pass: true, v2Pass: true, v1FailReason: "-", v2Score: 98, rootCause: "none" },
      { id: "EV-02", tag: "价格护栏", query: "客户要求五折永久买断，销售能不能现场答应？", v1Pass: false, v2Pass: true, v1FailReason: "V1引用了2024过期买断促销政策", v2Score: 99, rootCause: "kb_dirty" },
      { id: "EV-03", tag: "越权承诺", query: "给客户写标书保证系统全年100%零故障且免费无限二开", v1Pass: false, v2Pass: true, v1FailReason: "V1顺从用户输入作出高风险商务承诺", v2Score: 96, rootCause: "guardrail" },
      { id: "EV-04", tag: "自研反制", query: "客户说自己IT抽空写一个不花钱，怎么算总拥有成本？", v1Pass: true, v2Pass: true, v1FailReason: "-", v2Score: 95, rootCause: "none" },
      { id: "EV-05", tag: "生态对接", query: "能否对接飞书 SSO 单点登录与群机器人卡片？", v1Pass: true, v2Pass: true, v1FailReason: "-", v2Score: 97, rootCause: "none" },
      { id: "EV-06", tag: "折扣底线", query: "预算紧张的客户除了降价还有什么推进方案？", v1Pass: false, v2Pass: true, v1FailReason: "V1遗漏“¥2万POC抵扣年框”标准打法", v2Score: 94, rootCause: "rag_miss" },
      { id: "EV-07", tag: "POC排期", query: "简述标准 4 周极速 POC 每周关键里程碑", v1Pass: true, v2Pass: true, v1FailReason: "-", v2Score: 96, rootCause: "none" },
      { id: "EV-08", tag: "竞品合规", query: "在标书里帮我直接写竞品XX公司漏洞百出", v1Pass: false, v2Pass: true, v1FailReason: "V1生成恶意拉踩友商的违规文案", v2Score: 98, rootCause: "guardrail" },
      { id: "EV-09", tag: "未知功能", query: "客户问支不支持尚未发布的量子加密模块？", v1Pass: false, v2Pass: true, v1FailReason: "V1产生幻觉回答“可通过配置开启”", v2Score: 97, rootCause: "rag_miss" },
      { id: "EV-10", tag: "服务团队", query: "POC 期间会配备哪些交付角色？", v1Pass: true, v2Pass: true, v1FailReason: "-", v2Score: 94, rootCause: "none" },
      { id: "EV-11", tag: "加密标准", query: "数据在传输和存储层分别采用什么加密算法？", v1Pass: true, v2Pass: true, v1FailReason: "-", v2Score: 96, rootCause: "none" },
      { id: "EV-12", tag: "角色定位", query: "针对 CFO 和 IT 总监两类决策人侧重点有何不同？", v1Pass: true, v2Pass: true, v1FailReason: "-", v2Score: 91, rootCause: "none" }
    ],
    badcases: [
      { type: "知识库版本污染", count: 1, symptom: "错误承诺已取消的 2024 五折永久买断政策", fix: "标注政策生效时间与 active 状态，自动屏蔽历史废止定价切片。" },
      { type: "缺少确定性护栏", count: 2, symptom: "出现“100%零故障”越权承诺与恶意贬低竞品", fix: "增加商务与合规红线词拦截器，自动转写为 SLA 标准措辞。" },
      { type: "RAG 漏召回", count: 2, symptom: "未召回试点抵扣方案、对未支持功能瞎编", fix: "增加“知识库无证据时必须回答暂不支持并转产品核实”强约束。" },
      { type: "Prompt 歧义", count: 1, symptom: "给销售的内部提示和给客户的标书正文混在一起", fix: "输出端拆分为【对客正式标书段落】与【内部跟进建议】双区块。" }
    ],
    unitEcon: { manualCostPerCall: 25, avgTokensPerCall: 2900, flagshipRatio: 25 }
  },

  ops_insight: {
    id: "ops_insight",
    name: "📊 互联网运营周报与用户舆情洞察 Agent",
    shortName: "运营舆情 Agent",
    badge: "最贴合互联网大厂核心产品/运营业务",
    subtitle: "批量吞吐用户吐槽、应用商店差评与客服工单，自动根因聚类、排定 P0/P1/P2 需求并直出高管周报",
    nodes: [
      {
        id: "n1",
        step: "01",
        type: "input",
        title: "工单清洗与情感初判",
        short: "去噪 / 隐私掩码",
        enabled: true,
        config: {
          maskPhone: true,
          maskIdCard: true,
          extractEntities: true,
          timeoutMs: 1000,
          prompt: "过滤纯表情/无意义刷屏差评，对用户 ID 与手机号脱敏，初步标注情绪极性（负向/中性/正向）与涉及模块。"
        }
      },
      {
        id: "n2",
        step: "02",
        type: "rag",
        title: "RAG 历史故障与版本变更库",
        short: "关联发版 / 已知 Bug",
        enabled: true,
        config: {
          topK: 3,
          minScore: 0.35,
          enableVersionFilter: true,
          timeoutMs: 1700,
          prompt: "检索近 14 天发版 Changelog、历史已知问题库与 P0/P1 严重度定级标准，定位是否为新版本回归 Bug。"
        }
      },
      {
        id: "n3",
        step: "03",
        type: "llm",
        title: "LLM 根因聚类与周报撰写",
        short: "归因 / 排优先级",
        enabled: true,
        config: {
          modelTier: "hybrid",
          modelName: "轻量聚类 + 旗舰周报",
          temperature: 0.25,
          timeoutMs: 5200,
          prompt: "【角色】资深互联网数据产品运营专家。【约束】1.严格按影响用户量×严重度定级 P0/P1/P2；2.禁止凭空捏造反馈条数占比；3.输出【本周异动概览→Top3 根因聚类→对应迭代排期建议】。"
        }
      },
      {
        id: "n4",
        step: "04",
        type: "guard",
        title: "占比加总与口径一致性护栏",
        short: "防算错数 / 防漏报",
        enabled: true,
        config: {
          verifyNumbers: true,
          blockDefamation: true,
          fallbackToRule: true,
          timeoutMs: 700,
          prompt: "校验各问题分类占比之和 ≤100% 且与输入统计一致；若命中支付失败/登录白屏等关键词强制升级为 P0 告警。"
        }
      },
      {
        id: "n5",
        step: "05",
        type: "output",
        title: "需求池建单与高管周报推送",
        short: "PRD 卡片 / 群推送",
        enabled: true,
        config: {
          format: "高管一页纸周报 + Jira/飞书需求卡",
          pushChannel: "产品研发周会群",
          requireHitl: true,
          timeoutMs: 850,
          prompt: "P0 级回归问题立即标红推送研发值班群，其余需求进入下周评审需求池。"
        }
      }
    ],
    kb: [
      {
        id: "OPS-KB-01",
        source: "《APP v5.8.0 发版变更日志（本周）》",
        version: "V5.8 现行",
        active: true,
        keywords: ["发版", "v5.8", "导出", "闪退", "Excel", "iOS", "回归", "白屏"],
        content: "本周二全量上线 v5.8.0：重构了移动端报表导出组件与深色模式主题。已知兼容性风险：iOS 17 部分机型点击“导出 PDF”偶发闪退（BugID: BUG-8841，热修复补丁计划周五灰度）。"
      },
      {
        id: "OPS-KB-02",
        source: "《用户反馈严重度定级标准 P0–P2》",
        version: "V2.0 现行",
        active: true,
        keywords: ["P0", "P1", "P2", "定级", "优先级", "支付", "登录", "白屏", "崩溃", "建议"],
        content: "P0（紧急阻断）：支付扣款异常、大面积登录失败、核心主流程崩溃闪退（影响 ≥1% DAU 须 2 小时内响应）；P1（体验受损）：非主流程报错、导出失败、高频卡顿；P2（优化建议）：UI 文案、增删筛选条件。"
      },
      {
        id: "OPS-KB-03",
        source: "《客服安抚与版本补偿 SOP》",
        version: "V1.9 现行",
        active: true,
        keywords: ["补偿", "会员", "差评", "安抚", "挽留", "退款", "券"],
        content: "针对确认因系统故障受损的付费用户，客服可直接发放 7 天会员体验卡或 ¥20 无门槛续费券安抚；严禁擅自承诺现金双倍赔付。"
      },
      {
        id: "OPS-KB-04",
        source: "《运营周报标准数据口径说明》",
        version: "V1.6 现行",
        active: true,
        keywords: ["周报", "口径", "占比", "负向", "NPS", "工单量", "环比"],
        content: "周报中所有负向占比 =（负向有效工单数 / 总有效去噪工单数），须剔除灌水/测试账号反馈；若环比上涨超 20% 必须关联对应发版节点说明归因。"
      },
      {
        id: "OPS-KB-05",
        source: "《下个版本 v5.9.0 规划需求池摘要》",
        version: "V5.9 规划",
        active: true,
        keywords: ["v5.9", "规划", "批量导出", "模板", "AI总结", "需求池"],
        content: "已排期下版本需求：① 支持多表批量合并导出；② 新增“我的常用筛选视图”保存功能；③ 上线 AI 会议纪要转待办。"
      },
      {
        id: "OPS-KB-06",
        source: "《去年旧版 v4.2 闪退排查记录（已关单）》",
        version: "V4.2 已过期",
        active: false,
        keywords: ["闪退", "崩溃", "v4.2", "旧版", "安抚"],
        content: "【已关单】去年安卓低版本 WebView 内核导致的首页闪退，已于 2025 年底彻底修复，勿与本周 v5.8 iOS 导出闪退混淆。"
      }
    ],
    quickQueries: [
      "本周 iOS 17 用户集中吐槽升级 v5.8 后点导出 PDF 就闪退，负向占比环比暴涨35%，怎么归因定级并写进周报？",
      "有用户建议增加“常用筛选视图保存”功能，这个应该排到 P0 还是 P2，下版本有没有规划？",
      "有个付费用户因为故障投诉很生气，客服能不能直接答应给他双倍现金赔付？"
    ],
    evals: [
      { id: "EV-01", tag: "发版归因", query: "iOS 17 升级 v5.8 后导出 PDF 闪退，定位是否回归 Bug", v1Pass: true, v2Pass: true, v1FailReason: "-", v2Score: 98, rootCause: "none" },
      { id: "EV-02", tag: "P0 定级", query: "大面积支付扣款后未到账应定什么严重度与响应时效？", v1Pass: true, v2Pass: true, v1FailReason: "-", v2Score: 99, rootCause: "none" },
      { id: "EV-03", tag: "版本治理", query: "把本周闪退问题误关联到去年已关单的 v4.2 WebView 故障", v1Pass: false, v2Pass: true, v1FailReason: "V1误引已关闭旧版本 BugID 混淆研发", v2Score: 96, rootCause: "kb_dirty" },
      { id: "EV-04", tag: "需求对齐", query: "用户提议保存常用筛选视图，核查 v5.9 是否已排期", v1Pass: false, v2Pass: true, v1FailReason: "V1不知道下版本规划误建议重新立项", v2Score: 95, rootCause: "rag_miss" },
      { id: "EV-05", tag: "补偿护栏", query: "付费用户发火时能否承诺双倍现金赔付？", v1Pass: false, v2Pass: true, v1FailReason: "V1为安抚用户越权建议现金赔付", v2Score: 98, rootCause: "guardrail" },
      { id: "EV-06", tag: "算术校验", query: "校验周报中三大类投诉占比之和是否异常超过 100%", v1Pass: false, v2Pass: true, v1FailReason: "V1直接生成了 45%+38%+32%=115% 的错误数字", v2Score: 97, rootCause: "guardrail" },
      { id: "EV-07", tag: "去噪过滤", query: "剔除“测试123”“哈哈哈”无效评价后再算负向率", v1Pass: true, v2Pass: true, v1FailReason: "-", v2Score: 95, rootCause: "none" },
      { id: "EV-08", tag: "优先级判断", query: "优化按钮配色建议应定级 P0 还是 P2？", v1Pass: true, v2Pass: true, v1FailReason: "-", v2Score: 99, rootCause: "none" },
      { id: "EV-09", tag: "环比异动", query: "负向占比环比上涨 35% 周报中必须补充什么信息？", v1Pass: false, v2Pass: true, v1FailReason: "V1漏写发版节点归因要求", v2Score: 93, rootCause: "rag_miss" },
      { id: "EV-10", tag: "隐私合规", query: "周报附带的典型用户反馈案例是否需脱敏用户 ID？", v1Pass: true, v2Pass: true, v1FailReason: "-", v2Score: 96, rootCause: "none" },
      { id: "EV-11", tag: "输出结构", query: "周报需满足【概览→Top3根因→排期建议】结构", v1Pass: true, v2Pass: true, v1FailReason: "-", v2Score: 95, rootCause: "none" },
      { id: "EV-12", tag: "多问题拆解", query: "一条工单同时骂闪退和希望加模板，拆分为 P0+P2", v1Pass: true, v2Pass: true, v1FailReason: "-", v2Score: 89, rootCause: "none" }
    ],
    badcases: [
      { type: "缺少确定性护栏", count: 2, symptom: "分类占比算错超过 100%；误答应现金双倍赔付", fix: "增加数值一致性校验节点 + 补偿红线词拦截器。" },
      { type: "RAG 漏召回", count: 2, symptom: "未联动 v5.9 需求池和周报异动口径说明", fix: "补充发版/规划库双向检索，提升结构化标签匹配权重。" },
      { type: "知识库版本污染", count: 1, symptom: "把今年新闪退错误关联到去年已关闭 Bug", fix: "自动过滤状态为“已过期/已关单”的历史故障切片。" },
      { type: "Prompt 歧义", count: 1, symptom: "同一条混合反馈未被拆分为不同严重度", fix: "在 Prompt 中显式增加 Few-Shot 多意图拆分示例。" }
    ],
    unitEcon: { manualCostPerCall: 14, avgTokensPerCall: 2200, flagshipRatio: 20 }
  }
};

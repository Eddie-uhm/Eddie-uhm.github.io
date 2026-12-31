/* =========================================================
   签单罗盘 · ToB 售前定制 POC 与 ROI 测算工作台 (V1.0 MVP)
   零构建、零外部依赖，支持双击 index.html 离线直接演示
   ========================================================= */

(function () {
  "use strict";

  // -------------------- 3 大行业预设场景 --------------------
  const PRESETS = {
    living: {
      id: "living",
      name: "🏠 连锁居住 / 门店品质风控",
      shortLabel: "居住服务风控",
      targetDesc: "对标自如 / 贝壳 / 品牌公寓 / 物业集团",
      defaultClient: "华东某连锁居住服务集团",
      painSummary: "门店跨月挪单冲阶梯绩效、搬家/维修指定空转刷补贴，依赖人工每月翻多张 Excel 查表，耗时且易漏检。",
      defaults: {
        staffCount: 6,
        hoursPerMonth: 28,
        hourlyCost: 85,
        monthlyRisk: 45000,
        lossPreventRate: 65,
        annualQuote: 12
      },
      compareRows: [
        { dim: "月度核表耗时", before: "6 人手工做 VLOOKUP 与透视表，耗费约 168 人时/月", after: "一键导表自动交叉核对，压缩至 < 15 分钟/月（提效 95%+）" },
        { dim: "舞弊与错漏率", before: "肉眼难识跨月跷跷板搭档，单月隐性套利敞口难量化", after: "规则+评分模型全量覆盖，自动豁免休假/口碑老客防误杀" },
        { dim: "管理汇报颗粒度", before: "仅能看到月末汇总结果，缺乏单号级证据链与约谈抓手", after: "自动输出证据链清单、约谈反制话术与整改闭环排期" }
      ],
      pocSteps: [
        { wk: "WEEK 1 · 业务摸底", title: "痛点与字段对齐", desc: "访谈品质/财务负责人，锁定 2–3 张核心业务表与典型舞弊口径（如阶梯绩效线、补贴倒挂）。" },
        { wk: "WEEK 2 · 极速 Demo", title: "脱敏数据跑通 MVP", desc: "导入客户近 3 个月脱敏表，现场配置规则滑块与防误杀白名单，出具首份风险试算报告。" },
        { wk: "WEEK 3 · 标杆试点", title: "5 家核心门店验证", desc: "选取华东 5 个试点门店/片区跑通“筛查 → 约谈举证 → 人工复核”闭环，校准误报率。" },
        { wk: "WEEK 4 · 价值复盘", title: "高层汇报与签约", desc: "提交实际挽损与提效 ROI 复盘书，推动采购与 IT 立项签署年度订阅正式合同。" }
      ]
    },
    construction: {
      id: "construction",
      name: "🏗️ 建筑工程 / 物资与施工巡检数字化",
      shortLabel: "建工数字化",
      targetDesc: "对标广联达 / 品茗 / 中建系数字化 / 工程央企",
      defaultClient: "某省属建工集团（华东区域公司）",
      painSummary: "多标段物资进出场台账分散、安全隐患巡检靠微信群拍照汇总，易出现重复结算、漏检超期整改与合规罚款。",
      defaults: {
        staffCount: 10,
        hoursPerMonth: 24,
        hourlyCost: 95,
        monthlyRisk: 80000,
        lossPreventRate: 55,
        annualQuote: 18
      },
      compareRows: [
        { dim: "台账与巡检汇总", before: "多项目部各自填 Excel + 微信群扒图，月末对账耗时超 240 人时", after: "标准化字段自动汇总，超期隐患与重复单据秒级弹窗预警" },
        { dim: "物资结算风险", before: "人工抽查易遗漏虚报量、超合同单价与无签收进场记录", after: "合同量 × 进场磅单 × 结算单三表联动核对，自动锁死异常差额" },
        { dim: "管理颗粒度", before: "总部滞后 15–30 天才能看到项目问题，难做到事前纠偏", after: "实时掌握各标段风险画像，自动生成总监例会整改督办单" }
      ],
      pocSteps: [
        { wk: "WEEK 1 · 标段调研", title: "锁定核心管控表", desc: "与项目总工、物资经理对齐合同清单、磅单台账与安全巡检闭环考核标准。" },
        { wk: "WEEK 2 · 定制 POC", title: "搭建核查与看板", desc: "用客户历史 1 个月脱敏台账跑通“三单比对 + 隐患超期预警 + AI 整改周报”。" },
        { wk: "WEEK 3 · 工地试点", title: "2 个重点标段试运行", desc: "驻场/远程辅导资料员极简上传，验证字段容错率并收集一线减负反馈。" },
        { wk: "WEEK 4 · 立项推广", title: "集团推广方案评审", desc: "输出标段实测降本报告与全区域分批上线报价，完成招采立项审批。" }
      ]
    },
    ecommerce: {
      id: "ecommerce",
      name: "📦 跨境电商 / 供应链多表自动化对账",
      shortLabel: "供应链自动化对账",
      targetDesc: "对标 SHEIN / 满帮 / 帆软 / 影刀 RPA",
      defaultClient: "某长三角跨境供应链科技公司",
      painSummary: "多平台订单、海外仓物流费、退货退款与财务结算表字段不统一，大促期财务/运营通宵对账，漏扣运费与超额赔付频发。",
      defaults: {
        staffCount: 8,
        hoursPerMonth: 35,
        hourlyCost: 90,
        monthlyRisk: 65000,
        lossPreventRate: 70,
        annualQuote: 15
      },
      compareRows: [
        { dim: "大促对账周期", before: "8 人跨平台拉表清洗核对，平均耗时 280 人时/月，结账滞后", after: "自动化规则匹配订单与物流账单，耗时压减至 1 小时内" },
        { dim: "资损挽回能力", before: "物流超重计费、异常赔付、汇率差错经常错过 30 天申诉期", after: "T+1 自动抓出异常扣费单并按承运商生成一键索赔清单" },
        { dim: "协作与决策效率", before: "运营与财务各看各表口径打架，复盘会上扯皮耗时", after: "统一对账口径看板，自动沉淀店铺/仓线真实毛利分析" }
      ],
      pocSteps: [
        { wk: "WEEK 1 · 口径拉通", title: "梳理跨平台账单", desc: "与财务 BP、供应链运营对齐订单号映射规则、头程/尾程计费及索赔时效窗口。" },
        { wk: "WEEK 2 · 规则跑通", title: "历史异常账单回测", desc: "回测上月 1 万条脱敏订单账单，直接算出可追回的历史物流多扣与漏结金额。" },
        { wk: "WEEK 3 · 并行验证", title: "与人工结果双轨核对", desc: "与财务手工结果逐笔比对，实现核对准确率 ≥99.8% 并沉淀自动化 SOP。" },
        { wk: "WEEK 4 · 商务签约", title: "年框签约与扩点", desc: "基于回测挽回金额直接抵扣首年报价，快速推动 CFO 拍板上线。" }
      ]
    }
  };

  // -------------------- 全局状态 --------------------
  const state = {
    presetId: "living",
    clientName: PRESETS.living.defaultClient,
    params: { ...PRESETS.living.defaults },
    activeTab: "tab-roi",
    openObjIndex: 0
  };

  function $(id) {
    return document.getElementById(id);
  }

  function showToast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove("show"), 2600);
  }

  function fmtWan(num) {
    if (!Number.isFinite(num)) return "0.0";
    return num.toFixed(1);
  }

  // -------------------- ROI 核心测算模型（防除零 / 防 NaN） --------------------
  function computeROI(p) {
    // 数字化后平均节省约 85% 的手工核表/整理耗时
    const efficiencyRate = 0.85;
    const annualLaborSavedHours = p.staffCount * p.hoursPerMonth * 12 * efficiencyRate;
    const annualLaborSavedWan = (annualLaborSavedHours * p.hourlyCost) / 10000;

    const annualRiskSavedWan = (p.monthlyRisk * 12 * (p.lossPreventRate / 100)) / 10000;
    const totalBenefitWan = annualLaborSavedWan + annualRiskSavedWan;
    const monthlyBenefitWan = totalBenefitWan / 12;

    const quoteWan = Math.max(0.5, Number(p.annualQuote) || 1);
    const netBenefitWan = totalBenefitWan - quoteWan;
    const roiPct = Math.round((netBenefitWan / quoteWan) * 100);
    const paybackMonths = monthlyBenefitWan > 0 ? quoteWan / monthlyBenefitWan : Infinity;

    return {
      efficiencyRate,
      annualLaborSavedHours: Math.round(annualLaborSavedHours),
      annualLaborSavedWan,
      annualRiskSavedWan,
      totalBenefitWan,
      monthlyBenefitWan,
      quoteWan,
      netBenefitWan,
      roiPct,
      paybackMonths
    };
  }

  // -------------------- 原生 SVG 12 个月回本交叉曲线 --------------------
  function renderPaybackSVG(m) {
    const W = 720;
    const H = 250;
    const padL = 56;
    const padR = 28;
    const padT = 36;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const maxVal = Math.max(m.quoteWan * 1.25, m.totalBenefitWan * 1.15, 10);
    const niceMax = Math.ceil(maxVal / 10) * 10;

    const xOf = (month) => padL + (month / 12) * plotW;
    const yOf = (val) => padT + plotH - (val / niceMax) * plotH;

    // 网格横线
    let gridHtml = "";
    for (let i = 0; i <= 4; i++) {
      const val = (niceMax / 4) * i;
      const y = yOf(val);
      gridHtml += `
        <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="${i === 0 ? "" : "3 3"}"></line>
        <text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="#64748b">${Math.round(val)}万</text>
      `;
    }

    // X 轴月份
    let xHtml = "";
    for (let mo = 0; mo <= 12; mo += 2) {
      xHtml += `<text x="${xOf(mo)}" y="${H - 12}" text-anchor="middle" font-size="11" fill="#64748b">${mo === 0 ? "启动" : mo + "月"}</text>`;
    }

    // 收益斜线（从 0 到 totalBenefitWan）及填充面积
    const endY = yOf(m.totalBenefitWan);
    const costY = yOf(m.quoteWan);
    const areaPath = `M ${xOf(0)} ${yOf(0)} L ${xOf(12)} ${endY} L ${xOf(12)} ${yOf(0)} Z`;

    // 盈亏平衡交点标注（12 个月内回本）
    let breakEvenHtml = "";
    if (m.paybackMonths > 0 && m.paybackMonths <= 12) {
      const bx = xOf(m.paybackMonths);
      const by = costY;
      // 自动调整气泡左右方向避免贴边或与红线标签重叠
      const alignRight = bx > W - 150;
      const labelX = alignRight ? bx - 10 : bx + 10;
      const anchor = alignRight ? "end" : "start";
      const labelY = by > padT + 46 ? by - 16 : by + 24;

      breakEvenHtml = `
        <line x1="${bx}" y1="${by}" x2="${bx}" y2="${yOf(0)}" stroke="#059669" stroke-width="1.4" stroke-dasharray="4 3"></line>
        <circle cx="${bx}" cy="${by}" r="6" fill="#059669" stroke="#ffffff" stroke-width="2.5"></circle>
        <rect x="${alignRight ? labelX - 108 : labelX - 4}" y="${labelY - 14}" width="112" height="22" rx="6" fill="#ecfdf5" stroke="#6ee7b7" stroke-width="1"></rect>
        <text x="${alignRight ? labelX - 52 : labelX + 52}" y="${labelY + 1}" text-anchor="middle" font-size="11" font-weight="700" fill="#047857">第 ${m.paybackMonths.toFixed(1)} 个月回本</text>
      `;
    }

    return `
      <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="12个月投入与收益回本曲线">
        <defs>
          <linearGradient id="benefitGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#10b981" stop-opacity="0.28"></stop>
            <stop offset="100%" stop-color="#10b981" stop-opacity="0.02"></stop>
          </linearGradient>
        </defs>
        <!-- 顶部图例（远离线条杜绝重叠） -->
        <g transform="translate(${padL}, 16)">
          <line x1="0" y1="-4" x2="22" y2="-4" stroke="#059669" stroke-width="3"></line>
          <text x="28" y="0" font-size="11.5" font-weight="600" fill="#0f172a">累计收益（提效+挽损：12月达 ¥${fmtWan(m.totalBenefitWan)}万）</text>
          <line x1="340" y1="-4" x2="362" y2="-4" stroke="#dc2626" stroke-width="2.5" stroke-dasharray="5 3"></line>
          <text x="368" y="0" font-size="11.5" font-weight="600" fill="#dc2626">首年总投入（¥${fmtWan(m.quoteWan)}万）</text>
        </g>

        ${gridHtml}
        <path d="${areaPath}" fill="url(#benefitGrad)"></path>
        <!-- 首年投入水平参考线 -->
        <line x1="${padL}" y1="${costY}" x2="${W - padR}" y2="${costY}" stroke="#dc2626" stroke-width="2.2" stroke-dasharray="6 4"></line>
        <!-- 累计收益曲线 -->
        <line x1="${xOf(0)}" y1="${yOf(0)}" x2="${xOf(12)}" y2="${endY}" stroke="#059669" stroke-width="3" stroke-linecap="round"></line>
        <circle cx="${xOf(12)}" cy="${endY}" r="4.5" fill="#059669"></circle>
        ${breakEvenHtml}
        ${xHtml}
      </svg>
    `;
  }

  // -------------------- 5 大高频客户异议反杀库 --------------------
  function getObjections(m, preset) {
    const pbText = Number.isFinite(m.paybackMonths) ? `${m.paybackMonths.toFixed(1)} 个月` : "12 个月以上";
    return [
      {
        title: "① 「你们一年报价要 ¥" + fmtWan(m.quoteWan) + " 万，太贵了、今年预算卡得紧！」",
        diag: "真实顾虑：不是没钱，而是担心“花钱后老板问回报答不上来”，需要你帮他把采购变成“赚钱立项”。",
        talk: "“非常理解您今年对预算的严谨控制。其实我们这套方案不是一笔纯IT成本，而是替业务止血。按贵司目前每月的人力耗时和风控敞口测算，不上线系统，每月其实都在隐性流失现金；我们也可以拆成先做 2 周低成本 POC，用真实挽回的金额去向领导申请正式预算。”",
        data: `数据反制：首年总报价 ¥${fmtWan(m.quoteWan)} 万，但全年保守可省回 ¥${fmtWan(m.totalBenefitWan)} 万（净赚 ¥${fmtWan(m.netBenefitWan)} 万），预计仅需 ${pbText} 即可回本，投资回报率 ${m.roiPct}%。`
      },
      {
        title: "② 「我们现在用 Excel 透视表加人工抽查挺好的，没必要折腾。」",
        diag: "真实顾虑：对改变现有习惯有抵触，低估了人工核表的隐性时间成本与漏检盲区。",
        talk: "“Excel 确实是最灵活的工具，特别适合小团队单月做表。但当门店/项目超过一定规模，人工 VLOOKUP 最大的隐患不是慢，而是‘只能看单表、难抓跨月规律’，而且员工离职表逻辑容易断层。我们的定位不是推翻 Excel，而是帮团队把最枯燥的核对自动化，留出时间去做高价值的沟通和整改。”",
        data: `数据反制：目前 ${state.params.staffCount} 人每月耗费约 ${state.params.staffCount * state.params.hoursPerMonth} 小时做表，按 85% 提效算全年可释放 ${m.annualLaborSavedHours} 小时（折合人力 ¥${fmtWan(m.annualLaborSavedWan)} 万）。`
      },
      {
        title: "③ 「上线新系统，下面一线员工/店长肯定嫌麻烦不配合。」",
        diag: "真实顾虑：过去买过难用的重型 SaaS 变成“领导看着爽、一线天天骂”的烂尾项目。",
        talk: "“您踩过的这个坑太典型了。所以我们坚持‘零改造、先给一线减负’的原则：一线不需要装新 App 或学复杂操作，继续导出原有表格即可；而且我们专门设计了防误杀白名单，不会乱罚正常干活的优秀员工，业务部门从抵触变成支持其实只需要看到第一次精准揪出真问题。”",
        data: `落地抓手：在「${preset.shortLabel}」场景下，先选 2–5 个配合度高的标杆点位跑通 4 周 POC，用试点成效带动全员推广。`
      },
      {
        title: "④ 「这些经营、人员和客户数据太敏感了，怕传到云端泄密。」",
        diag: "真实顾虑：法务与信息安全红线，特别是中大型国企、连锁平台与财务部门最敏感。",
        talk: "“数据安全是第一底线，这点请完全放心。首先我们支持纯本地化/私有化部署，表格在客户内网或本地浏览器解析，数据不出域；其次调用 AI 撰写汇报前，我们有严格的脱敏机制（隐藏客户手机号与敏感身份字段），只把汇总后的异常特征送去做报告润色。”",
        data: "信任加分：POC 阶段贵司仅需提供脱敏编号后的历史样本表，无需打通生产数据库接口，安全合规零风险。"
      },
      {
        title: "⑤ 「我们公司有自己的 IT 研发团队，让他们自己抽空写一个不香吗？」",
        diag: "真实顾虑：用“自研”压价或试探你们相比内部研发的不可替代性。",
        talk: "“如果贵司内部 IT 资源充裕，自研完全可行。但实际中研发往往被核心主营业务排期占满，做一个兼顾业务规则配置、防误杀逻辑、可视化看板与 AI 汇报的工作台，通常要投入 2 名研发 3–6 个月，机会成本远高于直接订阅成熟方案。您完全可以先用我们的工具 2 周上线见效，帮内部 IT 省下宝贵排期去啃核心系统。”",
        data: `成本对比：内部自研隐性人力成本常超 30–50 万元，而本方案首年总包仅 ¥${fmtWan(m.quoteWan)} 万，${pbText} 即收回投入。`
      }
    ];
  }

  // -------------------- 动态生成 1 页纸商业立项书 --------------------
  function buildProposalText(m, preset) {
    const client = state.clientName.trim() || preset.defaultClient;
    const today = new Date().toLocaleDateString("zh-CN");
    const pbText = Number.isFinite(m.paybackMonths) ? `${m.paybackMonths.toFixed(1)} 个月` : "超过 12 个月（建议优化试点范围）";

    return `【数字化提效 POC 提案与商业价值测算摘要】
呈报客户：${client}
适用行业：${preset.name}
提案日期：${today}　｜　方案版本：V1.0 极速试点版

──────────────────────────────────────────
一、核心业务痛点诊断
${preset.painSummary}

基于贵司当前规模初步调研测算：
• 参与手工核对/台账整理人员：${state.params.staffCount} 人，单人月均耗时 ${state.params.hoursPerMonth} 小时（综合时薪 ¥${state.params.hourlyCost}/h）；
• 月均潜在错漏/舞弊/返工风险敞口：约 ¥${state.params.monthlyRisk.toLocaleString()} / 月。

──────────────────────────────────────────
二、方案预期商业价值与 ROI 测算（12 个月周期）
• 首年订阅 + 实施总预算：¥${fmtWan(m.quoteWan)} 万元
• 年度人力提效释放收益：¥${fmtWan(m.annualLaborSavedWan)} 万元（累计释放 ${m.annualLaborSavedHours} 小时，提效约 85%）
• 年度风险止损挽回收益：¥${fmtWan(m.annualRiskSavedWan)} 万元（按保守挽损率 ${state.params.lossPreventRate}% 计算）
• 年度综合可量化总收益：¥${fmtWan(m.totalBenefitWan)} 万元
• 首年净收益：¥${fmtWan(m.netBenefitWan)} 万元　｜　首年 ROI：${m.roiPct}%　｜　预计回本周期：${pbText}

（注：上述数据为基于行业基准及贵司初步输入参数的保守测算，实际收益将以第 2 周脱敏数据 POC 回测结果为准。）

──────────────────────────────────────────
三、低风险 4 周极速 POC 落地路径（数据不出域、无需改造旧系统）
${preset.pocSteps.map((s) => `${s.wk}｜${s.title}：${s.desc}`).join("\n")}

──────────────────────────────────────────
四、信息安全与推进建议
1. 数据合规：支持脱敏 CSV 本地浏览器解析与私有化部署，手机号及敏感字段全程脱敏处理；
2. 下一步行动：建议于本周内安排 30 分钟业务对接会，确定 1–2 个试点门店/项目部及历史脱敏样本表，下周即输出贵司专属可视化风险试算报告。`;
  }

  // -------------------- 界面渲染 --------------------
  function syncSlidersToUI() {
    $("input-client").value = state.clientName;
    $("sl-staff").value = state.params.staffCount;
    $("sl-hours").value = state.params.hoursPerMonth;
    $("sl-cost").value = state.params.hourlyCost;
    $("sl-risk").value = state.params.monthlyRisk;
    $("sl-rate").value = state.params.lossPreventRate;
    $("sl-quote").value = state.params.annualQuote;

    $("val-staff").textContent = `${state.params.staffCount} 人`;
    $("val-hours").textContent = `${state.params.hoursPerMonth} h/月`;
    $("val-cost").textContent = `¥${state.params.hourlyCost}/h`;
    $("val-risk").textContent = `¥${(state.params.monthlyRisk / 10000).toFixed(1)} 万/月`;
    $("val-rate").textContent = `${state.params.lossPreventRate}%`;
    $("val-quote").textContent = `¥${state.params.annualQuote} 万/年`;
  }

  function renderPresets() {
    const html = Object.values(PRESETS)
      .map(
        (p) => `
        <button class="preset-btn ${p.id === state.presetId ? "active" : ""}" data-preset="${p.id}">
          <strong>${p.name}</strong>
          <span>${p.targetDesc}</span>
        </button>
      `
      )
      .join("");
    $("preset-list").innerHTML = html;
    $("preset-list").querySelectorAll(".preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pid = btn.getAttribute("data-preset");
        const preset = PRESETS[pid];
        if (!preset) return;
        state.presetId = pid;
        state.clientName = preset.defaultClient;
        state.params = { ...preset.defaults };
        state.openObjIndex = 0;
        renderPresets();
        syncSlidersToUI();
        renderAll();
        showToast(`已切换至「${preset.shortLabel}」行业模板`);
      });
    });
  }

  function renderAll() {
    const preset = PRESETS[state.presetId];
    const m = computeROI(state.params);
    const displayClient = state.clientName.trim() || preset.defaultClient;

    // 客户抬头条
    $("cb-client").textContent = `当前定制客户：${displayClient}`;
    $("cb-sub").textContent = `匹配场景：${preset.name} ｜ 年度综合可量化收益 ¥${fmtWan(m.totalBenefitWan)} 万`;
    const badge = $("cb-badge");
    if (m.paybackMonths <= 6) {
      badge.className = "pill pill-green";
      badge.textContent = `🔥 极佳立项区 · ${m.paybackMonths.toFixed(1)} 个月回本`;
    } else if (m.paybackMonths <= 12) {
      badge.className = "pill pill-amber";
      badge.textContent = `✅ 稳健回报区 · ${m.paybackMonths.toFixed(1)} 个月回本`;
    } else {
      badge.className = "pill pill-red";
      badge.textContent = `⚠️ 回本偏慢 · 建议缩小首期报价或扩大试点`;
    }

    // 4 张 KPI 卡片
    $("kpi-labor").textContent = `¥${fmtWan(m.annualLaborSavedWan)}万`;
    $("kpi-labor-desc").textContent = `全年释放约 ${m.annualLaborSavedHours} 小时（按 85% 提效）`;
    $("kpi-risk").textContent = `¥${fmtWan(m.annualRiskSavedWan)}万`;
    $("kpi-risk-desc").textContent = `按保守挽损率 ${state.params.lossPreventRate}% 折算`;
    $("kpi-roi").textContent = `${m.roiPct}%`;
    $("kpi-roi-desc").textContent = `首年净收益 ¥${fmtWan(m.netBenefitWan)} 万（总投 ¥${fmtWan(m.quoteWan)} 万）`;
    $("kpi-payback").textContent = Number.isFinite(m.paybackMonths) ? `${m.paybackMonths.toFixed(1)}个月` : "—";
    $("kpi-payback-desc").textContent = m.paybackMonths <= 12 ? "首年内即可收回全部软件与实施成本" : "当前参数下回本超 12 个月";

    // SVG 回本曲线
    $("payback-svg-wrap").innerHTML = renderPaybackSVG(m);

    // 前后对比表
    $("compare-tbody").innerHTML = preset.compareRows
      .map(
        (r) => `
        <tr>
          <td><strong>${r.dim}</strong></td>
          <td>${r.before}</td>
          <td style="color:#065f46;font-weight:500;">✅ ${r.after}</td>
        </tr>
      `
      )
      .join("");

    // 异议反杀话术库
    const objs = getObjections(m, preset);
    $("obj-list").innerHTML = objs
      .map(
        (o, idx) => `
        <div class="obj-item ${state.openObjIndex === idx ? "open" : ""}" data-obj="${idx}">
          <button class="obj-head">
            <span>${o.title}</span>
            <span>${state.openObjIndex === idx ? "▲" : "▼"}</span>
          </button>
          <div class="obj-body">
            <div class="obj-block diag"><strong>🎯 客户真实顾虑诊断：</strong>${o.diag}</div>
            <div class="obj-block talk"><strong>💬 高情商应对话术：</strong>${o.talk}</div>
            <div class="obj-block data"><strong>📊 本单数据反制弹药：</strong>${o.data}</div>
          </div>
        </div>
      `
      )
      .join("");
    $("obj-list").querySelectorAll(".obj-head").forEach((head) => {
      head.addEventListener("click", () => {
        const idx = Number(head.parentElement.getAttribute("data-obj"));
        state.openObjIndex = state.openObjIndex === idx ? -1 : idx;
        renderAll();
      });
    });

    // POC 4 周路线图
    $("poc-grid").innerHTML = preset.pocSteps
      .map(
        (s) => `
        <div class="poc-step">
          <div class="poc-wk">${s.wk}</div>
          <h4>${s.title}</h4>
          <p>${s.desc}</p>
        </div>
      `
      )
      .join("");

    // 1 页纸商业立项书
    $("proposal-paper").textContent = buildProposalText(m, preset);
  }

  function switchTab(tabId) {
    state.activeTab = tabId;
    document.querySelectorAll(".tab-btn").forEach((b) => {
      b.classList.toggle("active", b.getAttribute("data-tab") === tabId);
    });
    document.querySelectorAll(".tab-panel").forEach((p) => {
      p.classList.toggle("active", p.id === tabId);
    });
  }

  function bindEvents() {
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.getAttribute("data-tab")));
    });

    $("input-client").addEventListener("input", (e) => {
      state.clientName = e.target.value;
      renderAll();
    });

    const sliderMap = [
      { id: "sl-staff", key: "staffCount", valId: "val-staff", fmt: (v) => `${v} 人` },
      { id: "sl-hours", key: "hoursPerMonth", valId: "val-hours", fmt: (v) => `${v} h/月` },
      { id: "sl-cost", key: "hourlyCost", valId: "val-cost", fmt: (v) => `¥${v}/h` },
      { id: "sl-risk", key: "monthlyRisk", valId: "val-risk", fmt: (v) => `¥${(v / 10000).toFixed(1)} 万/月` },
      { id: "sl-rate", key: "lossPreventRate", valId: "val-rate", fmt: (v) => `${v}%` },
      { id: "sl-quote", key: "annualQuote", valId: "val-quote", fmt: (v) => `¥${v} 万/年` }
    ];

    sliderMap.forEach((s) => {
      $(s.id).addEventListener("input", (e) => {
        const val = Number(e.target.value);
        state.params[s.key] = val;
        $(s.valId).textContent = s.fmt(val);
        renderAll();
      });
    });

    $("btn-copy-proposal").addEventListener("click", () => {
      const txt = $("proposal-paper").textContent;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(
          () => showToast("已复制《客户专属商业立项书》，可直接发给老板/采购"),
          () => showToast("剪贴板受限，请手动全选复制")
        );
      } else {
        showToast("当前浏览器不支持自动复制，请手动全选 Ctrl+C");
      }
    });

    $("btn-print-proposal").addEventListener("click", () => {
      switchTab("tab-proposal");
      window.print();
    });

    $("btn-goto-proposal").addEventListener("click", () => {
      switchTab("tab-proposal");
      showToast("已生成当前客户专属 1 页纸商业立项书");
    });

    $("btn-reset").addEventListener("click", () => {
      const preset = PRESETS[state.presetId];
      state.clientName = preset.defaultClient;
      state.params = { ...preset.defaults };
      syncSlidersToUI();
      renderAll();
      showToast("已恢复当前行业默认测算参数");
    });
  }

  function init() {
    renderPresets();
    syncSlidersToUI();
    bindEvents();
    renderAll();
  }

  document.addEventListener("DOMContentLoaded", init);
})();

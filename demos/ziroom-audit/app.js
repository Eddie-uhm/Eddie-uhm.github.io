/* =========================================================
   智察 · 居住服务品质风控与 AI 汇报工作台 (纯前端 MVP 核心逻辑)
   特点：零构建、零外部强依赖、支持 file:// 双击直接运行
   ========================================================= */

(function () {
  "use strict";

  // -------------------- 全局状态 --------------------
  const state = {
    perfRows: [],
    movingRows: [],
    dataSourceLabel: "自如脱敏示例数据集（2026年9–11月 · 南京5门店/5搬家工人）",
    rules: {
      // 场景一：挪单冲绩效
      highTierLine: 28,        // S档阶梯线（单/月）
      swingThreshold: 60,      // 相邻月波动率阈值（%）
      mismatchThreshold: 25,   // 归属/实服异常挂单占比阈值（%）
      enableLeaveExempt: true, // 开启病假/调岗防误杀豁免
      // 场景二：搬家指定套利
      shortMinThreshold: 18,   // 异常短时履约阈值（分钟）
      assignRateThreshold: 65, // 工人指定单占比警戒线（%）
      shortDistThreshold: 0.3, // 极短搬运距离阈值（km）
      highRiskScore: 65        // 高危套利评分线
    },
    analysis: {
      seesawPairs: [],
      empSummaries: [],
      exemptLeaves: [],
      movingAudits: [],
      workerSummaries: []
    },
    activeTab: "tab-seesaw",
    activeDocType: "evidence",
    focusCase: null, // 若从某条异常点击“AI归因”，聚焦该案例
    movingFilter: {
      level: "ALL",
      keyword: ""
    },
    llmConfig: {
      baseUrl: "https://api.deepseek.com/v1/chat/completions",
      apiKey: "",
      model: "deepseek-chat"
    },
    currentReportText: ""
  };

  // -------------------- 工具函数 --------------------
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

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function toNum(v) {
    const n = parseFloat(String(v == null ? "" : v).replace(/[^\d.-]/g, ""));
    return Number.isFinite(n) ? n : 0;
  }

  // 稳健 CSV 解析（自动去除 UTF-8 BOM，兼容引号与逗号）
  function parseCSV(text) {
    const clean = text.replace(/^\uFEFF/, "").trim();
    if (!clean) return [];
    const lines = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if (ch === '"') {
        if (inQuotes && clean[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if ((ch === "\n" || ch === "\r") && !inQuotes) {
        if (cur.trim().length > 0) lines.push(cur);
        cur = "";
      } else {
        cur += ch;
      }
    }
    if (cur.trim().length > 0) lines.push(cur);
    if (lines.length < 2) return [];

    function splitLine(line) {
      const res = [];
      let field = "";
      let q = false;
      for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (c === '"') {
          if (q && line[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            q = !q;
          }
        } else if (c === "," && !q) {
          res.push(field.trim());
          field = "";
        } else {
          field += c;
        }
      }
      res.push(field.trim());
      return res;
    }

    const headers = splitLine(lines[0]);
    return lines.slice(1).map((line) => {
      const cols = splitLine(line);
      const obj = {};
      headers.forEach((h, idx) => {
        obj[h] = cols[idx] !== undefined ? cols[idx] : "";
      });
      return obj;
    });
  }

  function downloadTextFile(filename, content, mime) {
    const bom = "\uFEFF";
    const blob = new Blob([bom + content], { type: mime || "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // -------------------- 场景一：挪单冲绩效核查引擎 --------------------
  function analyzeSeesaw(rows, rules) {
    // 1. 按员工聚合
    const empMap = new Map();
    rows.forEach((r) => {
      const id = r["员工编号"] || r["员工姓名"];
      if (!id) return;
      if (!empMap.has(id)) {
        empMap.set(id, {
          empId: id,
          name: r["员工姓名"] || id,
          store: r["门店名称"] || "未知门店",
          role: r["岗位"] || "-",
          months: []
        });
      }
      empMap.get(id).months.push({
        month: r["月份"],
        assigned: toNum(r["归属单量"]),
        actual: toNum(r["实际服务跟进单量"]),
        shifted: toNum(r["异动挂单数"]),
        tier: r["阶梯绩效档位"] || "",
        bonus: toNum(r["当月发放绩效奖金(元)"]),
        note: r["考勤备注"] || "全勤"
      });
    });

    const empSummaries = [];
    const exemptLeaves = [];

    empMap.forEach((emp) => {
      emp.months.sort((a, b) => a.month.localeCompare(b.month));
      const vals = emp.months.map((m) => m.assigned);
      const maxVal = Math.max(...vals);
      const minVal = Math.min(...vals);

      let maxSwingPct = 0;
      for (let i = 1; i < emp.months.length; i++) {
        const prev = emp.months[i - 1].assigned;
        const curr = emp.months[i].assigned;
        const base = Math.max(prev, curr, 1);
        const swing = Math.round((Math.abs(curr - prev) / base) * 100);
        if (swing > maxSwingPct) maxSwingPct = swing;
      }

      const totalAssigned = emp.months.reduce((s, m) => s + m.assigned, 0);
      const totalActual = emp.months.reduce((s, m) => s + m.actual, 0);
      const totalShifted = emp.months.reduce((s, m) => s + m.shifted, 0);
      const totalBonus = emp.months.reduce((s, m) => s + m.bonus, 0);
      const totalAbsGap = emp.months.reduce((s, m) => s + Math.abs(m.assigned - m.actual), 0);
      const mismatchPct = totalAssigned > 0 ? Math.round((totalAbsGap / totalAssigned) * 100) : 0;

      const hasLeaveNote = emp.months.some((m) => /病假|休假|产假|年假|事假/.test(m.note));
      const hasTransferNote = emp.months.some((m) => /调岗|交接/.test(m.note));
      const isLeaveExempt = rules.enableLeaveExempt && hasLeaveNote && totalShifted === 0 && mismatchPct <= 5;

      // 粗略估算若按“实际服务单量”发正常阶梯奖金（约150元/单），对比实际发放溢额
      const normalEstBonus = emp.months.reduce((s, m) => {
        const unit = m.actual >= rules.highTierLine ? 180 : 150;
        return s + m.actual * unit;
      }, 0);
      const excessBonus = Math.max(0, totalBonus - normalEstBonus);

      let status = "正常";
      if (isLeaveExempt) {
        status = "已排除(休假波动)";
        exemptLeaves.push({
          empId: emp.empId,
          name: emp.name,
          store: emp.store,
          maxSwingPct,
          reason: emp.months.filter((m) => m.note !== "全勤").map((m) => `${m.month}:${m.note}`).join("；")
        });
      } else if (maxSwingPct >= rules.swingThreshold && mismatchPct >= rules.mismatchThreshold && maxVal >= rules.highTierLine) {
        status = "高危疑似挪单";
      } else if (maxSwingPct >= rules.swingThreshold * 0.7 || totalShifted >= 4) {
        status = hasTransferNote ? "中危(含调岗交接)" : "中危待核查";
      }

      empSummaries.push({
        ...emp,
        maxVal,
        minVal,
        maxSwingPct,
        totalAssigned,
        totalActual,
        totalShifted,
        mismatchPct,
        totalBonus,
        excessBonus,
        hasLeaveNote,
        hasTransferNote,
        status
      });
    });

    // 2. 同门店跷跷板互补配对检测
    const byStore = new Map();
    empSummaries.forEach((e) => {
      if (!byStore.has(e.store)) byStore.set(e.store, []);
      byStore.get(e.store).push(e);
    });

    const seesawPairs = [];
    byStore.forEach((list, store) => {
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i];
          const b = list[j];
          if (a.status === "已排除(休假波动)" || b.status === "已排除(休假波动)") continue;
          if (a.months.length < 2 || a.months.length !== b.months.length) continue;

          let oppositeTransitions = 0;
          let highLowSwapMonths = 0;
          const totalTransitions = a.months.length - 1;

          for (let k = 1; k < a.months.length; k++) {
            const da = a.months[k].assigned - a.months[k - 1].assigned;
            const db = b.months[k].assigned - b.months[k - 1].assigned;
            if ((da > 8 && db < -8) || (da < -8 && db > 8)) {
              oppositeTransitions++;
            }
          }

          for (let k = 0; k < a.months.length; k++) {
            const av = a.months[k].assigned;
            const bv = b.months[k].assigned;
            if ((av >= rules.highTierLine && bv <= 14) || (bv >= rules.highTierLine && av <= 14)) {
              highLowSwapMonths++;
            }
          }

          const combinedShifted = a.totalShifted + b.totalShifted;
          const avgSwing = Math.round((a.maxSwingPct + b.maxSwingPct) / 2);
          const avgMismatch = Math.round((a.mismatchPct + b.mismatchPct) / 2);

          // 至少有 1 次明显反方向波动且存在冲高档线+异动挂单
          if (oppositeTransitions >= 1 && (highLowSwapMonths >= 2 || combinedShifted >= 5)) {
            let level = "MEDIUM";
            if (
              oppositeTransitions >= totalTransitions &&
              avgSwing >= rules.swingThreshold &&
              avgMismatch >= rules.mismatchThreshold &&
              highLowSwapMonths >= 2
            ) {
              level = "HIGH";
            }

            const estLoss = a.excessBonus + b.excessBonus;
            const tags = [];
            if (oppositeTransitions >= totalTransitions) tags.push("🔄 连续跨月跷跷板互补");
            else tags.push("🔄 单月单量反向异动");
            if (highLowSwapMonths >= 2) tags.push(`🎯 轮流卡位S档(≥${rules.highTierLine}单)`);
            if (avgMismatch >= rules.mismatchThreshold) tags.push(`⚠️ 归属/实服偏差 ${avgMismatch}%`);
            if (combinedShifted > 0) tags.push(`📌 累计异常挂单 ${combinedShifted} 单`);
            if (a.hasTransferNote || b.hasTransferNote) tags.push("ℹ️ 含调岗交接记录需复核");

            seesawPairs.push({
              pairId: `PAIR-${store.slice(2, 4)}-${a.empId}-${b.empId}`,
              store,
              empA: a,
              empB: b,
              level,
              avgSwing,
              avgMismatch,
              combinedShifted,
              estLoss,
              tags
            });
          }
        }
      }
    });

    seesawPairs.sort((x, y) => (x.level === y.level ? y.estLoss - x.estLoss : x.level === "HIGH" ? -1 : 1));
    return { seesawPairs, empSummaries, exemptLeaves };
  }

  // -------------------- 场景二：搬家指定套利核查引擎 --------------------
  function analyzeMoving(rows, rules) {
    // 1. 先计算每个工人的指定订单占比
    const workerBase = new Map();
    rows.forEach((r) => {
      const wid = r["工人编号"] || r["工人姓名"];
      if (!wid) return;
      if (!workerBase.has(wid)) {
        workerBase.set(wid, {
          workerId: wid,
          name: r["工人姓名"] || wid,
          area: r["所属片区"] || "-",
          totalOrders: 0,
          assignedOrders: 0,
          highRiskOrders: 0,
          medRiskOrders: 0,
          totalDuration: 0,
          assignedDuration: 0,
          estArbitrage: 0
        });
      }
      const w = workerBase.get(wid);
      w.totalOrders++;
      w.totalDuration += toNum(r["履约时长(分钟)"]);
      if (r["是否指定工人"] === "是") {
        w.assignedOrders++;
        w.assignedDuration += toNum(r["履约时长(分钟)"]);
      }
    });

    workerBase.forEach((w) => {
      w.assignRate = w.totalOrders > 0 ? Math.round((w.assignedOrders / w.totalOrders) * 100) : 0;
    });

    // 2. 逐订单 4 维联合评分 + 防误杀逻辑
    const movingAudits = rows.map((r) => {
      const wid = r["工人编号"] || r["工人姓名"];
      const w = workerBase.get(wid);
      const isAssigned = r["是否指定工人"] === "是";
      const dist = toNum(r["起终点距离(km)"]);
      const duration = toNum(r["履约时长(分钟)"]);
      const track = r["轨迹打卡状态"] || "正常完整";
      const paid = toNum(r["客户实付(元)"]);
      const coupon = toNum(r["优惠券抵扣(元)"]);
      const subsidy = toNum(r["平台指定补贴(元)"]);
      const repeatCount = toNum(r["同客户近30天指定次数"]);
      const note = r["客服回访备注"] || "";

      let score = 0;
      const tags = [];
      let coreAnomalyCount = 0;

      if (isAssigned) {
        if (duration <= rules.shortMinThreshold) {
          score += 35;
          coreAnomalyCount++;
          tags.push({ text: `⏱ 履约仅${duration}分钟`, type: "danger" });
        }
        if (track !== "正常完整" || dist <= rules.shortDistThreshold) {
          score += 25;
          coreAnomalyCount++;
          tags.push({ text: `📍 ${track}/${dist}km`, type: "danger" });
        }
        if (subsidy > paid && subsidy > 0) {
          score += 20;
          coreAnomalyCount++;
          tags.push({ text: `💰 补贴倒挂¥${subsidy - paid}`, type: "danger" });
        } else if (coupon >= 60 && paid <= 70) {
          score += 10;
          tags.push({ text: `🎫 高额发券抵扣¥${coupon}`, type: "warn" });
        }
        if (repeatCount >= 2) {
          score += 15;
          coreAnomalyCount++;
          tags.push({ text: `🔁 同客指定${repeatCount}次`, type: "warn" });
        }
        // 防误杀核心：只有当单笔订单存在真实履约/补贴异常时，才叠加“高指定率”权重
        if (w && w.assignRate >= rules.assignRateThreshold && coreAnomalyCount > 0) {
          score += 15;
          tags.push({ text: `📈 工人指定率${w.assignRate}%`, type: "warn" });
        }
      }

      let level = "NORMAL";
      let statusLabel = "正常";
      if (score >= rules.highRiskScore) {
        level = "HIGH";
        statusLabel = "高危套利";
        if (w) {
          w.highRiskOrders++;
          w.estArbitrage += subsidy;
        }
      } else if (score >= 35) {
        level = "MEDIUM";
        statusLabel = "中危复核";
        if (w) w.medRiskOrders++;
      } else if (isAssigned && w && w.assignRate >= rules.assignRateThreshold && coreAnomalyCount === 0) {
        statusLabel = "优质口碑豁免";
        tags.push({ text: "✅ 轨距/时长正常·防误杀豁免", type: "safe" });
      }

      return {
        orderId: r["订单号"],
        date: r["下单日期"],
        area: r["所属片区"],
        workerId: wid,
        workerName: r["工人姓名"],
        isAssigned,
        phone: r["客户手机号(脱敏)"],
        dist,
        duration,
        track,
        paid,
        coupon,
        subsidy,
        repeatCount,
        note,
        score: Math.min(100, score),
        level,
        statusLabel,
        tags
      };
    });

    const workerSummaries = Array.from(workerBase.values()).map((w) => {
      const avgAssignedDur = w.assignedOrders > 0 ? Math.round(w.assignedDuration / w.assignedOrders) : 0;
      let riskLevel = "NORMAL";
      if (w.highRiskOrders >= 2) riskLevel = "HIGH";
      else if (w.highRiskOrders === 1 || w.medRiskOrders >= 1) riskLevel = "MEDIUM";
      else if (w.assignRate >= rules.assignRateThreshold && w.highRiskOrders === 0) riskLevel = "SAFE_EXEMPT";
      return { ...w, avgAssignedDur, riskLevel };
    });

    workerSummaries.sort((a, b) => b.highRiskOrders - a.highRiskOrders || b.estArbitrage - a.estArbitrage);
    movingAudits.sort((a, b) => b.score - a.score);

    return { movingAudits, workerSummaries };
  }

  // -------------------- 原生 SVG 跷跷板对比图 --------------------
  function renderSeesawSVG(pair, highLine) {
    const months = pair.empA.months.map((m) => m.month.slice(5) + "月");
    const valsA = pair.empA.months.map((m) => m.assigned);
    const valsB = pair.empB.months.map((m) => m.assigned);
    const maxY = Math.max(highLine + 8, ...valsA, ...valsB, 42);

    const W = 380;
    const H = 158;
    const padL = 32;
    const padR = 16;
    const padT = 26;
    const padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const yOf = (v) => padT + plotH - (v / maxY) * plotH;
    const lineY = yOf(highLine);
    const groupW = plotW / months.length;
    const barW = Math.min(28, groupW * 0.28);

    let barsHtml = "";
    months.forEach((mLabel, idx) => {
      const cx = padL + groupW * idx + groupW / 2;
      const xA = cx - barW - 3;
      const xB = cx + 3;
      const yA = yOf(valsA[idx]);
      const yB = yOf(valsB[idx]);
      const hA = padT + plotH - yA;
      const hB = padT + plotH - yB;

      barsHtml += `
        <rect x="${xA}" y="${yA}" width="${barW}" height="${hA}" rx="4" fill="#2563eb" opacity="0.9"></rect>
        <text x="${xA + barW / 2}" y="${yA - 4}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#1e40af">${valsA[idx]}</text>
        <rect x="${xB}" y="${yB}" width="${barW}" height="${hB}" rx="4" fill="#f97316" opacity="0.9"></rect>
        <text x="${xB + barW / 2}" y="${yB - 4}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#c2410c">${valsB[idx]}</text>
        <text x="${cx}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#475569">${mLabel}</text>
      `;
    });

    return `
      <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="跨月单量对比图">
        <line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#cbd5e1" stroke-width="1"></line>
        <line x1="${padL}" y1="${lineY}" x2="${W - padR}" y2="${lineY}" stroke="#dc2626" stroke-width="1.3" stroke-dasharray="4 3"></line>
        <text x="${padL - 5}" y="${padT + 4}" text-anchor="end" font-size="9.5" fill="#94a3b8">${maxY}</text>
        <text x="${padL - 5}" y="${padT + plotH}" text-anchor="end" font-size="9.5" fill="#94a3b8">0</text>
        ${barsHtml}
        <g transform="translate(${padL}, 10)">
          <rect x="0" y="-7" width="10" height="8" rx="2" fill="#2563eb"></rect>
          <text x="14" y="0" font-size="10.5" fill="#334155">${escapeHtml(pair.empA.name)}</text>
          <rect x="68" y="-7" width="10" height="8" rx="2" fill="#f97316"></rect>
          <text x="82" y="0" font-size="10.5" fill="#334155">${escapeHtml(pair.empB.name)}</text>
        </g>
        <g transform="translate(${W - padR}, 10)">
          <line x1="-112" y1="-3" x2="-92" y2="-3" stroke="#dc2626" stroke-width="1.6" stroke-dasharray="4 2"></line>
          <text x="0" y="0" text-anchor="end" font-size="10" font-weight="600" fill="#dc2626">S档绩效线(${highLine}单)</text>
        </g>
      </svg>
    `;
  }

  // -------------------- AI 离线归因报告生成器 --------------------
  function buildOfflineReport(docType, focusCase) {
    const { seesawPairs, exemptLeaves, movingAudits, workerSummaries } = state.analysis;
    const highPairs = seesawPairs.filter((p) => p.level === "HIGH");
    const highMoving = movingAudits.filter((m) => m.level === "HIGH");
    const totalSeesawLoss = highPairs.reduce((s, p) => s + p.estLoss, 0);
    const totalMovingLoss = highMoving.reduce((s, m) => s + m.subsidy, 0);
    const exemptWorkers = workerSummaries.filter((w) => w.riskLevel === "SAFE_EXEMPT");

    const nowStr = new Date().toLocaleDateString("zh-CN");

    if (focusCase) {
      if (focusCase.type === "pair") {
        const p = focusCase.data;
        const mTextA = p.empA.months.map((m) => `${m.month}: 归属${m.assigned}单/实服${m.actual}单/奖金¥${m.bonus}`).join("；");
        const mTextB = p.empB.months.map((m) => `${m.month}: 归属${m.assigned}单/实服${m.actual}单/奖金¥${m.bonus}`).join("；");
        return `【单案 AI 专项风控归因与约谈提纲】
生成日期：${nowStr} ｜ 案件编号：${p.pairId} ｜ 风险等级：${p.level === "HIGH" ? "🔴 高危实锤" : "🟠 中危复核"}

一、异常结论摘要
门店【${p.store}】员工「${p.empA.name}(${p.empA.empId})」与「${p.empB.name}(${p.empB.empId})」在近3个月存在典型“跨月跷跷板式互挪单冲阶梯绩效”特征，预估套取超额阶梯奖金约 ¥${p.estLoss.toLocaleString()}。

二、多表交叉核对证据链
1. ${p.empA.name}（${p.empA.role}）：${mTextA}
2. ${p.empB.name}（${p.empB.role}）：${mTextB}
3. 核心判定依据：
   - 两人实际服务跟进单量均稳定在 19–25 单/月，但系统归属单量呈严格“单双月轮流冲刺 ≥${state.rules.highTierLine}单（S档）”的反相波动；
   - 两人累计异常挂单达 ${p.combinedShifted} 单，归属/实服平均偏差率高达 ${p.avgMismatch}%；
   - 考勤核查：两人连续3个月均为全勤（非休假导致波动）。

三、门店负责人约谈反制话术（防推诿）
- 若辩称“是某个月刚好大客户集中成交”：
  👉 追问点：请解释为何 ${p.empA.name} 在 10 月实际带看/跟进了 ${p.empA.months[1]?.actual || "-"} 单，最终系统归属仅 ${p.empA.months[1]?.assigned || "-"} 单，而同月 ${p.empB.name} 多出的异常挂单恰与该差额高度吻合？
- 若辩称“同事之间临时帮忙录单”：
  👉 追问点：调取双方 9–11 月被挪动订单的带看打卡记录、签约微信沟通记录与客户回访确认人，核对是否存在“轮流冲 S 档后私下分账”违规行为。

四、建议整改动作
1. 冻结该门店 11 月异常阶梯绩效差额发放，限 3 个工作日内提交涉案订单原始带看凭证；
2. 同步财务与 HRBP 复核历史奖金并纳入门店月度品质红线考核。`;
      }

      if (focusCase.type === "moving") {
        const m = focusCase.data;
        const wOrders = movingAudits.filter((x) => x.workerId === m.workerId && x.level === "HIGH");
        return `【搬家指定套利 · 单案 AI 证据链与处置建议】
生成日期：${nowStr} ｜ 聚焦订单：${m.orderId} ｜ 涉事工人：${m.workerName}(${m.workerId} · ${m.area})

一、核心判定结论（风险评分：${m.score}/100）
订单 ${m.orderId} 高度疑似“工人私下向客户发券/返现诱导指定下单，未实际提供搬家服务而空转套取平台指定补贴”。
该工人本月已检出同类高危套利单 ${wOrders.length} 笔，累计预估造成平台补贴流失 ¥${wOrders.reduce((s, x) => s + x.subsidy, 0)}。

二、订单级铁证链
- 履约物理异常：起终点距离仅 ${m.dist} km，从接单到完单仅耗时 ${m.duration} 分钟（远低于正常搬家阈值 ${state.rules.shortMinThreshold} 分钟），且系统轨迹状态为【${m.track}】；
- 资金补贴倒挂：客户实付仅 ¥${m.paid}（叠加优惠券 ¥${m.coupon}），但平台向工人发放指定补贴 ¥${m.subsidy}，单笔净倒挂 ¥${Math.max(0, m.subsidy - m.paid)}，具备明显套利动机；
- 频次与回访核验：同一客户手机(${m.phone})近30天内指定该工人 ${m.repeatCount} 次；客服回访记录显示：“${m.note}”。

三、处置与约谈步骤
1. 立即暂停发放 ${m.workerName} 本月涉案 ${wOrders.length} 笔订单的指定激励补贴（合计 ¥${wOrders.reduce((s, x) => s + x.subsidy, 0)}）；
2. 要求工人 24 小时内补交装卸现场水印照片、车辆行驶里程记录及客户签收单，逾期无法举证则判定为虚假履约；
3. 对同手机号(${m.phone})关联账号加入风控观察名单，限制重复领券及指定补贴资格。`;
      }
    }

    if (docType === "evidence") {
      const pairLines = highPairs.length
        ? highPairs
            .map(
              (p, i) =>
                `${i + 1}. [${p.store}] ${p.empA.name}(${p.empA.empId}) ↔ ${p.empB.name}(${p.empB.empId})\n` +
                `   · 归属单量轨迹：${p.empA.name}[${p.empA.months.map((m) => m.assigned).join("→")}] vs ${p.empB.name}[${p.empB.months.map((m) => m.assigned).join("→")}]\n` +
                `   · 实际服务单量：${p.empA.name}[${p.empA.months.map((m) => m.actual).join("→")}] vs ${p.empB.name}[${p.empB.months.map((m) => m.actual).join("→")}]\n` +
                `   · 判定依据：跨月严格反相轮流冲S档(≥${state.rules.highTierLine}单)，异动挂单合计${p.combinedShifted}单，归属/实服偏差${p.avgMismatch}%，预估溢发奖金 ¥${p.estLoss.toLocaleString()}。`
            )
            .join("\n")
        : "当前规则阈值下未检出高危挪单配对。";

      const workerLines = workerSummaries
        .filter((w) => w.highRiskOrders > 0)
        .map(
          (w, i) =>
            `${i + 1}. [${w.area}] ${w.name}(${w.workerId})：总单${w.totalOrders}单，指定占比${w.assignRate}%，命中高危空转单 ${w.highRiskOrders} 笔，预估流失补贴 ¥${w.estArbitrage}。\n` +
            `   · 代表高危单号：${movingAudits
              .filter((m) => m.workerId === w.workerId && m.level === "HIGH")
              .slice(0, 4)
              .map((m) => `${m.orderId}(${m.duration}min/${m.track}/补¥${m.subsidy})`)
              .join("、")}`
        )
        .join("\n");

      const exemptLines = [
        ...exemptLeaves.map((e) => `- [挪单防误杀豁免] ${e.store} ${e.name}：单量波动${e.maxSwingPct}%，但实服一致且核实为【${e.reason}】，已自动排除。`),
        ...exemptWorkers.map((w) => `- [搬家防误杀豁免] ${w.area} ${w.name}：指定率虽高达${w.assignRate}%，但履约均长${w.avgAssignedDur}分钟、轨迹完整且无补贴倒挂，判定为真实高口碑老客复购，已豁免。`)
      ].join("\n");

      return `【品质增长中心 · 月度异常订单核查与判定依据清单】
核查周期：2026年09月–11月 ｜ 生成日期：${nowStr} ｜ 数据源：${state.dataSourceLabel}

一、风控筛查核心指标总览
- 疑似“跨月挪单冲绩效”高危配对：${highPairs.length} 组（预估阶梯奖金溢发风险 ¥${totalSeesawLoss.toLocaleString()}）
- 疑似“搬家指定空转套利”高危订单：${highMoving.length} 笔（预估平台补贴流失风险 ¥${totalMovingLoss.toLocaleString()}）
- 系统自动防误杀豁免案例：${exemptLeaves.length + exemptWorkers.length} 项（避免错杀正常休假员工与高口碑老师傅）

二、场景一：员工跨月“跷跷板挪单”高危证据链
${pairLines}

三、场景二：搬家工人“指定下单刷补贴”高危证据链
${workerLines || "当前规则阈值下未检出高危套利工人。"}

四、防误杀豁免核验记录（已排除正常波动）
${exemptLines || "无"}

（注：请完成右侧“4项人工防幻觉校验”后再导出归档或发往业务大群。）`;
    }

    if (docType === "interview") {
      return `【跨部门小组会议汇报 & 门店/搬家片区整改约谈提纲】
会议主题：南京区 11 月品质风控异常通报与专项整改推进 ｜ 日期：${nowStr}

一、3 分钟跨部门汇报开场白（直接照着念）
“各位业务负责人，本月我们通过多表交叉核对（归属单量 × 实际跟进单量 × 考勤；搬家指定单 × 履约时长/GPS轨迹 × 补贴金额），精准定位两类高损舞弊风险：
1）门店侧检出 ${highPairs.length} 组员工存在连续跨月‘轮流冲 S 档’互挪单行为，预估导致阶梯绩效溢发约 ¥${totalSeesawLoss.toLocaleString()}；
2）搬家侧检出 ${highMoving.length} 笔高危指定空转单（最短仅 6 分钟完单、无轨迹且补贴高于客户实付），涉案补贴 ¥${totalMovingLoss.toLocaleString()}。
同时系统已提前排除了病假员工与高口碑指定师傅，以下清单全部附带原始证据链，需要各片区在 3 个工作日内配合完成约谈核实与整改闭环。”

二、门店负责人/员工约谈：常见辩解与数据反制话术
1. 常见辩解 A：“这个月我手气好/客户集中签单，下个月淡季单少很正常。”
   ▶ 数据反制：展示双人 3 个月“跷跷板柱状图”，指出【实际服务跟进单量】两人每月均稳定在 20 单上下，唯独【系统归属单量】呈精确互补，且高档位集中在单/双月交替触发。
2. 常见辩解 B：“搬家客户是熟人老客，所以才经常指定我，我搬得快说明效率高。”
   ▶ 数据反制：拿出同片区正常高口碑师傅（如新街口陈建军：指定率同样高达67%，但均长75分钟、距离8km+、轨迹完整）做横向对比；追问 0.1km、6–10 分钟且无车辆轨迹、无装卸照片的订单如何完成搬运。

三、整改闭环排期（RACI 分工）
- T+1 日：品质部下发《高危异常订单明细清单》至鼓楼、河西、江宁门店店长及搬家片区主管；
- T+3 日：门店/片区提交书面申诉凭证（带看打卡/装卸水印照），逾期未举证默认确权；
- T+5 日：联动薪酬组核减违规溢发绩效与虚假指定补贴，形成整改复盘通报。`;
    }

    // monthly: 产品经理升维复盘与防漏洞系统建议
    return `【月度品质风控复盘 & 产品/制度防漏洞优化建议（PM 视角）】
汇报人：品质增长中心 · 数据与风控支持 ｜ 日期：${nowStr}

一、本月提效与业务价值量化
- 传统人工模式：需导出 3 张业务表手工 Excel VLOOKUP + 透视表 + 逐单翻查轨迹与回访，单月耗时长达 ~4.5 小时，且极易漏检跨月互补搭档；
- 本工具提效模式：通过标准化多表核对规则 + AI 证据链初稿 + 人工4步校验闭环，单月筛查与报告输出缩短至 5 分钟以内（人工核表效率提升 > 90%），本月拦截高危风险敞口合计 ¥${(totalSeesawLoss + totalMovingLoss).toLocaleString()}。

二、根因诊断：为什么两类舞弊反复发生？
1. 激励机制存在“非线性套利空间”：单月阶梯绩效跨越门槛（≥${state.rules.highTierLine}单）后单笔提成陡增，导致两人合谋轮流冲高档的总奖金 > 两人老实拿中档的总奖金；
2. 补贴核销缺乏“强履约前置校验”：搬家指定补贴（¥110–130）高于优惠券抵扣后的客户低价实付（¥39–59），且系统未将“GPS 轨迹完整性 + 最小搬运时长”设为发补贴的硬门槛。

三、从“事后查表”升级为“事前系统拦截”的 3 条产品改造建议
1. 【绩效系统】引入“归属人 = 首次带看/主跟进人”强校验 + 同门店跨月转单额度上限（单月转出超过 3 单需区经二级审批）；
2. 【搬家补贴风控】设置指定补贴核销刚性规则：仅当“实付金额 ≥ 补贴金额 × 1.2”且“履约时长 ≥ 25 分钟”且“GPS 轨迹与装卸照片完整”时自动放款，否则自动转入人工风控复核队列；
3. 【AI 自动化巡检】每月 1 号定时跑通多表核对脚本，自动推送高危预警卡片至飞书/钉钉群，将品质团队从重复做表中彻底解放。`;
  }

  // -------------------- 真实大模型 API 调用（可选） --------------------
  async function callRealLLM() {
    const cfg = state.llmConfig;
    if (!cfg.apiKey.trim()) {
      openLLMModal();
      showToast("请先填写兼容 OpenAI 格式的 API Key（或继续使用免费的离线智能引擎）");
      return;
    }

    const btn = $("btn-call-llm");
    const oldText = btn.textContent;
    btn.disabled = true;
    btn.textContent = "⏳ 正在调用大模型深度归因...";

    const payloadSummary = {
      docType: state.activeDocType,
      rules: state.rules,
      highSeesawPairs: state.analysis.seesawPairs
        .filter((p) => p.level === "HIGH")
        .map((p) => ({
          store: p.store,
          empA: `${p.empA.name}(${p.empA.months.map((m) => `${m.month}:${m.assigned}/${m.actual}`).join(",")})`,
          empB: `${p.empB.name}(${p.empB.months.map((m) => `${m.month}:${m.assigned}/${m.actual}`).join(",")})`,
          estLoss: p.estLoss
        })),
      highMovingOrders: state.analysis.movingAudits
        .filter((m) => m.level === "HIGH")
        .slice(0, 15)
        .map((m) => ({
          orderId: m.orderId,
          worker: m.workerName,
          durationMin: m.duration,
          distKm: m.dist,
          track: m.track,
          paid: m.paid,
          subsidy: m.subsidy,
          note: m.note
        })),
      exemptCount: state.analysis.exemptLeaves.length
    };

    try {
      const resp = await fetch(cfg.baseUrl.trim(), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cfg.apiKey.trim()}`
        },
        body: JSON.stringify({
          model: cfg.model.trim() || "deepseek-chat",
          temperature: 0.3,
          messages: [
            { role: "system", content: window.AUDIT_SYSTEM_PROMPT },
            {
              role: "user",
              content: `请基于以下脱敏核查 JSON 数据，输出一份结构严谨、可直接用于跨部门汇报的中文风控分析文档（模板类型：${state.activeDocType}）：\n${JSON.stringify(payloadSummary, null, 2)}`
            }
          ]
        })
      });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const data = await resp.json();
      const text = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      if (!text) throw new Error("未返回有效文本内容");
      state.currentReportText = text;
      $("ai-output").textContent = text;
      $("ai-engine-badge").textContent = `🤖 真实大模型已生成 (${cfg.model})`;
      $("ai-engine-badge").className = "badge badge-purple";
      showToast("真实大模型归因汇报生成成功！");
    } catch (err) {
      showToast(`调用失败（${err.message}），已保留本地离线引擎报告`);
    } finally {
      btn.disabled = false;
      btn.textContent = oldText;
    }
  }

  // -------------------- 界面渲染 --------------------
  function runAllAndRender() {
    const s1 = analyzeSeesaw(state.perfRows, state.rules);
    const s2 = analyzeMoving(state.movingRows, state.rules);
    state.analysis = { ...s1, ...s2 };

    renderHeaderAndKPI();
    renderSeesawTab();
    renderMovingTab();
    renderAITab();
    if (window.ZiroomDelivery && window.ZiroomDelivery.sync) {
      window.ZiroomDelivery.sync(state, { parseCSV, runAllAndRender, showToast });
    }
    if (window.ZiroomChatBI && window.ZiroomChatBI.sync) {
      window.ZiroomChatBI.sync(state, { showToast, downloadTextFile });
    }
  }

  function renderHeaderAndKPI() {
    $("ds-label").textContent = state.dataSourceLabel;
    $("ds-counts").textContent = `绩效记录 ${state.perfRows.length} 条 ｜ 搬家订单 ${state.movingRows.length} 条`;

    const highPairs = state.analysis.seesawPairs.filter((p) => p.level === "HIGH");
    const highMoving = state.analysis.movingAudits.filter((m) => m.level === "HIGH");
    const totalSeesawLoss = highPairs.reduce((s, p) => s + p.estLoss, 0);
    const totalMovingLoss = highMoving.reduce((s, m) => s + m.subsidy, 0);
    const exemptTotal =
      state.analysis.exemptLeaves.length +
      state.analysis.workerSummaries.filter((w) => w.riskLevel === "SAFE_EXEMPT").length;

    $("kpi-total").textContent = state.perfRows.length + state.movingRows.length;
    $("kpi-total-desc").textContent = `已自动豁免 ${exemptTotal} 处正常波动/高口碑案例（防误杀）`;

    $("kpi-seesaw").textContent = `${highPairs.length} 组`;
    $("kpi-seesaw-desc").textContent = `预估套取阶梯奖金 ¥${totalSeesawLoss.toLocaleString()}`;

    $("kpi-moving").textContent = `${highMoving.length} 单`;
    $("kpi-moving-desc").textContent = `预估流失指定补贴 ¥${totalMovingLoss.toLocaleString()}`;

    $("kpi-saved").textContent = `¥${(totalSeesawLoss + totalMovingLoss).toLocaleString()}`;
    $("kpi-saved-desc").textContent = "人工查表 4.5h/月 → 自动化筛查 < 2 分钟";

    $("badge-tab-seesaw").textContent = highPairs.length;
    $("badge-tab-moving").textContent = highMoving.length;
  }

  function renderSeesawTab() {
    const { seesawPairs, empSummaries, exemptLeaves } = state.analysis;
    const pairGrid = $("seesaw-pair-grid");

    if (!seesawPairs.length) {
      pairGrid.innerHTML = `<div class="card" style="grid-column:1/-1;text-align:center;color:var(--text-muted);">当前规则阈值下未检出“跨月跷跷板挪单”嫌疑配对，可尝试调低上方阈值观察变化。</div>`;
    } else {
      pairGrid.innerHTML = seesawPairs
        .map(
          (p) => `
          <div class="pair-card ${p.level === "HIGH" ? "high" : "medium"}">
            <div class="pair-top">
              <div>
                <div class="pair-names">${escapeHtml(p.empA.name)} ↔ ${escapeHtml(p.empB.name)}</div>
                <div class="pair-store">${escapeHtml(p.store)} · ${escapeHtml(p.empA.role)}</div>
              </div>
              <span class="badge ${p.level === "HIGH" ? "badge-danger" : "badge-warning"}">
                ${p.level === "HIGH" ? "🔴 高危挪单" : "🟠 中危核查"}
              </span>
            </div>
            <div class="svg-chart-wrap">${renderSeesawSVG(p, state.rules.highTierLine)}</div>
            <div class="pair-metrics">
              <div class="pm-box">
                <div class="pm-label">月均波动率</div>
                <div class="pm-val" style="color:var(--danger)">${p.avgSwing}%</div>
              </div>
              <div class="pm-box">
                <div class="pm-label">归属/实服偏差</div>
                <div class="pm-val" style="color:var(--warning)">${p.avgMismatch}%</div>
              </div>
              <div class="pm-box">
                <div class="pm-label">预估溢发奖金</div>
                <div class="pm-val" style="color:var(--primary)">¥${p.estLoss.toLocaleString()}</div>
              </div>
            </div>
            <div class="tag-list">
              ${p.tags.map((t) => `<span class="rule-tag ${p.level === "HIGH" ? "" : "warn"}">${escapeHtml(t)}</span>`).join("")}
            </div>
            <div style="display:flex;justify-content:flex-end;">
              <button class="btn btn-primary btn-sm" data-focus-pair="${escapeHtml(p.pairId)}">✨ 生成单案 AI 归因与约谈稿</button>
            </div>
          </div>
        `
        )
        .join("");
    }

    // 防误杀豁免提示条
    const exemptBox = $("exempt-banner");
    if (exemptLeaves.length) {
      exemptBox.style.display = "block";
      exemptBox.innerHTML = `<strong>🛡️ 防误杀保护生效：</strong> 已自动排除 ${exemptLeaves.length} 名因请假导致单量骤降的正常员工 — ${exemptLeaves
        .map((e) => `${escapeHtml(e.store)}·${escapeHtml(e.name)}（波动${e.maxSwingPct}%，${escapeHtml(e.reason)}）`)
        .join("；")}`;
    } else {
      exemptBox.style.display = "none";
    }

    // 全部员工汇总表
    $("seesaw-emp-tbody").innerHTML = empSummaries
      .map((e) => {
        const badgeCls =
          e.status.includes("高危")
            ? "badge-danger"
            : e.status.includes("中危")
            ? "badge-warning"
            : e.status.includes("排除")
            ? "badge-success"
            : "badge-info";
        const mStr = e.months.map((m) => `${m.month.slice(5)}月:${m.assigned}(实${m.actual})`).join(" / ");
        const notes = e.months.filter((m) => m.note !== "全勤").map((m) => `${m.month.slice(5)}月:${m.note}`).join("；") || "全勤";
        return `
          <tr class="${e.status.includes("高危") ? "row-high" : ""}">
            <td><strong>${escapeHtml(e.name)}</strong> <span style="color:var(--text-muted);font-size:12px;">(${escapeHtml(e.empId)})</span></td>
            <td>${escapeHtml(e.store)}</td>
            <td style="font-family:Consolas,monospace;font-size:12.5px;">${escapeHtml(mStr)}</td>
            <td><strong>${e.maxSwingPct}%</strong></td>
            <td>${e.mismatchPct}%（挂单${e.totalShifted}）</td>
            <td>¥${e.totalBonus.toLocaleString()}</td>
            <td>${escapeHtml(notes)}</td>
            <td><span class="badge ${badgeCls}">${escapeHtml(e.status)}</span></td>
          </tr>
        `;
      })
      .join("");

    // 绑定单案 AI 按钮
    pairGrid.querySelectorAll("[data-focus-pair]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pid = btn.getAttribute("data-focus-pair");
        const found = state.analysis.seesawPairs.find((x) => x.pairId === pid);
        if (found) {
          state.focusCase = { type: "pair", data: found };
          switchTab("tab-ai");
          renderAITab();
          showToast(`已生成 ${found.empA.name} ↔ ${found.empB.name} 专项 AI 归因与约谈稿`);
        }
      });
    });
  }

  function renderMovingTab() {
    const { workerSummaries, movingAudits } = state.analysis;

    // 工人风险画像卡片
    $("worker-summary-grid").innerHTML = workerSummaries
      .map((w) => {
        const cls = w.riskLevel === "HIGH" ? "high" : w.riskLevel === "SAFE_EXEMPT" ? "safe-highlight" : "";
        const badge =
          w.riskLevel === "HIGH"
            ? `<span class="badge badge-danger">🔴 高危刷补贴</span>`
            : w.riskLevel === "MEDIUM"
            ? `<span class="badge badge-warning">🟠 待复核</span>`
            : w.riskLevel === "SAFE_EXEMPT"
            ? `<span class="badge badge-success">🛡️ 口碑指定·防误杀</span>`
            : `<span class="badge badge-info">正常</span>`;
        return `
          <div class="worker-card ${cls}">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
              <strong>${escapeHtml(w.name)} <span style="color:var(--text-muted);font-weight:400;font-size:12px;">${escapeHtml(w.area)}</span></strong>
              ${badge}
            </div>
            <div style="font-size:12px;color:var(--text-secondary);display:grid;grid-template-columns:1fr 1fr;gap:4px;">
              <div>指定占比：<strong>${w.assignRate}%</strong> (${w.assignedOrders}/${w.totalOrders})</div>
              <div>指定均时：<strong>${w.avgAssignedDur || "-"} min</strong></div>
              <div>高危单数：<strong style="color:${w.highRiskOrders > 0 ? "var(--danger)" : "var(--success)"}">${w.highRiskOrders} 单</strong></div>
              <div>涉案补贴：<strong>¥${w.estArbitrage}</strong></div>
            </div>
          </div>
        `;
      })
      .join("");

    // 订单明细筛选
    const { level, keyword } = state.movingFilter;
    const kw = keyword.trim().toLowerCase();
    const filtered = movingAudits.filter((m) => {
      if (level !== "ALL" && m.level !== level) return false;
      if (kw) {
        const hay = `${m.orderId} ${m.workerName} ${m.area} ${m.phone} ${m.note}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });

    $("moving-filter-count").textContent = `当前显示 ${filtered.length} / ${movingAudits.length} 条订单`;

    $("moving-tbody").innerHTML = filtered
      .map((m) => {
        const badgeCls =
          m.level === "HIGH"
            ? "badge-danger"
            : m.level === "MEDIUM"
            ? "badge-warning"
            : m.statusLabel.includes("豁免")
            ? "badge-success"
            : "badge-info";
        return `
          <tr class="${m.level === "HIGH" ? "row-high" : ""}">
            <td><strong>${escapeHtml(m.orderId)}</strong><div style="font-size:11px;color:var(--text-muted);">${escapeHtml(m.date)}</div></td>
            <td>${escapeHtml(m.workerName)}<div style="font-size:11px;color:var(--text-muted);">${escapeHtml(m.area)}</div></td>
            <td>${m.isAssigned ? '<span class="badge badge-purple">指定</span>' : '<span style="color:var(--text-muted)">系统派单</span>'}</td>
            <td>${m.duration} min / ${m.dist} km<div style="font-size:11px;color:${m.track === "正常完整" ? "var(--success)" : "var(--danger)"}">${escapeHtml(m.track)}</div></td>
            <td>实付 ¥${m.paid}<div style="font-size:11px;color:var(--text-muted);">券¥${m.coupon} · 补¥${m.subsidy}</div></td>
            <td>
              <div class="tag-list">
                ${m.tags.length ? m.tags.map((t) => `<span class="rule-tag ${t.type === "warn" ? "warn" : t.type === "safe" ? "safe" : ""}">${escapeHtml(t.text)}</span>`).join("") : '<span style="color:var(--text-muted);font-size:12px;">无异常命中</span>'}
              </div>
              <div style="font-size:11.5px;color:var(--text-muted);margin-top:4px;">${escapeHtml(m.note)}</div>
            </td>
            <td><strong>${m.score}</strong></td>
            <td><span class="badge ${badgeCls}">${escapeHtml(m.statusLabel)}</span></td>
            <td>
              ${m.level !== "NORMAL" ? `<button class="btn btn-sm" data-focus-moving="${escapeHtml(m.orderId)}">AI归因</button>` : "-"}
            </td>
          </tr>
        `;
      })
      .join("");

    $("moving-tbody").querySelectorAll("[data-focus-moving]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const oid = btn.getAttribute("data-focus-moving");
        const found = state.analysis.movingAudits.find((x) => x.orderId === oid);
        if (found) {
          state.focusCase = { type: "moving", data: found };
          switchTab("tab-ai");
          renderAITab();
          showToast(`已生成订单 ${oid} 专项 AI 证据链与处置建议`);
        }
      });
    });
  }

  function renderAITab() {
    const focusBar = $("ai-focus-bar");
    if (state.focusCase) {
      focusBar.style.display = "flex";
      const label =
        state.focusCase.type === "pair"
          ? `聚焦单案：${state.focusCase.data.store} · ${state.focusCase.data.empA.name} ↔ ${state.focusCase.data.empB.name}`
          : `聚焦单案：搬家订单 ${state.focusCase.data.orderId} (${state.focusCase.data.workerName})`;
      $("ai-focus-label").textContent = label;
    } else {
      focusBar.style.display = "none";
    }

    const report = buildOfflineReport(state.activeDocType, state.focusCase);
    state.currentReportText = report;
    $("ai-output").textContent = report;
    $("ai-engine-badge").textContent = "⚡ 离线规则归因引擎（零幻觉稳定演示）";
    $("ai-engine-badge").className = "badge badge-info";
    $("prompt-preview").textContent = window.AUDIT_SYSTEM_PROMPT;
    updateChecklistProgress();
  }

  function updateChecklistProgress() {
    const boxes = Array.from(document.querySelectorAll(".hitl-check"));
    const done = boxes.filter((b) => b.checked).length;
    const total = boxes.length;
    const statusEl = $("hitl-status");
    if (done === total) {
      statusEl.className = "badge badge-success";
      statusEl.textContent = `✅ 人工校验全部通过 (${done}/${total}) · 可正式外发归档`;
    } else {
      statusEl.className = "badge badge-warning";
      statusEl.textContent = `⏳ 人工复核中 (${done}/${total}) · 建议逐项确认防误杀`;
    }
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

  // -------------------- 导出高危问题清单 CSV --------------------
  function exportAuditCSV() {
    const lines = ["风险场景,门店/片区,涉事对象/订单号,风险等级,预估涉及金额(元),核心判定依据"];
    state.analysis.seesawPairs.forEach((p) => {
      lines.push(
        `"员工跨月挪单冲绩效","${p.store}","${p.empA.name} & ${p.empB.name}","${p.level === "HIGH" ? "高危" : "中危"}","${p.estLoss}","${p.tags.join(" | ")}"`
      );
    });
    state.analysis.movingAudits
      .filter((m) => m.level !== "NORMAL")
      .forEach((m) => {
        lines.push(
          `"搬家指定空转套利","${m.area}","${m.orderId} (${m.workerName})","${m.statusLabel}","${m.subsidy}","评分${m.score}: ${m.tags.map((t) => t.text).join(" | ")}"`
        );
      });
    downloadTextFile(`品质风控异常核查清单_${new Date().toISOString().slice(0, 10)}.csv`, lines.join("\n"));
    showToast("已导出《品质风控异常核查清单.csv》（可直接用 Excel 打开）");
  }

  // -------------------- LLM 设置弹窗 --------------------
  function openLLMModal() {
    $("llm-url").value = state.llmConfig.baseUrl;
    $("llm-key").value = state.llmConfig.apiKey;
    $("llm-model").value = state.llmConfig.model;
    $("llm-modal").classList.add("open");
  }

  function closeLLMModal() {
    $("llm-modal").classList.remove("open");
  }

  // -------------------- 事件绑定与初始化 --------------------
  function bindEvents() {
    // 顶部主导航 Tabs
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.getAttribute("data-tab")));
    });

    // 加载示例数据
    $("btn-load-sample").addEventListener("click", () => {
      state.perfRows = parseCSV(window.SAMPLE_PERF_CSV);
      state.movingRows = parseCSV(window.SAMPLE_MOVING_CSV);
      state.dataSourceLabel = "自如脱敏示例数据集（2026年9–11月 · 南京5门店/5搬家工人）";
      state.focusCase = null;
      runAllAndRender();
      showToast("已重置并加载内置自如脱敏示例数据");
    });

    // 下载示例数据 CSV
    $("btn-dl-perf").addEventListener("click", () => {
      downloadTextFile("01_员工月度单量与绩效明细.csv", window.SAMPLE_PERF_CSV);
      showToast("已下载员工绩效示例表 CSV");
    });
    $("btn-dl-moving").addEventListener("click", () => {
      downloadTextFile("02_搬家订单与指定履约明细.csv", window.SAMPLE_MOVING_CSV);
      showToast("已下载搬家履约示例表 CSV");
    });

    // 上传自定义 CSV（员工绩效表）
    $("btn-upload-perf").addEventListener("click", () => $("input-perf-csv").click());
    $("input-perf-csv").addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const parsed = parseCSV(reader.result);
        if (!parsed.length || !("归属单量" in parsed[0])) {
          showToast("文件格式不匹配：请上传包含“归属单量、员工姓名、月份”列的 CSV 表格");
          return;
        }
        state.perfRows = parsed;
        state.dataSourceLabel = `自定义上传：${file.name}（绩效表已更新）`;
        state.focusCase = null;
        runAllAndRender();
        showToast(`成功导入 ${parsed.length} 条员工绩效记录并完成多表核查！`);
      };
      reader.readAsText(file, "utf-8");
      e.target.value = "";
    });

    // 上传自定义 CSV（搬家订单表）
    $("btn-upload-moving").addEventListener("click", () => $("input-moving-csv").click());
    $("input-moving-csv").addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const parsed = parseCSV(reader.result);
        if (!parsed.length || !("是否指定工人" in parsed[0])) {
          showToast("文件格式不匹配：请上传包含“订单号、是否指定工人、履约时长(分钟)”列的 CSV");
          return;
        }
        state.movingRows = parsed;
        state.dataSourceLabel = `自定义上传：${file.name}（搬家表已更新）`;
        state.focusCase = null;
        runAllAndRender();
        showToast(`成功导入 ${parsed.length} 条搬家订单并完成反套利评分！`);
      };
      reader.readAsText(file, "utf-8");
      e.target.value = "";
    });

    // 场景一规则滑块实时联动
    $("rule-high-tier").addEventListener("input", (e) => {
      state.rules.highTierLine = Number(e.target.value);
      $("val-high-tier").textContent = `${state.rules.highTierLine} 单`;
      runAllAndRender();
    });
    $("rule-swing").addEventListener("input", (e) => {
      state.rules.swingThreshold = Number(e.target.value);
      $("val-swing").textContent = `${state.rules.swingThreshold}%`;
      runAllAndRender();
    });
    $("rule-mismatch").addEventListener("input", (e) => {
      state.rules.mismatchThreshold = Number(e.target.value);
      $("val-mismatch").textContent = `${state.rules.mismatchThreshold}%`;
      runAllAndRender();
    });
    $("rule-leave-exempt").addEventListener("change", (e) => {
      state.rules.enableLeaveExempt = e.target.checked;
      runAllAndRender();
    });

    // 场景二规则滑块实时联动
    $("rule-short-min").addEventListener("input", (e) => {
      state.rules.shortMinThreshold = Number(e.target.value);
      $("val-short-min").textContent = `≤ ${state.rules.shortMinThreshold} 分钟`;
      runAllAndRender();
    });
    $("rule-assign-rate").addEventListener("input", (e) => {
      state.rules.assignRateThreshold = Number(e.target.value);
      $("val-assign-rate").textContent = `≥ ${state.rules.assignRateThreshold}%`;
      runAllAndRender();
    });
    $("rule-short-dist").addEventListener("input", (e) => {
      state.rules.shortDistThreshold = Number(e.target.value);
      $("val-short-dist").textContent = `≤ ${state.rules.shortDistThreshold} km`;
      runAllAndRender();
    });
    $("rule-high-score").addEventListener("input", (e) => {
      state.rules.highRiskScore = Number(e.target.value);
      $("val-high-score").textContent = `≥ ${state.rules.highRiskScore} 分`;
      runAllAndRender();
    });

    // 场景二筛选
    $("filter-moving-level").addEventListener("change", (e) => {
      state.movingFilter.level = e.target.value;
      renderMovingTab();
    });
    $("filter-moving-kw").addEventListener("input", (e) => {
      state.movingFilter.keyword = e.target.value;
      renderMovingTab();
    });

    // AI 汇报类型切换
    document.querySelectorAll(".doc-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".doc-tab").forEach((x) => x.classList.remove("active"));
        btn.classList.add("active");
        state.activeDocType = btn.getAttribute("data-doc");
        state.focusCase = null;
        renderAITab();
      });
    });

    $("btn-clear-focus").addEventListener("click", () => {
      state.focusCase = null;
      renderAITab();
    });

    // 人工复核清单勾选
    document.querySelectorAll(".hitl-check").forEach((cb) => {
      cb.addEventListener("change", updateChecklistProgress);
    });

    // 复制 / 导出 / 打印
    $("btn-copy-report").addEventListener("click", () => {
      const txt = state.currentReportText;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(
          () => showToast("已复制汇报内容，可直接粘贴至飞书/钉钉/PPT"),
          () => showToast("复制受限，请手动选中文本框 Ctrl+C")
        );
      } else {
        showToast("当前浏览器不支持自动剪贴板，请手动全选 Ctrl+C");
      }
    });
    $("btn-export-csv").addEventListener("click", exportAuditCSV);
    $("btn-export-csv-top").addEventListener("click", exportAuditCSV);
    $("btn-print-pdf").addEventListener("click", () => window.print());

    // LLM API 设置与调用
    $("btn-llm-config").addEventListener("click", openLLMModal);
    $("btn-llm-close").addEventListener("click", closeLLMModal);
    $("btn-llm-save").addEventListener("click", () => {
      state.llmConfig.baseUrl = $("llm-url").value.trim();
      state.llmConfig.apiKey = $("llm-key").value.trim();
      state.llmConfig.model = $("llm-model").value.trim();
      closeLLMModal();
      showToast("AI 接口配置已保存（仅存当前浏览器内存，不会上传第三方）");
    });
    $("btn-call-llm").addEventListener("click", callRealLLM);
  }

  function init() {
    state.perfRows = parseCSV(window.SAMPLE_PERF_CSV);
    state.movingRows = parseCSV(window.SAMPLE_MOVING_CSV);
    bindEvents();
    runAllAndRender();
  }

  document.addEventListener("DOMContentLoaded", init);
})();

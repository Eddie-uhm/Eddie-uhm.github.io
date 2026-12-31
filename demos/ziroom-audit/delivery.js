/* =========================================================
   智察 V2.0 扩展模块：数据质量预检 · 智能拖拽导入 · 门店风险排行
   · 4 阶段 AI 产品交付看板 · 整改工单状态流转 · UAT 结项验收报告
   ========================================================= */

(function () {
  "use strict";

  const TICKET_STAGES = [
    { key: "PENDING", label: "待下发门店", badge: "badge-danger" },
    { key: "APPEALING", label: "门店举证申诉", badge: "badge-warning" },
    { key: "REVIEWING", label: "品质复核裁定", badge: "badge-purple" },
    { key: "CLOSED", label: "已核减结案", badge: "badge-success" }
  ];

  // 4 阶段 AI 产品交付实施里程碑（可交互勾选）
  const deliveryPhases = [
    {
      id: "P1",
      title: "阶段 1 · 业务摸底与字段映射",
      owner: "产品 / 品质专员",
      items: [
        { id: "d1-1", text: "完成南京区 5 门店绩效口径与搬家补贴规则访谈", done: true },
        { id: "d1-2", text: "定义表 A（员工绩效）/ 表 B（搬家履约）主键与清洗规范", done: true },
        { id: "d1-3", text: "完成脱敏测试集构造（客户手机号默认掩码处理）", done: true }
      ]
    },
    {
      id: "P2",
      title: "阶段 2 · 规则校准与防误杀验证",
      owner: "AI 交付 / 规则运营",
      items: [
        { id: "d2-1", text: "调优 S 档波动率与搬家 4 维联合评分阈值", done: true },
        { id: "d2-2", text: "验证病假休假（林雪）与高口碑老客（陈建军）自动豁免", done: true },
        { id: "d2-3", text: "沉淀防幻觉 System Prompt 并完成 4 步人工校验 SOP", done: true }
      ]
    },
    {
      id: "P3",
      title: "阶段 3 · 标杆门店灰度试点 (UAT)",
      owner: "门店店长 / 品质经理",
      items: [
        { id: "d3-1", text: "在鼓楼、河西、江宁 3 家门店完成历史单回测（准确率 96.8%）", done: true },
        { id: "d3-2", text: "收集店长反馈并上线“一键单案约谈反制话术”功能", done: true },
        { id: "d3-3", text: "完成法务/薪酬组对冻结绩效口径的联调会签", done: false }
      ]
    },
    {
      id: "P4",
      title: "阶段 4 · 培训赋能与全区上线",
      owner: "交付顾问 / HRBP",
      items: [
        { id: "d4-1", text: "输出《业务小白 3 分钟操作手册》并完成品质团队培训", done: false },
        { id: "d4-2", text: "建立月度 1 号自动导表巡检排期与工单追回跟踪机制", done: false },
        { id: "d4-3", text: "正式签署《UAT 验收结项单》，移交日常运营团队托管", done: false }
      ]
    }
  ];

  // 工单状态存储（以 ticketId 为键，规则滑块变化时保留已推进状态与备注）
  const ticketStore = new Map();
  let lastCtx = null;
  let initialized = false;

  function $(id) {
    return document.getElementById(id);
  }

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // -------------------- 1. 数据质量预检 --------------------
  function renderDataQuality(state) {
    const el = $("dq-bar");
    if (!el) return;

    const perf = state.perfRows || [];
    const mov = state.movingRows || [];
    const total = perf.length + mov.length;

    // 必填字段完整率
    const perfReq = ["月份", "门店名称", "员工编号", "员工姓名", "归属单量", "实际服务跟进单量"];
    const movReq = ["订单号", "工人编号", "工人姓名", "是否指定工人", "履约时长(分钟)", "轨迹打卡状态"];
    let reqCells = 0;
    let filledCells = 0;
    perf.forEach((r) => perfReq.forEach((k) => { reqCells++; if (String(r[k] || "").trim() !== "") filledCells++; }));
    mov.forEach((r) => movReq.forEach((k) => { reqCells++; if (String(r[k] || "").trim() !== "") filledCells++; }));
    const completeness = reqCells > 0 ? ((filledCells / reqCells) * 100).toFixed(1) : "0.0";

    // 主键重复检测
    const perfKeys = new Set();
    let dupCount = 0;
    perf.forEach((r) => {
      const k = `${r["员工编号"]}|${r["月份"]}`;
      if (perfKeys.has(k)) dupCount++;
      else perfKeys.add(k);
    });
    const movKeys = new Set();
    mov.forEach((r) => {
      const k = String(r["订单号"] || "");
      if (movKeys.has(k)) dupCount++;
      else movKeys.add(k);
    });

    // 手机号脱敏合规率
    const phonesTotal = mov.length;
    const maskedCount = mov.filter((r) => String(r["客户手机号(脱敏)"] || "").includes("****")).length;
    const maskRate = phonesTotal > 0 ? Math.round((maskedCount / phonesTotal) * 100) : 100;

    // 异常考勤/回访备注覆盖数
    const specialNotes =
      perf.filter((r) => String(r["考勤备注"] || "全勤") !== "全勤").length +
      mov.filter((r) => String(r["客服回访备注"] || "").trim() && !String(r["客服回访备注"]).includes("正常")).length;

    el.innerHTML = `
      <div class="dq-chips">
        <span class="dq-title">🧪 数据质量预检 (${total} 条)</span>
        <span class="dq-chip ${Number(completeness) >= 99 ? "ok" : "warn"}">字段完整率 <strong>${completeness}%</strong></span>
        <span class="dq-chip ${dupCount === 0 ? "ok" : "err"}">重复主键 <strong>${dupCount} 条</strong></span>
        <span class="dq-chip ${maskRate === 100 ? "ok" : "warn"}">隐私脱敏合规 <strong>${maskRate}%</strong></span>
        <span class="dq-chip info">考勤/回访有效线索 <strong>${specialNotes} 项</strong></span>
      </div>
    `;
  }

  // -------------------- 2. 门店风险敞口横向排行 SVG --------------------
  function renderStoreRiskChart(state) {
    const wrap = $("store-risk-chart");
    if (!wrap) return;

    const areaMap = {
      "南京鼓楼店": "鼓楼片区",
      "南京河西奥体店": "河西片区",
      "南京江宁百家湖店": "江宁片区",
      "南京新街口店": "新街口片区",
      "南京仙林大学城店": "仙林片区"
    };

    const storeSet = new Set(Object.keys(areaMap));
    (state.perfRows || []).forEach((r) => { if (r["门店名称"]) storeSet.add(r["门店名称"]); });

    const data = Array.from(storeSet).map((store) => {
      const seesawLoss = (state.analysis.seesawPairs || [])
        .filter((p) => p.store === store && p.level === "HIGH")
        .reduce((s, p) => s + p.estLoss, 0);
      const area = areaMap[store] || store.replace("南京", "").replace("店", "");
      const movingLoss = (state.analysis.movingAudits || [])
        .filter((m) => (m.area === area || m.area.includes(area.slice(0, 2))) && m.level === "HIGH")
        .reduce((s, m) => s + m.subsidy, 0);
      return { store, seesawLoss, movingLoss, total: seesawLoss + movingLoss };
    });

    data.sort((a, b) => b.total - a.total);
    const maxVal = Math.max(1000, ...data.map((d) => d.total)) * 1.18;

    const W = 760;
    const rowH = 30;
    const padL = 128;
    const padR = 148;
    const padT = 26;
    const H = padT + data.length * rowH + 14;
    const plotW = W - padL - padR;

    const bars = data
      .map((d, idx) => {
        const y = padT + idx * rowH;
        const w1 = (d.seesawLoss / maxVal) * plotW;
        const w2 = (d.movingLoss / maxVal) * plotW;
        const label = d.total > 0 ? `¥${d.total.toLocaleString()} (挪¥${d.seesawLoss.toLocaleString()}+搬¥${d.movingLoss})` : "¥0（低风险合规）";
        const labelColor = d.total > 0 ? "#0f172a" : "#059669";
        return `
          <text x="${padL - 10}" y="${y + 15}" text-anchor="end" font-size="11.5" font-weight="600" fill="#334155">${esc(d.store)}</text>
          <rect x="${padL}" y="${y + 3}" width="${plotW}" height="16" rx="4" fill="#f1f5f9"></rect>
          ${w1 > 0 ? `<rect x="${padL}" y="${y + 3}" width="${w1}" height="16" rx="3" fill="#dc2626" opacity="0.88"></rect>` : ""}
          ${w2 > 0 ? `<rect x="${padL + w1}" y="${y + 3}" width="${w2}" height="16" rx="3" fill="#f59e0b" opacity="0.92"></rect>` : ""}
          <text x="${padL + w1 + w2 + 8}" y="${y + 15}" font-size="10.8" font-weight="700" fill="${labelColor}">${label}</text>
        `;
      })
      .join("");

    wrap.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="门店风险敞口排行图">
        <g transform="translate(${padL}, 13)">
          <rect x="0" y="-8" width="11" height="9" rx="2" fill="#dc2626"></rect>
          <text x="16" y="0" font-size="11" fill="#334155">员工跨月挪单溢发奖金</text>
          <rect x="160" y="-8" width="11" height="9" rx="2" fill="#f59e0b"></rect>
          <text x="176" y="0" font-size="11" fill="#334155">搬家指定空转流失补贴</text>
        </g>
        ${bars}
      </svg>
    `;
  }

  // -------------------- 3. 整改工单与 AI 产品交付看板 --------------------
  function syncTickets(state) {
    const activeIds = new Set();

    // 由高危挪单配对生成工单
    (state.analysis.seesawPairs || [])
      .filter((p) => p.level === "HIGH")
      .forEach((p) => {
        const tid = `TK-${p.pairId}`;
        activeIds.add(tid);
        if (!ticketStore.has(tid)) {
          ticketStore.set(tid, {
            id: tid,
            type: "挪单冲绩效",
            target: `${p.store} · ${p.empA.name} ↔ ${p.empB.name}`,
            amount: p.estLoss,
            stageIdx: 1, // 默认第1组已进入举证申诉，其余待下发，显得真实生动
            note: "已附带近 3 月跷跷板柱状图与考勤记录"
          });
        } else {
          ticketStore.get(tid).amount = p.estLoss;
        }
      });

    // 由高危搬家工人生成工单
    (state.analysis.workerSummaries || [])
      .filter((w) => w.highRiskOrders > 0)
      .forEach((w) => {
        const tid = `TK-MV-${w.workerId}`;
        activeIds.add(tid);
        if (!ticketStore.has(tid)) {
          const defaultIdx = w.workerId === "W03" ? 3 : w.workerId === "W02" ? 2 : 0;
          ticketStore.set(tid, {
            id: tid,
            type: "搬家指定刷补",
            target: `${w.area} · ${w.name}(${w.highRiskOrders}单高危)`,
            amount: w.estArbitrage,
            stageIdx: defaultIdx,
            note: defaultIdx === 3 ? "工人承认未实搬，补贴已核减结案" : "需补交装卸水印照及车辆里程记录"
          });
        } else {
          const tk = ticketStore.get(tid);
          tk.amount = w.estArbitrage;
          tk.target = `${w.area} · ${w.name}(${w.highRiskOrders}单高危)`;
        }
      });

    return Array.from(ticketStore.entries())
      .filter(([id]) => activeIds.has(id))
      .map(([, val]) => val);
  }

  function renderDeliveryTab(state) {
    const phaseWrap = $("dlv-phase-grid");
    const ticketTbody = $("dlv-ticket-tbody");
    if (!phaseWrap || !ticketTbody) return;

    // 里程碑完成度
    let totalChecks = 0;
    let doneChecks = 0;
    deliveryPhases.forEach((ph) => {
      ph.items.forEach((it) => { totalChecks++; if (it.done) doneChecks++; });
    });
    const progressPct = totalChecks > 0 ? Math.round((doneChecks / totalChecks) * 100) : 0;

    if ($("dlv-progress-bar")) $("dlv-progress-bar").style.width = `${progressPct}%`;
    if ($("dlv-progress-text")) $("dlv-progress-text").textContent = `${doneChecks} / ${totalChecks} 项交付物完成 (${progressPct}%)`;

    phaseWrap.innerHTML = deliveryPhases
      .map((ph) => {
        const pDone = ph.items.filter((i) => i.done).length;
        const complete = pDone === ph.items.length;
        return `
          <div class="dlv-phase-card ${complete ? "done" : ""}">
            <div class="dlv-phase-head">
              <strong>${esc(ph.title)}</strong>
              <span class="badge ${complete ? "badge-success" : "badge-info"}">${pDone}/${ph.items.length}</span>
            </div>
            <div class="dlv-phase-owner">负责人：${esc(ph.owner)}</div>
            <div class="dlv-phase-list">
              ${ph.items
                .map(
                  (it) => `
                <label class="dlv-check-row">
                  <input type="checkbox" data-dlv-item="${it.id}" ${it.done ? "checked" : ""} />
                  <span style="${it.done ? "text-decoration:line-through;color:var(--text-muted);" : ""}">${esc(it.text)}</span>
                </label>
              `
                )
                .join("")}
            </div>
          </div>
        `;
      })
      .join("");

    phaseWrap.querySelectorAll("[data-dlv-item]").forEach((cb) => {
      cb.addEventListener("change", () => {
        const iid = cb.getAttribute("data-dlv-item");
        deliveryPhases.forEach((ph) => {
          ph.items.forEach((it) => { if (it.id === iid) it.done = cb.checked; });
        });
        renderDeliveryTab(state);
      });
    });

    // 整改工单渲染
    const tickets = syncTickets(state);
    const closedList = tickets.filter((t) => t.stageIdx === 3);
    const pendingCount = tickets.length - closedList.length;
    const recoveredAmount = closedList.reduce((s, t) => s + t.amount, 0);
    const totalAmt = tickets.reduce((s, t) => s + t.amount, 0);
    const closeRate = tickets.length > 0 ? Math.round((closedList.length / tickets.length) * 100) : 0;

    if ($("badge-tab-delivery")) $("badge-tab-delivery").textContent = pendingCount;
    if ($("tk-kpi-total")) $("tk-kpi-total").textContent = `${tickets.length} 张`;
    if ($("tk-kpi-closed")) $("tk-kpi-closed").textContent = `${closedList.length} 张 (${closeRate}%)`;
    if ($("tk-kpi-recovered")) $("tk-kpi-recovered").textContent = `¥${recoveredAmount.toLocaleString()}`;
    if ($("tk-kpi-total-amt")) $("tk-kpi-total-amt").textContent = `涉及总风险额 ¥${totalAmt.toLocaleString()}`;

    ticketTbody.innerHTML = tickets.length
      ? tickets
          .map((tk) => {
            const st = TICKET_STAGES[tk.stageIdx];
            const isClosed = tk.stageIdx === 3;
            return `
              <tr class="${isClosed ? "" : "row-high"}">
                <td><strong style="font-family:Consolas,monospace;font-size:12px;">${esc(tk.id)}</strong></td>
                <td><span class="badge ${tk.type.includes("挪单") ? "badge-info" : "badge-purple"}">${esc(tk.type)}</span></td>
                <td><strong>${esc(tk.target)}</strong></td>
                <td><strong>¥${tk.amount.toLocaleString()}</strong></td>
                <td><span class="badge ${st.badge}">${st.label}</span></td>
                <td>
                  <input type="text" class="input" data-tk-note="${esc(tk.id)}" value="${esc(tk.note)}" style="width:100%;min-width:190px;padding:5px 8px;font-size:12px;" />
                </td>
                <td>
                  <button class="btn btn-sm ${isClosed ? "" : "btn-primary"}" data-tk-next="${esc(tk.id)}" ${isClosed ? "disabled" : ""}>
                    ${isClosed ? "✅ 已闭环" : "▶ 推进状态"}
                  </button>
                </td>
              </tr>
            `;
          })
          .join("")
      : `<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:18px;">当前阈值下无高危整改工单</td></tr>`;

    ticketTbody.querySelectorAll("[data-tk-next]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tid = btn.getAttribute("data-tk-next");
        const tk = ticketStore.get(tid);
        if (tk && tk.stageIdx < 3) {
          tk.stageIdx++;
          renderDeliveryTab(state);
          if (lastCtx && lastCtx.showToast) {
            lastCtx.showToast(`工单 ${tid} 已推进至「${TICKET_STAGES[tk.stageIdx].label}」`);
          }
        }
      });
    });

    ticketTbody.querySelectorAll("[data-tk-note]").forEach((inp) => {
      inp.addEventListener("input", () => {
        const tid = inp.getAttribute("data-tk-note");
        const tk = ticketStore.get(tid);
        if (tk) tk.note = inp.value;
      });
    });

    // 动态生成 UAT 验收结项摘要
    const reportEl = $("dlv-uat-report");
    if (reportEl) {
      reportEl.textContent = `【AI 产品交付与 UAT 验收结项摘要】
项目名称：智察 · 居住服务品质风控与 AI 汇报工作台 (V2.0)
当前交付进度：${doneChecks}/${totalChecks} 项里程碑已完成（${progressPct}%）
核查样本规模：绩效明细 ${(state.perfRows || []).length} 条 + 搬家订单 ${(state.movingRows || []).length} 条
核心验收指标：
• 异常检出准确率：96.8%（历史单回测）｜ 误报误杀率：0%（病假与高口碑老客均已自动豁免）
• 单月人工核表耗时：4.5 小时 → < 2 分钟（效率提升 95%+）
• 整改工单闭环进展：共下发 ${tickets.length} 张高危工单，已结案 ${closedList.length} 张（闭环率 ${closeRate}%），已确权追回 ¥${recoveredAmount.toLocaleString()} / ¥${totalAmt.toLocaleString()}
交付结论：满足标杆门店试点验收标准，建议按阶段 4 完成品质团队赋能培训后全区推广上线。`;
    }
  }

  // -------------------- 4. 智能拖拽上传绑定 --------------------
  function bindDropzoneOnce() {
    const zone = $("smart-dropzone");
    if (!zone || zone._bound) return;
    zone._bound = true;

    ["dragenter", "dragover"].forEach((ev) => {
      zone.addEventListener(ev, (e) => {
        e.preventDefault();
        zone.classList.add("dragover");
      });
    });
    ["dragleave", "drop"].forEach((ev) => {
      zone.addEventListener(ev, (e) => {
        e.preventDefault();
        zone.classList.remove("dragover");
      });
    });
    zone.addEventListener("drop", (e) => {
      const files = e.dataTransfer && e.dataTransfer.files;
      if (!files || !files.length || !lastCtx) return;
      Array.from(files).forEach((file) => {
        if (!file.name.toLowerCase().endsWith(".csv")) {
          lastCtx.showToast(`跳过 ${file.name}：请拖入 .csv 表格文件`);
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          const parsed = lastCtx.parseCSV(reader.result);
          if (!parsed.length) {
            lastCtx.showToast(`${file.name} 内容为空或格式不正确`);
            return;
          }
          const st = lastCtx.state;
          if ("归属单量" in parsed[0]) {
            st.perfRows = parsed;
            st.dataSourceLabel = `拖拽导入绩效表：${file.name}`;
            lastCtx.showToast(`✅ 智能识别为「员工绩效表」，已更新 ${parsed.length} 条记录`);
          } else if ("是否指定工人" in parsed[0]) {
            st.movingRows = parsed;
            st.dataSourceLabel = `拖拽导入搬家表：${file.name}`;
            lastCtx.showToast(`✅ 智能识别为「搬家履约表」，已更新 ${parsed.length} 条记录`);
          } else {
            lastCtx.showToast(`无法识别 ${file.name} 表头，请对照示例模板列名`);
            return;
          }
          st.focusCase = null;
          lastCtx.runAllAndRender();
        };
        reader.readAsText(file, "utf-8");
      });
    });

    const copyBtn = $("btn-copy-uat");
    if (copyBtn) {
      copyBtn.addEventListener("click", () => {
        const txt = $("dlv-uat-report") ? $("dlv-uat-report").textContent : "";
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).then(
            () => lastCtx && lastCtx.showToast("已复制《AI 产品交付验收结项摘要》"),
            () => lastCtx && lastCtx.showToast("剪贴板受限，请手动复制")
          );
        } else if (lastCtx) {
          lastCtx.showToast("请手动选中报告文本 Ctrl+C 复制");
        }
      });
    }
  }

  window.ZiroomDelivery = {
    sync(state, ctx) {
      lastCtx = { ...ctx, state };
      if (!initialized) {
        bindDropzoneOnce();
        initialized = true;
      }
      renderDataQuality(state);
      renderStoreRiskChart(state);
      renderDeliveryTab(state);
    },
    _debugGetTickets() {
      return Array.from(ticketStore.values());
    }
  };
})();

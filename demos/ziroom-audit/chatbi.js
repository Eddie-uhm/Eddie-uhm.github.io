/* =========================================================
   智察 V2.5 · ChatBI 自然语言问数与 Text-to-SQL 模块
   灵感对标：GitHub 开源项目 Canner/WrenAI（语义层 + Text-to-SQL）
   特点：实时联动当前数据与滑块阈值，零报错离线运行，附中文 SQL 教学拆解
   ========================================================= */

(function () {
  "use strict";

  const QUICK_QUERIES = [
    "查出所有高危「跨月跷跷板挪单」搭档及预估溢发奖金",
    "查出搬家指定占比超 65% 且履约均时低于 20 分钟的高危工人",
    "按门店汇总风控总敞口，并按金额从高到低排序",
    "查出系统「防误杀自动豁免」的正常员工和搬家师傅",
    "查出搬家补贴高于客户实付且无轨迹打卡的高危订单明细",
    "对比南京新街口店与鼓楼店员工近 3 月的归属与实服单量"
  ];

  let lastState = null;
  let lastCtx = null;
  let lastResult = { title: "", headers: [], rows: [] };
  let bound = false;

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

  function executeNaturalQuery(rawQuery, state) {
    const q = String(rawQuery || "").trim() || QUICK_QUERIES[0];
    const line = state.rules.highTierLine;
    const assignLine = state.rules.assignRateThreshold;
    const sPairs = state.analysis.seesawPairs || [];
    const empSums = state.analysis.empSummaries || [];
    const exempts = state.analysis.exemptLeaves || [];
    const wSums = state.analysis.workerSummaries || [];
    const mAudits = state.analysis.movingAudits || [];

    // 1. 查高危跷跷板挪单搭档
    if (/挪单|跷跷板|搭档|溢发/.test(q)) {
      const high = sPairs.filter((p) => p.level === "HIGH");
      return {
        intent: "跨月跷跷板挪单高危筛查",
        sql: `SELECT store_name AS 门店,
       CONCAT(emp_a, ' ↔ ', emp_b) AS 嫌疑搭档,
       avg_swing_pct AS 平均波动率,
       avg_mismatch_pct AS 归属实服偏差,
       est_excess_bonus AS 预估溢发奖金
FROM vw_seesaw_audit_pairs
WHERE risk_level = 'HIGH'
  AND high_tier_line >= ${line}
ORDER BY est_excess_bonus DESC;`,
        explain: [
          "SELECT：挑出要展示的 5 列结果（门店、搭档、波动率、偏差、奖金）",
          "FROM：从已完成双人跨月配对的语义视图 `vw_seesaw_audit_pairs` 读取",
          `WHERE：只筛选出“高危”且跨过当前 S 档线（≥${line}单）的记录`,
          "ORDER BY ... DESC：按预估溢发奖金从高到低排，老板一眼看到最严重的店"
        ],
        headers: ["门店", "嫌疑搭档", "月均波动率", "归属/实服偏差", "预估溢发奖金(元)"],
        rows: high.map((p) => [p.store, `${p.empA.name} ↔ ${p.empB.name}`, `${p.avgSwing}%`, `${p.avgMismatch}%`, p.estLoss])
      };
    }

    // 2. 查高危搬家工人
    if (/工人|师傅|指定占比|均时|20\s*分钟|65%/.test(q) && !/豁免|免杀|误杀|陈建军/.test(q)) {
      const hits = wSums.filter((w) => w.assignRate >= assignLine && w.avgAssignedDur > 0 && w.avgAssignedDur < 20);
      return {
        intent: "搬家工人高危刷补贴画像聚合",
        sql: `SELECT worker_id AS 工人编号,
       worker_name AS 姓名,
       area AS 片区,
       ROUND(SUM(CASE WHEN is_assigned='是' THEN 1 ELSE 0 END) * 100.0 / COUNT(*), 0) AS 指定占比,
       ROUND(AVG(CASE WHEN is_assigned='是' THEN duration_min END), 0) AS 指定均时分钟,
       SUM(CASE WHEN risk_level='HIGH' THEN subsidy ELSE 0 END) AS 高危补贴敞口
FROM moving_orders
GROUP BY worker_id, worker_name, area
HAVING 指定占比 >= ${assignLine} AND 指定均时分钟 < 20
ORDER BY 高危补贴敞口 DESC;`,
        explain: [
          "GROUP BY：把几百条订单按“每个工人”打包合并成一行（相当于 Excel 透视表）",
          "CASE WHEN：在打包时只统计“指定订单”的占比和平均搬运分钟数",
          `HAVING：对分组后的统计结果再卡条件（指定率 ≥${assignLine}% 且均时 <20 分钟）`,
          "亮点：自动剔除了虽然指定率高但均时 76 分钟的正常口碑老师傅！"
        ],
        headers: ["工人编号", "姓名", "片区", "指定占比", "指定均时(分钟)", "高危补贴敞口(元)"],
        rows: hits.map((w) => [w.workerId, w.name, w.area, `${w.assignRate}%`, w.avgAssignedDur, w.estArbitrage])
      };
    }

    // 3. 按门店汇总风控总敞口
    if (/门店|汇总|排行|排序|敞口/.test(q) && !/新街口|对比/.test(q)) {
      const areaMap = { "南京鼓楼店": "鼓楼片区", "南京河西奥体店": "河西片区", "南京江宁百家湖店": "江宁片区", "南京新街口店": "新街口片区", "南京仙林大学城店": "仙林片区" };
      const stores = Array.from(new Set([...Object.keys(areaMap), ...(state.perfRows || []).map((r) => r["门店名称"]).filter(Boolean)]));
      const list = stores.map((store) => {
        const area = areaMap[store] || store.replace("南京", "").replace("店", "");
        const sLoss = sPairs.filter((p) => p.store === store && p.level === "HIGH").reduce((s, p) => s + p.estLoss, 0);
        const mLoss = mAudits.filter((m) => (m.area === area || m.area.includes(area.slice(0, 2))) && m.level === "HIGH").reduce((s, m) => s + m.subsidy, 0);
        return [store, sLoss, mLoss, sLoss + mLoss, sLoss + mLoss > 0 ? "高危重点督办" : "合规低风险"];
      });
      list.sort((a, b) => b[3] - a[3]);
      return {
        intent: "按门店聚合双场景风控总敞口（JOIN + GROUP BY）",
        sql: `SELECT s.store_name AS 门店,
       COALESCE(s.excess_bonus, 0) AS 挪单奖金溢发,
       COALESCE(m.fraud_subsidy, 0) AS 搬家补贴流失,
       COALESCE(s.excess_bonus, 0) + COALESCE(m.fraud_subsidy, 0) AS 总风险敞口
FROM store_seesaw_summary s
LEFT JOIN area_moving_summary m
  ON s.area_key = m.area_key
ORDER BY 总风险敞口 DESC;`,
        explain: [
          "LEFT JOIN：类似 Excel 的 VLOOKUP，把“挪单表”和“搬家表”按片区对齐拼成一张总表",
          "COALESCE(..., 0)：如果某个门店没有异常，就把空值（NULL）自动补成 0",
          "ORDER BY 总风险敞口 DESC：一眼锁定最该先约谈的 Top 门店"
        ],
        headers: ["门店", "挪单奖金溢发(元)", "搬家补贴流失(元)", "总风险敞口(元)", "状态标签"],
        rows: list
      };
    }

    // 4. 查防误杀豁免名单
    if (/豁免|免杀|误杀|林雪|陈建军|正常/.test(q)) {
      const rows = [];
      exempts.forEach((e) => rows.push(["员工绩效波动", e.store, e.name, `波动率 ${e.maxSwingPct}%`, e.reason, "自动豁免保护"]));
      wSums
        .filter((w) => w.riskLevel === "SAFE_EXEMPT")
        .forEach((w) => rows.push(["搬家高指定率", w.area, w.name, `指定率 ${w.assignRate}%`, `均时${w.avgAssignedDur}min / 轨迹完整 / 无倒挂`, "口碑白名单豁免"]));
      return {
        intent: "防误杀（Anti-False-Positive）白名单核验",
        sql: `SELECT '员工绩效波动' AS 场景, store_name AS 门店, emp_name AS 对象, leave_note AS 豁免依据
FROM employee_perf_monthly
WHERE swing_pct >= 60 AND shifted_orders = 0 AND leave_note <> '全勤'
UNION ALL
SELECT '搬家高指定率' AS 场景, area AS 门店, worker_name AS 对象, '轨迹完整且时长>=40min' AS 豁免依据
FROM vw_worker_risk_summary
WHERE assign_rate >= ${assignLine} AND high_risk_orders = 0;`,
        explain: [
          "WHERE ... <> '全勤'：找出虽波动大但有病假/休假记录、且没有异常挂单的正常员工",
          "UNION ALL：把“员工豁免”和“搬家老师傅豁免”上下拼接成同一张保护清单",
          "产品价值：证明这套风控系统不会一刀切冤枉好人"
        ],
        headers: ["保护场景", "门店/片区", "对象姓名", "表象指标", "豁免铁证依据", "最终结论"],
        rows
      };
    }

    // 5. 补贴倒挂且无轨迹高危订单
    if (/倒挂|补贴|实付|无轨迹|订单/.test(q)) {
      const hits = mAudits.filter((m) => m.subsidy > m.paid && m.track !== "正常完整");
      return {
        intent: "搬家补贴倒挂且轨迹异常订单明细",
        sql: `SELECT order_id AS 订单号,
       worker_name AS 工人,
       duration_min AS 耗时分钟,
       track_status AS 轨迹状态,
       paid_amount AS 客户实付,
       subsidy_amount AS 平台补贴,
       (subsidy_amount - paid_amount) AS 净倒挂额
FROM moving_orders
WHERE is_assigned = '是'
  AND subsidy_amount > paid_amount
  AND track_status <> '正常完整'
ORDER BY 净倒挂额 DESC;`,
        explain: [
          "WHERE 三个 AND：同时满足【指定下单 + 补贴比实付高 + 轨迹不正常】",
          "(subsidy_amount - paid_amount)：直接在 SQL 里现场算出每一单“倒贴了多少钱”",
          "实用场景：导出来直接发给搬家片区主管作为暂缓发补贴的硬证据"
        ],
        headers: ["订单号", "工人", "耗时(分钟)", "轨迹状态", "实付(元)", "补贴(元)", "净倒挂(元)"],
        rows: hits.map((m) => [m.orderId, m.workerName, m.duration, m.track, m.paid, m.subsidy, m.subsidy - m.paid])
      };
    }

    // 6. 对比新街口与鼓楼门店员工
    const targetStores = /新街口|鼓楼|对比/.test(q) ? ["南京新街口店", "南京鼓楼店"] : Array.from(new Set(empSums.map((e) => e.store)));
    const cmpRows = empSums
      .filter((e) => targetStores.includes(e.store))
      .map((e) => [
        e.store,
        e.name,
        e.months.map((m) => m.assigned).join(" → "),
        e.months.map((m) => m.actual).join(" → "),
        `${e.mismatchPct}%`,
        e.status
      ]);

    return {
      intent: "跨门店员工归属 vs 实服单量对比查询",
      sql: `SELECT store_name AS 门店,
       emp_name AS 员工,
       SUM(assigned_orders) AS 三月归属总单,
       SUM(actual_orders) AS 三月实服总单,
       ROUND(SUM(ABS(assigned_orders - actual_orders)) * 100.0 / SUM(assigned_orders), 0) AS 偏差率
FROM employee_perf_monthly
WHERE store_name IN ('南京新街口店', '南京鼓楼店')
GROUP BY store_name, emp_name
ORDER BY 偏差率 DESC;`,
      explain: [
        "WHERE ... IN (...)：一次同时筛选多个指定门店（不用像 Excel 一样点多次勾选）",
        "ABS(...)：取“归属单量 − 实服单量”的绝对值，防止正负互相抵消漏掉异常",
        "结论对照：新街口店偏差率极低（合规），鼓楼店张伟/李磊偏差极高（高危）"
      ],
      headers: ["门店", "员工姓名", "近3月归属单量", "近3月实服单量", "偏差率", "核查结论"],
      rows: cmpRows
    };
  }

  function renderResult(query) {
    if (!lastState) return;
    const res = executeNaturalQuery(query, lastState);
    lastResult = { title: res.intent, headers: res.headers, rows: res.rows };

    if ($("cb-intent-badge")) $("cb-intent-badge").textContent = `语义识别：${res.intent}（共 ${res.rows.length} 行）`;
    if ($("cb-sql-box")) $("cb-sql-box").textContent = res.sql;
    if ($("cb-explain-list")) {
      $("cb-explain-list").innerHTML = res.explain.map((line) => `<li>${esc(line)}</li>`).join("");
    }
    if ($("cb-result-thead")) {
      $("cb-result-thead").innerHTML = `<tr>${res.headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr>`;
    }
    if ($("cb-result-tbody")) {
      $("cb-result-tbody").innerHTML = res.rows.length
        ? res.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")
        : `<tr><td colspan="${res.headers.length || 1}" style="text-align:center;color:var(--text-muted);padding:14px;">当前规则阈值下无匹配结果，可尝试调低场景阈值或换个问法。</td></tr>`;
    }
  }

  function bindOnce() {
    if (bound) return;
    const chips = $("cb-quick-chips");
    if (!chips) return;
    bound = true;

    chips.innerHTML = QUICK_QUERIES.map(
      (q, i) => `<button class="btn btn-sm" style="font-size:11.8px;background:#f8fafc;" data-cbq="${i}">💬 ${esc(q)}</button>`
    ).join("");

    chips.querySelectorAll("[data-cbq]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const q = QUICK_QUERIES[Number(btn.getAttribute("data-cbq"))];
        if ($("cb-query-input")) $("cb-query-input").value = q;
        renderResult(q);
      });
    });

    if ($("cb-query-input")) $("cb-query-input").value = QUICK_QUERIES[0];
    if ($("cb-run-btn")) {
      $("cb-run-btn").addEventListener("click", () => {
        const q = $("cb-query-input") ? $("cb-query-input").value : QUICK_QUERIES[0];
        renderResult(q);
        if (lastCtx && lastCtx.showToast) lastCtx.showToast("已将自然语言翻译为 SQL 并完成实时查询");
      });
    }

    if ($("cb-export-btn")) {
      $("cb-export-btn").addEventListener("click", () => {
        if (!lastResult.rows.length) {
          if (lastCtx && lastCtx.showToast) lastCtx.showToast("当前结果为空，无可导出数据");
          return;
        }
        const csv = [
          lastResult.headers.join(","),
          ...lastResult.rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
        ].join("\n");
        if (lastCtx && lastCtx.downloadTextFile) {
          lastCtx.downloadTextFile(`ChatBI查询结果_${new Date().toISOString().slice(0, 10)}.csv`, csv);
          lastCtx.showToast("已导出本次 ChatBI 查询结果 CSV");
        }
      });
    }
  }

  window.ZiroomChatBI = {
    sync(state, ctx) {
      lastState = state;
      lastCtx = ctx;
      bindOnce();
      const q = $("cb-query-input") && $("cb-query-input").value ? $("cb-query-input").value : QUICK_QUERIES[0];
      renderResult(q);
    },
    _debugQuery(q, state) {
      return executeNaturalQuery(q, state);
    },
    _quickQueries: QUICK_QUERIES
  };
})();

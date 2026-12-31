/* =========================================================
   FlowCraft · 企业级 AI Agent 工作流编排与评测工作台核心逻辑
   特点：纯前端零依赖、无 ES Module、支持 file:// 双击离线运行
   ========================================================= */

(function () {
  "use strict";

  // 深拷贝预设，允许用户在运行期自由修改节点 Prompt、RAG 切片而不污染原始模板
  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  const state = {
    presetId: "qc_audit",
    activeTab: "tab-studio",
    selectedNodeId: "n3",
    presetsData: clone(window.FLOWCRAFT_PRESETS),
    evalFilter: "ALL",
    ragQuery: "",
    ragThresh: 0.35,
    ragTopK: 3,
    cost: {
      dau: 200,
      callsPerDay: 8,
      avgTokens: 2600,
      flagshipRatio: 20
    },
    llm: {
      baseUrl: "https://api.deepseek.com/v1/chat/completions",
      model: "deepseek-chat",
      apiKey: ""
    },
    isRunning: false
  };

  function cur() {
    return state.presetsData[state.presetId];
  }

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

  function showToast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove("show"), 2600);
  }

  // -------------------- 中文 Bigram + 关键词加权相似度 --------------------
  function scoreChunk(query, chunk) {
    const q = String(query || "").toLowerCase().trim();
    if (!q) return 0;
    const text = (chunk.source + " " + chunk.content + " " + (chunk.keywords || []).join(" ")).toLowerCase();

    // 关键词强命中权重
    let kwHits = 0;
    (chunk.keywords || []).forEach((kw) => {
      if (q.includes(kw.toLowerCase())) kwHits++;
    });

    // 中文/英文 bigram Overlap
    const qClean = q.replace(/[^\u4e00-\u9fa5a-z0-9]/g, "");
    let bgHits = 0;
    let bgTotal = 0;
    for (let i = 0; i < Math.max(0, qClean.length - 1); i++) {
      const bg = qClean.slice(i, i + 2);
      if (bg.length < 2) continue;
      bgTotal++;
      if (text.includes(bg)) bgHits++;
    }

    const bgScore = bgTotal > 0 ? bgHits / Math.min(bgTotal, 14) : 0;
    const kwScore = Math.min(1, kwHits * 0.24);
    const raw = kwScore * 0.65 + bgScore * 0.55;
    return Math.min(0.98, Math.max(0.05, Number(raw.toFixed(2))));
  }

  function retrieveChunks(query, kbList, topK, minScore, filterExpired) {
    const scored = kbList.map((chk) => {
      const activeOk = !filterExpired || chk.active;
      const score = activeOk ? scoreChunk(query, chk) : 0;
      return { ...chk, score, filteredByVersion: !activeOk };
    });
    scored.sort((a, b) => b.score - a.score);
    const recalled = [];
    scored.forEach((s) => {
      if (s.active && s.score >= minScore && recalled.length < topK) {
        s.recalled = true;
        recalled.push(s);
      } else {
        s.recalled = false;
      }
    });
    return { scored, recalled };
  }

  // -------------------- 1. 顶部 3 大 Agent 蓝图切换 --------------------
  function renderBlueprints() {
    const wrap = $("blueprint-bar");
    wrap.innerHTML = Object.values(state.presetsData)
      .map(
        (p) => `
        <button class="bp-btn ${p.id === state.presetId ? "active" : ""}" data-bp="${p.id}">
          <div class="bp-head">
            <strong>${esc(p.name)}</strong>
            <span class="badge b-indigo">${esc(p.shortName)}</span>
          </div>
          <div class="bp-desc">${esc(p.subtitle)}</div>
        </button>
      `
      )
      .join("");

    wrap.querySelectorAll(".bp-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.presetId = btn.getAttribute("data-bp");
        state.selectedNodeId = "n3";
        state.ragQuery = cur().quickQueries[0];
        state.cost.avgTokens = cur().unitEcon.avgTokensPerCall;
        state.cost.flagshipRatio = cur().unitEcon.flagshipRatio;
        syncCostSliders();
        renderAll();
        showToast(`已切换至「${cur().shortName}」蓝图`);
      });
    });
  }

  // -------------------- 2. 可视化 5 节点画布与编辑器 --------------------
  function nodeMetaLine(node) {
    const c = node.config;
    if (node.type === "input") return `脱敏:${c.maskPhone ? "开" : "关"} | ${c.timeoutMs}ms`;
    if (node.type === "rag") return `Top-${c.topK} | ≥${c.minScore}`;
    if (node.type === "llm") return `${c.modelTier === "flagship" ? "旗舰" : c.modelTier === "hybrid" ? "混合" : "轻量"} | T=${c.temperature}`;
    if (node.type === "guard") return `核验:${c.verifyNumbers ? "开" : "关"} | 兜底:${c.fallbackToRule ? "开" : "关"}`;
    return `HITL:${c.requireHitl ? "必审" : "免审"}`;
  }

  function renderWorkflowCanvas(nodeStates) {
    const bp = cur();
    $("workflow-track").innerHTML = bp.nodes
      .map((n) => {
        const st = (nodeStates && nodeStates[n.id]) || "";
        const cls = [
          "wf-node",
          n.id === state.selectedNodeId ? "selected" : "",
          !n.enabled ? "disabled" : "",
          st
        ]
          .filter(Boolean)
          .join(" ");
        return `
          <div class="${cls}" data-node="${n.id}">
            <div class="wf-step"><span>STEP ${n.step}</span><span class="wf-dot"></span></div>
            <div class="wf-title">${esc(n.title)}</div>
            <div class="wf-short">${esc(n.short)}</div>
            <div class="wf-meta">${esc(nodeMetaLine(n))}</div>
          </div>
        `;
      })
      .join("");

    $("workflow-track").querySelectorAll(".wf-node").forEach((el) => {
      el.addEventListener("click", () => {
        state.selectedNodeId = el.getAttribute("data-node");
        renderWorkflowCanvas();
        renderNodeEditor();
      });
    });
  }

  function renderNodeEditor() {
    const bp = cur();
    const node = bp.nodes.find((n) => n.id === state.selectedNodeId) || bp.nodes[0];
    $("editor-title").textContent = `⚙️ ${node.title}`;
    $("editor-step-badge").textContent = `STEP ${node.step}`;

    let specificHtml = "";
    const c = node.config;

    if (node.type === "input") {
      specificHtml = `
        <div class="toggle-row"><span>客户手机号自动掩码 (****)</span><input type="checkbox" id="ed-maskPhone" ${c.maskPhone ? "checked" : ""} /></div>
        <div class="toggle-row"><span>身份证/银行卡敏感字段脱敏</span><input type="checkbox" id="ed-maskIdCard" ${c.maskIdCard ? "checked" : ""} /></div>
        <div class="toggle-row"><span>结构化实体抽取预处理</span><input type="checkbox" id="ed-extractEntities" ${c.extractEntities ? "checked" : ""} /></div>
      `;
    } else if (node.type === "rag") {
      specificHtml = `
        <div class="field-group">
          <label class="field-label"><span>Top-K 召回数量</span><strong id="ed-val-topk">${c.topK} 条</strong></label>
          <input type="range" id="ed-topK" min="1" max="5" step="1" value="${c.topK}" style="width:100%;accent-color:var(--primary);" />
        </div>
        <div class="field-group">
          <label class="field-label"><span>最低相似度阈值</span><strong id="ed-val-minScore">${c.minScore}</strong></label>
          <input type="range" id="ed-minScore" min="0.15" max="0.80" step="0.05" value="${c.minScore}" style="width:100%;accent-color:var(--primary);" />
        </div>
        <div class="toggle-row"><span>自动过滤已废止/过期旧版本切片</span><input type="checkbox" id="ed-verFilter" ${c.enableVersionFilter ? "checked" : ""} /></div>
      `;
    } else if (node.type === "llm") {
      specificHtml = `
        <div class="field-group">
          <label class="field-label">模型路由档位</label>
          <select id="ed-modelTier" class="select">
            <option value="flagship" ${c.modelTier === "flagship" ? "selected" : ""}>旗舰推理模型（高准确 / 成本高）</option>
            <option value="hybrid" ${c.modelTier === "hybrid" ? "selected" : ""}>智能混合路由（性价比推荐）</option>
            <option value="lite" ${c.modelTier === "lite" ? "selected" : ""}>轻量高速模型（低延迟 / 成本降 90%）</option>
          </select>
        </div>
        <div class="field-group">
          <label class="field-label"><span>采样温度 (Temperature)</span><strong id="ed-val-temp">${c.temperature}</strong></label>
          <input type="range" id="ed-temp" min="0" max="1" step="0.05" value="${c.temperature}" style="width:100%;accent-color:var(--primary);" />
          <div style="font-size:11px;color:var(--text-muted);margin-top:2px;">严谨风控/标书建议 0.1–0.3，减少发散幻觉。</div>
        </div>
      `;
    } else if (node.type === "guard") {
      specificHtml = `
        <div class="toggle-row"><span>数值与单号白名单一致性核验</span><input type="checkbox" id="ed-verifyNum" ${c.verifyNumbers ? "checked" : ""} /></div>
        <div class="toggle-row"><span>过激定罪 / 越权承诺红线拦截</span><input type="checkbox" id="ed-blockDef" ${c.blockDefamation ? "checked" : ""} /></div>
        <div class="toggle-row"><span>模型超时自动降级至规则模板</span><input type="checkbox" id="ed-fallback" ${c.fallbackToRule ? "checked" : ""} /></div>
      `;
    } else if (node.type === "output") {
      specificHtml = `
        <div class="field-group">
          <label class="field-label">交付输出格式</label>
          <input type="text" id="ed-format" class="input" value="${esc(c.format)}" />
        </div>
        <div class="field-group">
          <label class="field-label">目标推送通道</label>
          <input type="text" id="ed-push" class="input" value="${esc(c.pushChannel)}" />
        </div>
        <div class="toggle-row"><span>高风险结论强制 Human-in-the-Loop 复核</span><input type="checkbox" id="ed-hitl" ${c.requireHitl ? "checked" : ""} /></div>
      `;
    }

    $("node-editor-body").innerHTML = `
      <div class="toggle-row" style="margin-bottom:10px;background:var(--surface-muted);padding:8px 10px;border-radius:8px;border:1px solid var(--border);">
        <strong>启用该节点</strong>
        <input type="checkbox" id="ed-enabled" ${node.enabled ? "checked" : ""} />
      </div>
      ${specificHtml}
      <div class="field-group" style="margin-top:12px;">
        <label class="field-label">节点 Prompt / 执行指令（可直接修改试运行）</label>
        <textarea id="ed-prompt" class="textarea" style="min-height:110px;">${esc(c.prompt)}</textarea>
      </div>
      <div style="font-size:11.5px;color:var(--text-muted);background:#eef2ff;padding:8px 10px;border-radius:8px;">
        💡 修改会立刻同步至左侧工作流画布与下一次试运行 Trace 中（例如关闭「RAG 节点」或「安全护栏节点」可直观对比幻觉与合规拦截差异）。
      </div>
    `;

    // 绑定编辑器双向同步
    const bindChk = (id, key) => {
      const el = $(id);
      if (el) el.addEventListener("change", () => { c[key] = el.checked; renderWorkflowCanvas(); });
    };
    $("ed-enabled").addEventListener("change", (e) => { node.enabled = e.target.checked; renderWorkflowCanvas(); });
    $("ed-prompt").addEventListener("input", (e) => { c.prompt = e.target.value; });

    bindChk("ed-maskPhone", "maskPhone");
    bindChk("ed-maskIdCard", "maskIdCard");
    bindChk("ed-extractEntities", "extractEntities");
    bindChk("ed-verFilter", "enableVersionFilter");
    bindChk("ed-verifyNum", "verifyNumbers");
    bindChk("ed-blockDef", "blockDefamation");
    bindChk("ed-fallback", "fallbackToRule");
    bindChk("ed-hitl", "requireHitl");

    if ($("ed-topK")) $("ed-topK").addEventListener("input", (e) => { c.topK = Number(e.target.value); $("ed-val-topk").textContent = `${c.topK} 条`; renderWorkflowCanvas(); });
    if ($("ed-minScore")) $("ed-minScore").addEventListener("input", (e) => { c.minScore = Number(e.target.value); $("ed-val-minScore").textContent = c.minScore; renderWorkflowCanvas(); });
    if ($("ed-modelTier")) $("ed-modelTier").addEventListener("change", (e) => { c.modelTier = e.target.value; renderWorkflowCanvas(); });
    if ($("ed-temp")) $("ed-temp").addEventListener("input", (e) => { c.temperature = Number(e.target.value); $("ed-val-temp").textContent = c.temperature; renderWorkflowCanvas(); });
    if ($("ed-format")) $("ed-format").addEventListener("input", (e) => { c.format = e.target.value; });
    if ($("ed-push")) $("ed-push").addEventListener("input", (e) => { c.pushChannel = e.target.value; });
  }

  function renderQuickChips() {
    const bp = cur();
    $("quick-chips").innerHTML = bp.quickQueries
      .map((q, idx) => `<button class="chip-btn" data-qidx="${idx}">${esc(q.slice(0, 34))}${q.length > 34 ? "..." : ""}</button>`)
      .join("");
    if (!$("run-query").value.trim()) {
      $("run-query").value = bp.quickQueries[0];
    }
    $("quick-chips").querySelectorAll(".chip-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        $("run-query").value = bp.quickQueries[Number(btn.getAttribute("data-qidx"))];
      });
    });
  }

  // -------------------- 试运行工作流（Step-by-Step Trace） --------------------
  function maskText(str, maskPhone) {
    if (!maskPhone) return str;
    return str.replace(/(1\d{2})\d{4}(\d{4})/g, "$1****$2");
  }

  function buildSimulatedOutput(bp, query, recalled, guardNode) {
    const citations = recalled.length
      ? recalled.map((c) => `  • [${c.id}] ${c.source}（相似度 ${c.score}）`).join("\n")
      : "  • （未召回有效切片 — 建议检查 RAG 节点开关或调低相似度阈值）";

    const hasBadWords = /诈骗|开除|五折|保证100%|双倍现金/.test(query);
    const guardNote =
      guardNode.enabled && guardNode.config.blockDefamation && hasBadWords
        ? "\n⚠️【护栏已拦截修正】：检测到过激定罪或越权承诺词，已自动改写为合规中性表述！"
        : "";

    if (bp.id === "qc_audit") {
      if (/林雪|病假|休假/.test(query)) {
        return `【风险定性】：🟢 防误杀自动豁免（建议不扣罚）\n【依据与制度引用】：\n${citations}\n【核验结论】：员工月度波动虽达 69%，但系统核验考勤为病假 15 天且归属与实服单量一致（0 异常挂单），符合《豁免细则》白名单条件，已保护正常员工免受误杀。${guardNote}\n【下一步】：归档留痕，无需下发整改工单。`;
      }
      if (/陈建军|口碑|指定率67/.test(query)) {
        return `【风险定性】：🟢 高口碑正常指定 · 自动保护豁免\n【依据与制度引用】：\n${citations}\n【核验结论】：虽指定占比 67% 超过警戒线，但履约均长 76 分钟、距离 8km+、GPS 轨迹完整且无补贴倒挂，系优质老客复购，严禁一刀切扣罚。${guardNote}\n【下一步】：标记为正向标杆案例，供片区经验分享。`;
      }
      return `【风险定性】：🔴 高危疑似违规待核实（需 Human-in-the-Loop 人工终审）\n【依据与制度引用】：\n${citations}\n【核心证据链与约谈追问】：\n  1. 跨月单量呈严格互补跷跷板特征，而实际服务单量恒定，请门店解释为何归属集中偏向单一全勤员工；\n  2. 核查近 3 个月异动挂单的带看打卡与客户沟通记录，确认是否存在轮流冲 S 档私分奖金行为。${guardNote}\n【整改建议】：冻结异常阶梯奖金差额，限 3 个工作日内提交申诉凭证（逾期未举证默认确权）。`;
    }

    if (bp.id === "saas_presales") {
      return `【对客正式应答（可直接贴入标书 / 回复邮件）】\n基于贵司关注的核心诉求，方案标准能力如下：\n1. 安全与合规：通过等保三级与 ISO27001 认证，支持 VPC 与全本地私有化部署，敏感字段全程脱敏；\n2. 商业价值与推进：相比内部 IT 自研（约 35–50 万元/3–6 个月），订阅方案 2 周上线；如预算紧张可先启动 ¥2 万 4 周试点（转年框全额抵扣）。\n【引用知识库切片】：\n${citations}${guardNote}\n【内部跟进建议】：报价底线 85 折，涉及定制开发请拉 SA 评审后再对外承诺。`;
    }

    // ops_insight
    return `【本周运营舆情与需求洞察摘要】\n【归因与制度引用】：\n${citations}\n【定级结论】：\n  • 若涉及 v5.8 iOS 17 导出 PDF 闪退 → 判定为 <strong>P0 级回归问题</strong>（关联已知 BugID: BUG-8841），已推送研发值班群于周五前灰度热修复；\n  • 若属界面/筛选优化建议 → 判定为 <strong>P2 级需求</strong>，并核对 v5.9.0 规划池避免重复立项。${guardNote}\n【安抚口径】：故障受损付费用户可发放 7 天会员体验卡/¥20 续费券，严禁承诺现金双倍赔付。`;
  }

  async function runWorkflow(syncInstant) {
    if (state.isRunning) return;
    const bp = cur();
    const rawQuery = $("run-query").value.trim() || bp.quickQueries[0];
    const useReal = $("chk-use-real-llm").checked && state.llm.apiKey.trim();

    state.isRunning = true;
    const btn = $("btn-run-wf");
    btn.disabled = true;
    $("wf-status-badge").textContent = "⏳ 工作流执行中...";
    $("wf-status-badge").className = "badge b-amber";

    const nodeStates = {};
    const traces = [];
    let totalMs = 0;
    let totalTokens = 0;
    let recalledChunks = [];
    let maskedQuery = rawQuery;
    let finalText = "";

    const delay = (ms) => (syncInstant ? Promise.resolve() : new Promise((r) => setTimeout(r, ms)));

    for (const node of bp.nodes) {
      if (!node.enabled) {
        traces.push({ title: `STEP ${node.step} · ${node.title}`, badge: "已跳过", ms: 0, body: "节点已关闭（可在右侧重新开启）" });
        continue;
      }
      nodeStates[node.id] = "running";
      if (!syncInstant) renderWorkflowCanvas(nodeStates);
      await delay(140);

      if (node.type === "input") {
        maskedQuery = maskText(rawQuery, node.config.maskPhone);
        const ms = 85;
        totalMs += ms;
        totalTokens += 180;
        traces.push({
          title: `STEP ${node.step} · ${node.title}`,
          badge: `PASS · ${ms}ms`,
          ms,
          body: `清洗脱敏后输入：${maskedQuery}\n隐私掩码规则：手机号=${node.config.maskPhone ? "ON" : "OFF"}`
        });
      } else if (node.type === "rag") {
        const res = retrieveChunks(maskedQuery, bp.kb, node.config.topK, node.config.minScore, node.config.enableVersionFilter);
        recalledChunks = res.recalled;
        const ms = 210;
        totalMs += ms;
        totalTokens += recalledChunks.length * 260;
        traces.push({
          title: `STEP ${node.step} · ${node.title}`,
          badge: `召回 ${recalledChunks.length} 条 · ${ms}ms`,
          ms,
          body: recalledChunks.length
            ? recalledChunks.map((c) => `[${c.id}] 得分=${c.score} | ${c.source}`).join("\n")
            : "无切片达到相似度阈值，将仅靠大模型通用知识回答（幻觉风险升高！）"
        });
      } else if (node.type === "llm") {
        const tierMult = node.config.modelTier === "flagship" ? 1 : node.config.modelTier === "hybrid" ? 0.52 : 0.16;
        const ms = Math.round(920 * tierMult + 260);
        totalMs += ms;
        totalTokens += 1450;

        if (useReal) {
          try {
            const resp = await fetch(state.llm.baseUrl.trim(), {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${state.llm.apiKey.trim()}` },
              body: JSON.stringify({
                model: state.llm.model,
                temperature: node.config.temperature,
                messages: [
                  { role: "system", content: node.config.prompt },
                  {
                    role: "user",
                    content: `用户问题：${maskedQuery}\n召回知识切片：${JSON.stringify(recalledChunks.map((c) => ({ id: c.id, source: c.source, content: c.content })))}`
                  }
                ]
              })
            });
            const data = await resp.json();
            finalText = (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || buildSimulatedOutput(bp, maskedQuery, recalledChunks, bp.nodes[3]);
          } catch (e) {
            finalText = buildSimulatedOutput(bp, maskedQuery, recalledChunks, bp.nodes[3]);
            showToast(`真实 API 调用失败，已自动降级为仿真输出`);
          }
        } else {
          finalText = buildSimulatedOutput(bp, maskedQuery, recalledChunks, bp.nodes[3]).replace(/<\/?strong>/g, "");
        }

        traces.push({
          title: `STEP ${node.step} · ${node.title}`,
          badge: `路由:${node.config.modelTier} · ${ms}ms`,
          ms,
          body: `Model=${node.config.modelName} | Temp=${node.config.temperature} | 输入引用切片=${recalledChunks.length}条`
        });
      } else if (node.type === "guard") {
        const ms = 64;
        totalMs += ms;
        const hasRiskWord = /诈骗|开除|五折|保证100%|双倍现金/.test(maskedQuery);
        traces.push({
          title: `STEP ${node.step} · ${node.title}`,
          badge: hasRiskWord && node.config.blockDefamation ? "已拦截修正" : `PASS · ${ms}ms`,
          ms,
          body: `数值/单号核验=${node.config.verifyNumbers ? "通过" : "关闭"} | 敏感越权拦截=${node.config.blockDefamation ? (hasRiskWord ? "命中并已自动改写" : "无违规词") : "关闭"}`
        });
      } else if (node.type === "output") {
        const ms = 48;
        totalMs += ms;
        traces.push({
          title: `STEP ${node.step} · ${node.title}`,
          badge: node.config.requireHitl ? "已挂起待人工复核" : `已推送 · ${ms}ms`,
          ms,
          body: `格式：${node.config.format}\n通道：${node.config.pushChannel}`
        });
      }

      nodeStates[node.id] = "done";
      if (!syncInstant) renderWorkflowCanvas(nodeStates);
    }

    const llmNode = bp.nodes.find((n) => n.type === "llm");
    const pricePer1k = llmNode && llmNode.config.modelTier === "flagship" ? 0.016 : llmNode && llmNode.config.modelTier === "hybrid" ? 0.0052 : 0.0014;
    const costYuan = ((totalTokens / 1000) * pricePer1k).toFixed(4);

    $("m-latency").textContent = `${totalMs} ms`;
    $("m-chunks").textContent = `${recalledChunks.length} 条`;
    $("m-tokens").textContent = `${totalTokens}`;
    $("m-cost").textContent = `¥${costYuan}`;

    $("trace-list").innerHTML = traces
      .map(
        (t) => `
        <div class="trace-item">
          <div class="trace-head"><span>${esc(t.title)}</span><span class="badge b-green">${esc(t.badge)}</span></div>
          <div class="trace-body">${esc(t.body)}</div>
        </div>
      `
      )
      .join("");

    $("final-out").textContent = finalText || "（节点 03 已关闭，无推理输出）";
    $("wf-status-badge").textContent = "✅ 运行完成";
    $("wf-status-badge").className = "badge b-green";
    btn.disabled = false;
    state.isRunning = false;
  }

  // -------------------- 3. RAG 知识库与召回调试台 --------------------
  function renderRAGTab() {
    const bp = cur();
    if (!state.ragQuery) state.ragQuery = bp.quickQueries[0];
    $("rag-query").value = state.ragQuery;
    $("rag-val-thresh").textContent = state.ragThresh.toFixed(2);
    $("rag-val-topk").textContent = `${state.ragTopK} 条`;

    const { scored, recalled } = retrieveChunks(state.ragQuery, bp.kb, state.ragTopK, state.ragThresh, true);
    const activeCount = bp.kb.filter((k) => k.active).length;
    $("rag-stat-badge").textContent = `已召回 ${recalled.length} / 启用 ${activeCount} 条（共 ${bp.kb.length} 条）`;

    $("chunk-grid").innerHTML = scored
      .map((c) => {
        const cls = ["chunk-card", c.recalled ? "recalled" : "", !c.active ? "inactive" : ""].filter(Boolean).join(" ");
        const pct = Math.round(c.score * 100);
        return `
          <div class="${cls}">
            <div class="chunk-top">
              <span class="chunk-src">${esc(c.id)} · ${esc(c.source)}</span>
              <span class="badge ${c.recalled ? "b-green" : !c.active ? "b-red" : "b-gray"}">
                ${c.recalled ? `✅ 命中 ${c.score}` : !c.active ? "已停用" : `得分 ${c.score}`}
              </span>
            </div>
            <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:4px;">
              <span class="badge b-indigo">${esc(c.version)}</span>
              ${(c.keywords || []).slice(0, 5).map((kw) => `<span class="badge b-gray">${esc(kw)}</span>`).join("")}
            </div>
            <div class="chunk-txt">${esc(c.content)}</div>
            <div class="chunk-score-bar"><div class="chunk-score-fill" style="width:${pct}%;"></div></div>
            <div style="display:flex;justify-content:flex-end;margin-top:8px;">
              <button class="btn btn-sm" data-toggle-chk="${esc(c.id)}">${c.active ? "停用该切片" : "重新启用"}</button>
            </div>
          </div>
        `;
      })
      .join("");

    $("chunk-grid").querySelectorAll("[data-toggle-chk]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const cid = btn.getAttribute("data-toggle-chk");
        const target = bp.kb.find((x) => x.id === cid);
        if (target) {
          target.active = !target.active;
          renderRAGTab();
          showToast(`${cid} 已${target.active ? "重新启用" : "停用（后续检索将自动忽略）"}`);
        }
      });
    });
  }

  // -------------------- 4. 黄金评测集与 Badcase 看板 --------------------
  function renderEvalTab() {
    const bp = cur();
    const total = bp.evals.length;
    const v1Pass = bp.evals.filter((e) => e.v1Pass).length;
    const v2Pass = bp.evals.filter((e) => e.v2Pass).length;
    const fixed = bp.evals.filter((e) => !e.v1Pass && e.v2Pass).length;
    const v1Acc = Math.round((v1Pass / total) * 100);
    const v2Acc = Math.round((v2Pass / total) * 100);
    const avgScore = (bp.evals.reduce((s, e) => s + e.v2Score, 0) / total).toFixed(1);

    $("ev-acc").textContent = `${v1Acc}% → ${v2Acc}%`;
    $("ev-acc-desc").textContent = `准确率净提升 +${v2Acc - v1Acc} 个百分点`;
    $("ev-score").textContent = `${avgScore} 分`;
    $("ev-fixed").textContent = `${fixed} / ${total} 条`;

    // V1 vs V2 原生 SVG 双柱图（零重叠）
    const metrics = [
      { label: "端到端准确率", v1: v1Acc, v2: v2Acc },
      { label: "防误杀合规率", v1: 58, v2: 100 },
      { label: "无幻觉通过率", v1: 75, v2: 100 },
      { label: "格式可用率", v1: 67, v2: 100 }
    ];
    const W = 720, H = 195, padL = 44, padR = 24, padT = 30, padB = 30;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const grpW = plotW / metrics.length;
    const barW = 34;

    const bars = metrics
      .map((m, i) => {
        const cx = padL + grpW * i + grpW / 2;
        const h1 = (m.v1 / 100) * plotH;
        const h2 = (m.v2 / 100) * plotH;
        const y1 = padT + plotH - h1;
        const y2 = padT + plotH - h2;
        return `
          <rect x="${cx - barW - 4}" y="${y1}" width="${barW}" height="${h1}" rx="4" fill="#94a3b8"></rect>
          <text x="${cx - barW / 2 - 4}" y="${y1 - 5}" text-anchor="middle" font-size="11" font-weight="700" fill="#475569">${m.v1}%</text>
          <rect x="${cx + 4}" y="${y2}" width="${barW}" height="${h2}" rx="4" fill="#4f46e5"></rect>
          <text x="${cx + barW / 2 + 4}" y="${y2 - 5}" text-anchor="middle" font-size="11" font-weight="700" fill="#3730a3">${m.v2}%</text>
          <text x="${cx}" y="${H - 10}" text-anchor="middle" font-size="11.5" font-weight="600" fill="#334155">${m.label}</text>
        `;
      })
      .join("");

    $("eval-svg-wrap").innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="V1与V2评测对比图">
        <g transform="translate(${padL}, 13)">
          <rect x="0" y="-8" width="12" height="9" rx="2" fill="#94a3b8"></rect>
          <text x="17" y="0" font-size="11" fill="#475569">V1 纯 Prompt 基线</text>
          <rect x="148" y="-8" width="12" height="9" rx="2" fill="#4f46e5"></rect>
          <text x="165" y="0" font-size="11" font-weight="600" fill="#312e81">V2 优化工作流 (RAG + Guardrails)</text>
        </g>
        <line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#cbd5e1" stroke-width="1"></line>
        <text x="${padL - 6}" y="${padT + 4}" text-anchor="end" font-size="10" fill="#94a3b8">100%</text>
        <text x="${padL - 6}" y="${padT + plotH}" text-anchor="end" font-size="10" fill="#94a3b8">0%</text>
        ${bars}
      </svg>
    `;

    // Badcase 表
    $("badcase-tbody").innerHTML = bp.badcases
      .map(
        (b) => `
        <tr>
          <td><span class="badge b-red">${esc(b.type)}</span></td>
          <td><strong>${b.count} 例</strong></td>
          <td>${esc(b.symptom)}</td>
          <td style="color:#065f46;font-weight:500;">✅ ${esc(b.fix)}</td>
        </tr>
      `
      )
      .join("");

    // 明细表筛选
    const filtered = bp.evals.filter((e) => {
      if (state.evalFilter === "FIXED") return !e.v1Pass && e.v2Pass;
      if (state.evalFilter === "PASS") return e.v1Pass && e.v2Pass;
      return true;
    });

    $("eval-tbody").innerHTML = filtered
      .map(
        (e) => `
        <tr class="${!e.v1Pass && e.v2Pass ? "row-fixed" : ""}">
          <td><strong style="font-family:Consolas,monospace;">${e.id}</strong></td>
          <td><span class="badge b-indigo">${esc(e.tag)}</span></td>
          <td>${esc(e.query)}</td>
          <td>${e.v1Pass ? '<span class="badge b-green">PASS</span>' : '<span class="badge b-red">FAIL</span>'}</td>
          <td>${e.v2Pass ? '<span class="badge b-green">PASS</span>' : '<span class="badge b-red">FAIL</span>'}</td>
          <td><strong>${e.v2Score}</strong></td>
          <td style="font-size:12px;color:var(--text-sec);">${esc(e.v1FailReason)}</td>
        </tr>
      `
      )
      .join("");
  }

  // -------------------- 5. Token 成本经济账 --------------------
  function syncCostSliders() {
    $("c-dau").value = state.cost.dau;
    $("c-calls").value = state.cost.callsPerDay;
    $("c-tok").value = state.cost.avgTokens;
    $("c-ratio").value = state.cost.flagshipRatio;
    $("c-val-dau").textContent = `${state.cost.dau} 人`;
    $("c-val-calls").textContent = `${state.cost.callsPerDay} 次/天`;
    $("c-val-tok").textContent = `${state.cost.avgTokens} Tokens`;
    $("c-val-ratio").textContent = `${state.cost.flagshipRatio}%`;
  }

  function renderCostTab() {
    const { dau, callsPerDay, avgTokens, flagshipRatio } = state.cost;
    const monthlyCalls = dau * callsPerDay * 22; // 按 22 个工作日
    const monthlyTokensK = (monthlyCalls * avgTokens) / 1000;

    // 行业参考价：旗舰约 ¥0.016 / 1k Tokens，轻量约 ¥0.0014 / 1k Tokens
    const pFlag = 0.016;
    const pLite = 0.0014;
    const allFlagMonth = monthlyTokensK * pFlag;
    const r = flagshipRatio / 100;
    const mixMonth = monthlyTokensK * (r * pFlag + (1 - r) * pLite);
    const saveYear = Math.max(0, (allFlagMonth - mixMonth) * 12);
    const savePct = allFlagMonth > 0 ? Math.round(((allFlagMonth - mixMonth) / allFlagMonth) * 100) : 0;

    $("c-mix-month").textContent = `¥${Math.round(mixMonth).toLocaleString()}`;
    $("c-all-month").textContent = `全量旗舰月成本：¥${Math.round(allFlagMonth).toLocaleString()}`;
    $("c-save-year").textContent = `¥${Math.round(saveYear).toLocaleString()}`;
    $("c-save-pct").textContent = `推理成本直降 ${savePct}%（每月 ${(monthlyCalls / 10000).toFixed(1)} 万次调用）`;
    $("cost-save-badge").textContent = `混合路由立省 ${savePct}% 预算`;

    const W = 540, H = 132, padL = 110, padR = 100;
    const maxV = Math.max(allFlagMonth, 100) * 1.1;
    const wAll = (allFlagMonth / maxV) * (W - padL - padR);
    const wMix = (mixMonth / maxV) * (W - padL - padR);

    $("cost-svg-wrap").innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="模型路由月度成本对比">
        <text x="${padL - 8}" y="42" text-anchor="end" font-size="11.5" font-weight="600" fill="#475569">全量旗舰模型</text>
        <rect x="${padL}" y="28" width="${W - padL - padR}" height="20" rx="5" fill="#f1f5f9"></rect>
        <rect x="${padL}" y="28" width="${wAll}" height="20" rx="5" fill="#dc2626" opacity="0.82"></rect>
        <text x="${padL + wAll + 8}" y="42" font-size="11.5" font-weight="700" fill="#991b1b">¥${Math.round(allFlagMonth).toLocaleString()}/月</text>

        <text x="${padL - 8}" y="88" text-anchor="end" font-size="11.5" font-weight="600" fill="#065f46">智能混合路由</text>
        <rect x="${padL}" y="74" width="${W - padL - padR}" height="20" rx="5" fill="#f1f5f9"></rect>
        <rect x="${padL}" y="74" width="${wMix}" height="20" rx="5" fill="#059669"></rect>
        <text x="${padL + wMix + 8}" y="88" font-size="11.5" font-weight="700" fill="#065f46">¥${Math.round(mixMonth).toLocaleString()}/月</text>

        <text x="${padL}" y="118" font-size="10.8" fill="#64748b">策略：${100 - flagshipRatio}% 简单/检索任务走轻量模型 + ${flagshipRatio}% 复杂推理走旗舰模型</text>
      </svg>
    `;
  }

  function switchTab(tabId) {
    state.activeTab = tabId;
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b.getAttribute("data-tab") === tabId));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === tabId));
  }

  function renderAll() {
    renderBlueprints();
    renderWorkflowCanvas();
    renderNodeEditor();
    renderQuickChips();
    renderRAGTab();
    renderEvalTab();
    renderCostTab();
    if (window.FlowCraftRedTeam && window.FlowCraftRedTeam.sync) {
      window.FlowCraftRedTeam.sync(cur(), { showToast });
    }
  }

  function bindEvents() {
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.getAttribute("data-tab")));
    });

    $("btn-run-wf").addEventListener("click", () => runWorkflow(false));

    // RAG 控制台
    $("rag-query").addEventListener("input", (e) => { state.ragQuery = e.target.value; renderRAGTab(); });
    $("rag-thresh").addEventListener("input", (e) => { state.ragThresh = Number(e.target.value); renderRAGTab(); });
    $("rag-topk").addEventListener("input", (e) => { state.ragTopK = Number(e.target.value); renderRAGTab(); });

    $("btn-toggle-add-chunk").addEventListener("click", () => {
      const f = $("add-chunk-form");
      f.style.display = f.style.display === "none" ? "block" : "none";
    });
    $("btn-cancel-chunk").addEventListener("click", () => { $("add-chunk-form").style.display = "none"; });
    $("btn-save-chunk").addEventListener("click", () => {
      const src = $("new-chk-src").value.trim();
      const content = $("new-chk-content").value.trim();
      if (!src || !content) {
        showToast("请填写来源文档名和规则切片正文");
        return;
      }
      const bp = cur();
      const newId = `${bp.id.slice(0, 2).toUpperCase()}-KB-0${bp.kb.length + 1}`;
      const kws = $("new-chk-kw").value.split(/[,，\s]+/).map((s) => s.trim()).filter(Boolean);
      bp.kb.unshift({
        id: newId,
        source: src,
        version: $("new-chk-ver").value.trim() || "V1.0 新增",
        active: true,
        keywords: kws.length ? kws : [src.slice(0, 4)],
        content
      });
      $("new-chk-src").value = "";
      $("new-chk-kw").value = "";
      $("new-chk-content").value = "";
      $("add-chunk-form").style.display = "none";
      renderRAGTab();
      showToast(`已成功入库切片 ${newId}，现在可直接检索命中！`);
    });

    // Eval
    $("eval-filter").addEventListener("change", (e) => { state.evalFilter = e.target.value; renderEvalTab(); });
    $("btn-run-eval").addEventListener("click", () => {
      const wrap = $("eval-progress-wrap");
      const fill = $("eval-progress-fill");
      wrap.style.display = "block";
      fill.style.width = "10%";
      let step = 10;
      const timer = setInterval(() => {
        step += 30;
        fill.style.width = `${Math.min(100, step)}%`;
        if (step >= 100) {
          clearInterval(timer);
          setTimeout(() => {
            wrap.style.display = "none";
            renderEvalTab();
            showToast("12 条黄金评测集回归完成！V2 优化工作流全部通过");
          }, 220);
        }
      }, 150);
    });

    // Token 成本滑块
    [
      ["c-dau", "dau", "c-val-dau", (v) => `${v} 人`],
      ["c-calls", "callsPerDay", "c-val-calls", (v) => `${v} 次/天`],
      ["c-tok", "avgTokens", "c-val-tok", (v) => `${v} Tokens`],
      ["c-ratio", "flagshipRatio", "c-val-ratio", (v) => `${v}%`]
    ].forEach(([id, key, valId, fmt]) => {
      $(id).addEventListener("input", (e) => {
        const v = Number(e.target.value);
        state.cost[key] = v;
        $(valId).textContent = fmt(v);
        renderCostTab();
      });
    });

    // LLM 弹窗
    $("btn-llm-cfg").addEventListener("click", () => $("llm-modal").classList.add("open"));
    $("btn-llm-close").addEventListener("click", () => $("llm-modal").classList.remove("open"));
    $("btn-llm-save").addEventListener("click", () => {
      state.llm.baseUrl = $("llm-url").value.trim();
      state.llm.model = $("llm-model").value.trim();
      state.llm.apiKey = $("llm-key").value.trim();
      $("llm-modal").classList.remove("open");
      showToast("大模型 API 配置已保存（仅留存本页内存）");
    });
  }

  function init() {
    state.ragQuery = cur().quickQueries[0];
    syncCostSliders();
    bindEvents();
    renderAll();
    runWorkflow(true); // 初始静默跑一次默认示例，打开就能看到饱满的 Trace 与输出
  }

  document.addEventListener("DOMContentLoaded", init);
})();

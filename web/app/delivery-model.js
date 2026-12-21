// Delivery templates compile to ordinary LoopForge roles and LOOP definitions.
window.DeliveryModel = (() => {
  const steps = [
    [
      'scope',
      '需求分析',
      '需求分析师',
      '按原编号逐条列来源、最小交付、业务推断、待确认和增强建议。增强项默认不做。问题没有结论就留待确认。',
    ],
    [
      'design',
      '技术方案',
      '技术负责人',
      '画出模块关系和时序图。评估前后端改动、数据库、缓存、事务、安全、回退和风险。仅引入需要的组件。',
    ],
    [
      'contract',
      '接口设计',
      '接口设计师',
      '给出接口路径、权限、字段、JSON 请求和成功与失败响应。说明状态、表字段、索引、幂等和兼容。无变更写原因。',
    ],
    [
      'tests',
      '测试设计',
      '测试工程师',
      '先按原需求列测试编号、输入和预期，再拆开发任务。覆盖正常、空值、越权、重复提交和回归。写明每条命令及证据路径。',
    ],
    [
      'implement',
      '编码实现',
      '开发工程师',
      '先跑现状基线和失败用例，再最小实现。按任务列出改动文件、命令和输出。保留所有测试和用户改动。',
    ],
    [
      'review',
      '代码审核',
      '代码审核员',
      '逐条对照原始需求、测试和实际差异，检查权限、数据安全、事务和性能。输出文件位置、复现方法与问题等级。严重或主要问题必须判失败并反馈给开发。',
    ],
    [
      'integration',
      '自动联调',
      '联调工程师',
      '在隔离测试环境验证请求、响应、数据变化和 UI 操作。只用合成数据，标明模拟或真实联调，留下报告和断言。',
    ],
    [
      'regression',
      '回归交付',
      '验收负责人',
      '复跑相关测试。逐条输出 需求编号 | 用例编号 | 预期 | 实际 | 证据位置 | 结论。未运行必须列为未验证。记录问题、决策和下一步。',
    ],
  ];
  const presets = [
    ['完整研发', '01234567'],
    ['小需求', '03457'],
    ['修复缺陷', '34567'],
    ['重构代码', '13457'],
    ['只出方案', '0123'],
    ['只做审核', '5'],
  ];
  const names = { 'scope-ok': '确认需求范围', 'plan-ok': '确认开发方案' };
  function summaryGroups(items) {
    const groups = { active: [], action: [], done: [] };
    for (const r of items) {
      const attention = Object.values(r.nodes || {}).some((n) =>
        ['waiting_approval', 'pending_input', 'failed'].includes(n.status),
      );
      if (r.status === 'succeeded') groups.done.push(r);
      else if (['cancelled', 'canceled', 'skipped'].includes(r.status)) continue;
      else if (
        attention ||
        ['waiting', 'paused', 'failed', 'waiting_approval', 'pending_input', 'blocked'].includes(r.status)
      )
        groups.action.push(r);
      else if (['running', 'queued', 'pending'].includes(r.status)) groups.active.push(r);
    }
    return groups;
  }
  const states = {
    ready: '待运行',
    draft: '草稿',
    pending_input: '待补充',
    blocked: '受阻',
    canceled: '已取消',
    succeeded: '已完成',
    waiting: '待确认',
    waiting_approval: '待确认',
    running: '执行中',
    failed: '失败',
    cancelled: '已取消',
    paused: '已暂停',
    pending: '未开始',
    queued: '排队中',
    skipped: '已跳过',
  };
  const defaults = () => ({
    preset: 0,
    ids: presets[0][1],
    max: 3,
    scope: true,
    plan: true,
    executor: 'codex',
    rules: [],
    skills: [],
    guides: true,
    stopRepeat: true,
    browser: false,
    db: true,
    middleware: true,
    policy: '遵守项目已有的包结构和开发规范。不得使用生产数据。不得自动推送、合并、部署或记录凭据。',
    prompts: steps.map((s) => s[3]),
  });
  const selected = (c) => steps.filter((s, i) => c.ids.includes(String(i)));
  function validate(c) {
    if (!/^[0-7]+$/.test(c.ids) || [...new Set(c.ids)].sort().join('') !== c.ids)
      throw Error('请按顺序选择至少一个阶段。');
    if (!c.ids || !Number.isInteger(c.max) || c.max < 0 || c.max > 10)
      throw Error('至少开启一个阶段，返工上限为 0 到 10。');
    if (c.ids.includes('4') && (!c.ids.includes('3') || !c.ids.includes('5') || !c.ids.includes('7')))
      throw Error('涉及开发必须保留测试设计、代码审核和回归交付。');
    if (c.plan && c.ids.startsWith('4')) throw Error('缺少开发前的方案或测试材料。');
    if (selected(c).some((s) => !c.prompts[steps.indexOf(s)]?.trim()))
      throw Error('开启的步骤需填写工作要求。');
  }
  function prompt(c, step) {
    const [id, name] = step;
    return [
      name + ' · ' + c.prompts[steps.indexOf(step)],
      c.policy,
      id === 'design' && c.db
        ? '数据库专项检查：列出表结构、索引、事务边界、数据迁移及回退办法。没有数据库变更时写明原因。'
        : '',
      id === 'design' && c.middleware
        ? '中间件专项检查：逐项判断缓存、消息、定时任务是否必要，说明失效、重复消费与补偿。'
        : '',
      ['review', 'integration', 'regression'].includes(id)
        ? '对照需求和实际证据给结论。需修复时列出稳定的用例编号和原因，请求返工。缺失凭据或环境请暂停并说明。'
        : '',
      '只在当前角色完成这一步，不启动子 Agent。读取本次需求、审批反馈和已完成的上游制品。以中文将结果保存到 ' +
        id +
        '.md。保留需求编号。范围确认前不改代码。未批准的需求不得加入；无法执行必须报告阻塞。严禁删改用例、伪造报告、降低验收标准。',
      c.guides && window.deliveryGuides[id]
        ? '附录仅供参考，以本次要求为准。\n' + window.deliveryGuides[id]
        : '',
    ].join('\n');
  }
  function workflow(c, { projectId, id, title, demo, sandbox, broken, check }) {
    validate(c);
    const nodes = [],
      agents = [];
    function add(n) {
      nodes.push({
        maxAttempts: 1,
        maxReworks: 0,
        position: { x: 100 + 245 * nodes.length, y: 200 },
        ...n,
      });
    }
    function gate(id, target, taskPrompt) {
      add({
        id,
        name: names[id],
        taskPrompt,
        type: 'approval',
        ...(c.max ? { rejectTo: target, maxReworks: c.max } : {}),
      });
    }
    for (const step of selected(c)) {
      const [key, name, role] = step;
      if (key === 'implement' && c.plan)
        gate(
          'plan-ok',
          c.ids.includes('1') ? 'design' : 'tests',
          '请检查接口、数据、任务与测试用例，确认后才能实施。',
        );
      const refuse =
        c.max > 0 && c.ids.includes('4') && ['review', 'integration', 'regression'].includes(key);
      const path = broken && key === 'implement' ? 'broken' : key;
      const node = {
        id: key,
        name,
        artifactOutputs: [{ name: key, path: path + '.md', required: true, mediaType: 'text/markdown' }],
      };
      if (refuse)
        Object.assign(node, {
          onFailure: 'reject',
          rejectTo: 'implement',
          maxReworks: c.max,
          stopOnRepeat: !!c.stopRepeat,
        });
      if (demo) Object.assign(node, { type: 'script', scriptLanguage: 'shell', script: 'fixture:' + path });
      else {
        const agentId = id + '-' + key;
        agents.push({
          id: agentId,
          name: role + ' · ' + id.slice(-5),
          projectId,
          executorId: c.executor,
          prompt: prompt(c, step),
          rules: c.rules,
          skills: c.skills,
        });
        Object.assign(node, { type: 'agent', agentId, executorId: c.executor });
      }
      add(node);
      if (key === 'scope' && c.scope) gate('scope-ok', 'scope', '确认最小交付、排除项和待解决的问题。');
      if (!demo && key === 'implement' && check?.trim())
        add({
          id: 'verify',
          name: '执行项目检查',
          type: 'script',
          scriptLanguage: 'shell',
          script: check.trim(),
          ...(c.max
            ? { onFailure: 'reject', rejectTo: key, maxReworks: c.max, stopOnRepeat: !!c.stopRepeat }
            : {}),
        });
    }
    const edges = nodes
      .slice(1)
      .map((n, i) => ({ id: 'edge' + i, source: nodes[i].id, target: n.id, when: 'success' }));
    return {
      agents,
      flow: {
        id,
        name: title,
        projectId,
        status: 'draft',
        revision: 0,
        description: demo ? '仅演练 · 合成数据，无模型调用' : '研发交付 · ' + presets[c.preset][0],
        sandboxProfileId: sandbox,
        browserVerification: !demo && !!c.browser && c.ids.includes('6'),
        nodes,
        edges,
      },
    };
  }
  function parseXml(raw) {
    const xml = new DOMParser().parseFromString(raw, 'application/xml');
    if (xml.querySelector('parsererror')) throw Error('文件内容不完整，请检查后重试。');
    return xml;
  }
  async function importText(file) {
    if (file.size > 8 * 1024 * 1024) throw Error('只支持 8 MB 以内的文档。');
    if (/\.(md|txt|csv)$/i.test(file.name)) return file.text();
    if (!/\.(xlsx|docx)$/i.test(file.name)) throw Error('请选择 md、txt、csv、docx 或 xlsx 文件。');
    const zip = await JSZip.loadAsync(file);
    let size = 0;
    async function xml(entry) {
      if (
        !entry ||
        !Number.isFinite(entry._data?.uncompressedSize) ||
        (size += entry._data.uncompressedSize) > 12 * 1024 * 1024
      )
        throw Error('解压后的资料过大或格式异常。');
      return parseXml(await entry.async('string'));
    }
    const get = (n, t) => Array.from(n.getElementsByTagNameNS('*', t));
    if (/\.docx$/i.test(file.name))
      return get(await xml(zip.file('word/document.xml')), 'p')
        .map((p) =>
          get(p, 't')
            .map((t) => t.textContent)
            .join(''),
        )
        .join('\n');
    const refs = zip.file('xl/sharedStrings.xml');
    const shared = refs ? get(await xml(refs), 'si').map((s) => s.textContent) : [];
    const lines = [];
    let used = 0;
    for (const sheet of zip.file(/^xl\/worksheets\/sheet\d+\.xml$/)) {
      for (const row of get(await xml(sheet), 'row')) {
        const cells = [];
        for (const c of get(row, 'c')) {
          const col = /^[A-Z]+/.exec(c.getAttribute('r') || '')?.[0];
          const i = col ? [...col].reduce((n, ch) => 26 * n + ch.charCodeAt(0) - 64, 0) - 1 : cells.length;
          if (i < 0 || i >= 16384) throw Error('表格列号无效。');
          const v = get(c, 'v')[0]?.textContent || '';
          const t = c.getAttribute('t');
          cells[i] =
            t === 's'
              ? shared[Number(v)] || ''
              : t === 'inlineStr'
                ? get(c, 'is')[0]?.textContent || ''
                : v;
        }
        if (cells.some(Boolean)) {
          const line =
            sheet.name.split('/').pop().replace('.xml', '') +
            ' #' +
            row.getAttribute('r') +
            '  ' +
            cells.join(' | ');
          if ((used += line.length) > 80000) throw Error('表格内容超过 8 万字，请分批导入。');
          lines.push(line);
        }
      }
    }
    return lines.join('\n');
  }
  // Produce a portable handoff from the immutable run, including failed attempts.
  function handoff(run) {
    const wf = run.workflowSnapshot;
    const rows = [
      '# ' + wf.name,
      '记录 ' + run.id + ' · ' + (states[run.status] || run.status),
      '更新时间 ' + run.updatedAt,
      '## 需求',
      run.input,
      '## 人工补充',
      run.humanContext || '无',
      '## 执行记录',
    ];
    for (const node of wf.nodes) {
      const result = run.nodes[node.id] || {};
      rows.push(
        '### ' +
          node.name +
          ' · ' +
          (states[result.status] || '未开始') +
          ' · 返工 ' +
          (result.reworkCount || 0) +
          ' 次',
        result.feedback && '反馈\n' + result.feedback,
        result.error,
        result.output || result.activity,
      );
    }
    const files = (run.artifacts || []).map(
      (a) => '- ' + a.path + ' · 第 ' + a.attempt + ' 次 · ' + a.sha256,
    );
    return rows.concat('## 产物摘要', files).filter(Boolean).join('\n\n') + '\n';
  }
  return {
    steps,
    presets,
    names,
    states,
    defaults,
    selected,
    validate,
    prompt,
    workflow,
    importText,
    handoff,
    summaryGroups,
    isDemo: (r) => r?.workflowSnapshot?.sandboxSnapshot?.profile?.driver === 'rehearsal',
  };
})();

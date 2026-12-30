/* Shared teacher tools. Notes are rendered exclusively in a separate document. */
(function (global) {
  'use strict';
  function presenter(player) {
    if (player.teacherWindow && !player.teacherWindow.closed) {
      player.teacherWindow.focus();
      return;
    }
    const w = global.open('', '_blank', 'popup,width=740,height=860');
    if (!w) {
      player.announce('请允许弹出窗口，再打开教师视图。');
      return;
    }
    w.opener = null;
    player.teacherWindow = w;
    const doc = w.document;
    doc.documentElement.lang = 'zh-CN';
    doc.title = player.lesson.topic + ' · 教师视图';
    const style = doc.createElement('style');
    style.textContent = `
      * {box-sizing:border-box}
      body {margin:0;background:#f3f6fb;color:#172339;font:16px/1.7 "Microsoft YaHei UI",system-ui,sans-serif}
      main,header {max-width:950px;margin:auto;padding:18px 24px}
      header {background:#182943;color:#fff;display:flex;flex-wrap:wrap;align-items:center;gap:12px}
      header strong {margin-right:auto} time {font:600 21px/1.2 Consolas,monospace}
      h1 {font-size:26px;line-height:1.35;margin:12px 0 18px}
      h2 {font-size:17px;margin:16px 0 6px}
      button,select {border:1px solid #b8c4d6;background:white;padding:8px 13px;border-radius:9px;color:#162942;font:inherit;cursor:pointer;max-width:100%}
      select {width:100%;text-overflow:ellipsis}
      button:hover {background:#ebf1ff}
      button:disabled {opacity:.55;cursor:default}
      button.main {color:white;background:#224cbe;border-color:#224cbe}
      nav {display:flex;gap:8px;align-items:center;flex-wrap:wrap}
      article {background:white;padding:4px 18px 18px;border-radius:12px;margin:16px 0}
      article h2 {color:#264591}p{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
      #stage,#next {color:#445571;margin:15px 0 0}
      #report {margin:12px 0;color:#783117}
      .mls-hl {background:#fff0ac;font-weight:600}
      .katex-display {overflow:auto}
      @media(max-width:480px){header,main{padding:12px}button{padding:8px;font-size:15px}}
    `;
    doc.head.appendChild(style);
    for (const css of document.querySelectorAll('style,link[rel="stylesheet"]')) {
      if (css.href?.includes('katex') || css.textContent.includes('.katex{')) doc.head.appendChild(css.cloneNode(true));
    }
    doc.body.innerHTML = `
      <header><strong>教师视图</strong><time>00:00</time><span id="duration"></span>
        <button data-act="clock">开始计时</button><button data-act="restart">归零</button></header>
      <main>
        <select aria-label="跳转到课件页"></select><p id="stage"></p><h1></h1>
        <nav><button data-act="back">上一步</button><button class="main" data-act="next">下一步</button>
        <button data-act="reveal">揭示答案</button><button data-act="skip">跳到下页</button></nav>
        <p id="next"></p>
        <article id="notes"></article>
        <nav><button data-act="check">放映检查</button><button data-act="close">关闭教师视图</button></nav>
        <p id="report" role="status"></p>
      </main>`;
    const q = selector => doc.querySelector(selector);
    const rich = (node, text) => {
      node.innerHTML = global.MathLessonRich.richHTML(text);
      global.MathLessonRich.hydrateMath(node);
    };
    const pick = q('select');
    let lastLesson = null, lastIndex = -1, started = 0, elapsed = 0;
    const clock = () => {
      const seconds = Math.floor((elapsed + (started ? Date.now() - started : 0)) / 1000);
      q('time').textContent = [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2,'0')).join(':');
      q('time').style.color = seconds >= player.lesson.duration * 60 ? '#fcd482' : '';
    };
    function update() {
      if (w.closed) return dispose();
      const { lesson, index } = player;
      const slide = lesson.slides[index];
      if (!slide) return;
      if (lastLesson !== lesson) {
        pick.replaceChildren();
        lesson.slides.forEach((s, i) => pick.add(new w.Option((i + 1) + (s.optional ? ' · 机动' : '') + '　' + s.title, String(i))));
        q('#duration').textContent = '/ ' + lesson.duration + ' 分钟';
        lastLesson = lesson;
        lastIndex = -1;
      }
      if (lastIndex === index) return;
      lastIndex = index;
      pick.value = String(index);
      const stages = (lesson.design?.process || []).filter(s => s.slideIds?.includes(slide.id) || (!s.slideIds?.length && s.slides?.includes(index + 1)));
      q('#stage').textContent = stages.map(s => s.stage + ' · ' + s.minutes + ' 分钟').join('　');
      rich(q('h1'),slide.title);
      const next = lesson.slides.slice(index + 1).find(s => !s.optional);
      rich(q('#next'),next ? '接下来　' + next.title : '已到常规授课的最后一页');
      const cue = slide.cue || {};
      const parts = [
        ['教师活动',cue.teacher || stages.map(s => s.teacher).join(' ')],
        ['学生任务',cue.student || stages.map(s => s.student).join(' ')],
        ['预判与易错点',cue.watch],['可用追问',cue.followUp],
        ['揭示时机',cue.reveal],['板书',cue.board],['过渡',cue.transition],
        ['设计意图',stages.map(s=>s.intent).join(' ')],
      ];
      const section = q('#notes');
      section.replaceChildren();
      for (const [title,text] of parts) {
        if (!text) continue;
        const heading = doc.createElement('h2'), p = doc.createElement('p');
        heading.textContent = title;
        rich(p,String(text));
        section.append(heading,p);
      }
      section.hidden = !section.childElementCount;
    }
    pick.onchange = () => player.go(Number(pick.value));
    const actions = {
      back: () => player.prev(), next: () => player.next(), skip: () => player.movePage(1),
      reveal: () => {
        const found = player.reveal();
        q('#report').textContent = found ? '' : '本页暂无可揭示的内容。请先选择实验情形或进入下一步。';
      },
      clock: () => {
        if (started) { elapsed += Date.now() - started; started = 0; }
        else started = Date.now();
        q('[data-act="clock"]').textContent = started ? '暂停' : '继续计时';
        clock();
      },
      restart: () => { started = elapsed = 0; q('[data-act="clock"]').textContent = '开始计时'; clock(); },
      close: () => w.close(),
      check: async () => {
        const button = q('[data-act="check"]');
        button.disabled = true;
        q('#report').textContent = '正在模拟推导、练习和答案展开…';
        try {
          const result = await player.checkProjection();
          q('#report').textContent = result.issues.length ? result.issues.map(i => '第 ' + i.page + ' 页 · ' + i.message).join('\n') :
            '已检查 ' + result.pages + ' 页。当前版式下未检测到内容溢出。';
        } catch (err) { q('#report').textContent = '检查失败。' + err.message; }
        finally { button.disabled = false; }
      },
    };
    doc.addEventListener('click', e => actions[e.target.closest('button')?.dataset.act]?.());
    doc.addEventListener('keydown',e=>{
      if (e.target.closest('select') || e.altKey || e.ctrlKey || e.metaKey) return;
      if (['ArrowLeft','PageUp','ArrowRight','PageDown'].includes(e.key)) {
        e.preventDefault();
        if (['ArrowLeft','PageUp'].includes(e.key)) player.prev(); else player.next();
      }
    });
    const timer = setInterval(() => { if (w.closed) dispose(); else clock(); }, 500);
    function dispose() {
      clearInterval(timer);
      if (player.teacherWindow === w) {
        player.syncTeacher = null;
        player.teacherWindow = null;
      }
    }
    w.addEventListener('pagehide',dispose,{once:true});
    player.syncTeacher = update;
    update();
  }

  // Rehearse on a separate mounted stage. Never consume the teacher's answers,
  // page position, scratch work or the real player's event callbacks.
  async function preflight(player) {
    const host = document.createElement('div');
    Object.assign(host.style,{position:'fixed',left:'-15000px',top:'0',width:'1280px',height:'800px',visibility:'hidden',pointerEvents:'none'});
    host.inert = true;
    document.body.append(host);
    const issues = [], seen = new Set();
    const count = player.lesson.slides.length;
    let probe;
    try {
      probe = new global.MathLessonPlayer(host,player.lesson,{
        captureKeys:false, offline:true, anim:false, student:true, profile:player.profile, palette:player.palette, theme:player.theme,
      });
      for (let i=0;i<count;i++) {
        const add = message => {
          const key = i+'|'+message;
          if (!seen.has(key)) issues.push({page:i+1, id:player.lesson.slides[i].id,message});
          seen.add(key);
        };
        try {
          probe.go(i,'none',{silent:true});
          const slide = probe.slideEl;
          const measure = async state => {
            if (document.fonts) await document.fonts.ready;
            for (const node of slide.querySelectorAll('.mls-graph-side,.mls-card,.mls-steps-list,.mls-qcard,.mls-step-item,.mls-table-box,.mls-slide-body,.mls-lab-panel,.mls-reveal-ans,.mls-quiz-wrap,.mls-opt,.mls-slide-title,.mls-formula-box,.mls-summary-grid,.mls-obj-card,.mls-hw-list,.mls-title-right,.mls-step-body,.mls-board-full,.mls-math-display,.mls-list,.mls-think-box,.mls-problem-body,.mls-title-hero,.mls-qstem,.mls-qopts,.mls-title-grid,.mls-header-left,.mls-feedback,.mls-graph-toolbar,.mls-pause,.mls-exit-task,.mls-step-head')) {
              if (!node.clientHeight || !node.clientWidth || node.closest('[hidden],.mls-unseen')) continue;
              // KaTeX reserves ink below the baseline of fractions. Check its
              // enclosing layout for clipping instead of flagging visible ink.
              const clippedY = node.scrollHeight - node.clientHeight > 3 &&
                (getComputedStyle(node).overflowY !== 'visible' || node.offsetHeight + node.offsetTop > node.offsetParent?.clientHeight + 3);
              if (node.scrollWidth - node.clientWidth > 3 || clippedY) {
                add(state + '的' + (node.classList.contains('mls-qcard') ? '练习' : node.classList.contains('mls-graph-side') ? '探究区' : '内容') + '需要滚动，请精简或分步展示。');
              }
            }
            if (slide.querySelector('.katex-error')) add('公式无法排版，请核对 LaTeX。');
            else if (slide.querySelector('.mls-mfb-unknown')) add('内置渲染器未能识别部分公式，检查语法或安装离线 KaTeX。');
          };
          await measure('初始');
          for (const b of slide.querySelectorAll('.mls-graph-observation .mls-reveal-btn[aria-expanded="false"]')) b.click();
          await probe.activeSlideCtrl?.rehearse?.(measure);
          for (const b of slide.querySelectorAll('[data-st="all"],[data-tb="all"],.mls-reveal-btn[aria-expanded="false"],[data-act="toggle-ans"]')) b.click();
          await measure('展开后');
          if (i % 3 === 0) await new Promise(r => setTimeout(r,0));
        } catch (error) { add('检查中断。' + error.message); }
      }
      return {pages:count,issues};
    } finally {
      probe?.destroy(); host.remove();
    }
  }
  global.MathLessonClassroom = { presenter, preflight };
})(window);

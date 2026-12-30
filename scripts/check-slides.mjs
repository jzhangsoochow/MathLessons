#!/usr/bin/env node
/** Real browser smoke tests. Playwright is optional, never required by Studio. */
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync, writeFileSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createServer} from 'node:http';
import {listBuiltinLessons} from '../src/core/builtin-lessons.mjs';
import {LessonStore} from '../src/core/store.mjs';
import {createStudioRequestHandler} from '../src/server/studio-server.mjs';
import {buildStandaloneSlideHtml,buildPrintableLessonHtml} from '../src/exporters/html-exporter.mjs';
import {activityGallery} from './classroom-examples.mjs';

const {chromium}=await import(process.env.MLS_PLAYWRIGHT ? pathToFileURL(process.env.MLS_PLAYWRIGHT).href : 'playwright');
const browser=await chromium.launch({headless:true,executablePath:process.env.MLS_CHROMIUM || undefined});
const dir=mkdtempSync(join(tmpdir(),'mls-rehearsal-'));
const lessons=listBuiltinLessons().map(item=>item.lesson);
const gallery=activityGallery();
const { teacherExample } = await import('./teacher-example.mjs');
const guided=teacherExample();
const examples=[...lessons, gallery, guided];
const issues=[];
let counter=0;
const context=await browser.newContext({reducedMotion:'reduce',viewport:{width:1280,height:720}});
context.on('page',tab=>tab.on('pageerror',err=>issues.push(err.stack)));
await context.route(/^https?:/,route=>{
  const host=new URL(route.request().url()).hostname;
  if (host==='127.0.0.1') return route.continue();
  // A Studio installation without the optional vendor directory may try
  // its CDN fallback. Simulate an offline classroom. Exported files must
  // never attempt a request, even to one of these two hosts.
  if (['cdn.jsdelivr.net','registry.npmmirror.com'].includes(host) &&
      p.url().startsWith('http://127.0.0.1:') && route.request().url().includes('/katex')) return route.abort();
  issues.push('意外的外部请求 '+host);
  return route.abort();
});
const p=await context.newPage();
p.setDefaultTimeout(5000);
const hit=selector=>p.locator(selector).first().click();
const go=id=>p.evaluate(id=>{
  const index=pres.lesson.slides.findIndex(s=>s.id===id);
  if (index<0) throw new Error(id);
  pres.go(index);
},id);
async function openFile(html) {
  const file=join(dir,'preview-'+(++counter)+'.html');
  writeFileSync(file,html);
  await p.goto(pathToFileURL(file).href);
  await p.evaluate(()=>document.fonts.ready);
}
async function openLesson(l,opts={}) {
  // Expose just the instance in this test copy. Production pages need no test hooks.
  await openFile(buildStandaloneSlideHtml(l,{anim:false,...opts}).replace(
    "new window.MathLessonPlayer('#app',","window.pres = new window.MathLessonPlayer('#app',"));
  assert.equal(await p.evaluate(()=>typeof window.pres),'object',issues.join('\n'));
}

async function project() {
  let count=0;
  for(const [width,height,profile,theme,palette] of [
    [1280,720,'daily','light','obsidian'],
    [1920,1080,'showcase','dark','warm'],
    [1024,768,'practice','light','warm'],
  ]) {
    await p.setViewportSize({width,height});
    for(const l of examples) {
      await openLesson(l,{theme,palette,profile});
      const result=await p.evaluate(async()=>{
        const report=await pres.checkProjection();
        const failures=[];
        for(let i=0;i<pres.lesson.slides.length;i++){
          pres.go(i,'none');
          await document.fonts.ready;
          const box=pres.slideEl.getBoundingClientRect();
          if(box.left< -1 || box.top< -1 || box.right>innerWidth+1 || box.bottom>innerHeight+1) failures.push(i+1);
          const toolbar=pres.root.querySelector('.mls-bar');
          if(toolbar.scrollWidth>toolbar.clientWidth+3) failures.push('放映工具栏');
        }
        return {report,failures};
      });
      assert.deepEqual([...result.report.issues,...result.failures],[],l.topic+' '+profile+' '+JSON.stringify(result));
      count+=result.report.pages;
    }
    console.log('通过 '+width+'×'+height+' '+profile+' '+theme);
  }
  console.log('版式与逐步展开检查 '+count+' 页次');
  await p.setViewportSize({width:1280,height:720});
  // Deliberately broken lesson makes sure the preflight can actually fail.
  const broken=structuredClone(lessons[0]);
  broken.slides[2].task='很长的探究任务。'.repeat(180);
  broken.slides[4].formula='\\frac{1}{';
  await openLesson(broken);
  const report=await p.evaluate(()=>pres.checkProjection());
  assert.ok(report.issues.some(item=>item.id==='s3' && item.message.includes('滚动')));
  assert.ok(report.issues.some(item=>item.id==='s4' && item.message.includes('公式')));
  for (const lesson of examples) {
    await openLesson(lesson,{embedKatex:false});
    assert.equal(await p.evaluate(()=>typeof window.katex),'undefined');
    assert.deepEqual((await p.evaluate(()=>pres.checkProjection())).issues,[],lesson.topic+' 基础离线排版');
    if (lesson === lessons[1]) {
      await go('s3');
      await hit('[data-preset="2"]');
      assert.equal(await p.locator('.mls-graph-formula .mls-mfb b .fr').innerText().then(t=>t.replace(/\s/g,'')),'π3');
    }
  }
  console.log('通过不含 KaTeX 的基础公式离线排版，共 '+count/3+' 页');
}

async function dragCanvas(selector,from,to) {
  const box=await p.locator(selector).first().boundingBox();
  assert.ok(box?.width>0);
  await p.mouse.move(box.x+box.width*from[0],box.y+box.height*from[1]);
  await p.mouse.down();
  await p.mouse.move(box.x+box.width*to[0],box.y+box.height*to[1],{steps:12});
  await p.mouse.up();
}
async function interact() {
  await openLesson(lessons[0]);
  await go('s3');
  assert.equal(await p.locator('.mls-graph-readouts').isVisible(),false);
  await hit('[data-preset="2"]');
  await hit('[data-predict="0"]');
  await hit('[data-verify]');
  assert.match(await p.locator('.mls-verdict').textContent(),/4 > 1/);
  await hit('[data-preset="4"]'); await hit('[data-verify]');
  assert.match(await p.locator('.mls-verdict').textContent(),/4 = 4/);
  await hit('[data-preset="0"]');
  // Drag P1 across P2; both the canvas and the slider must enforce strict order.
  await dragCanvas('.mls-canvas-box canvas',[5/8,10/11],[.97,.5]);
  assert.ok(await p.evaluate(()=>{const {x1,x2}=pres.activeSlideCtrl.graph.params;return x1>1.5 && x1<x2}));
  await p.evaluate(()=>{
    const graph=pres.activeSlideCtrl.graph;
    graph.setParam('x1',-2);
    const slider=pres.slideEl.querySelector('.mls-param-list input');
    slider.value='3';slider.dispatchEvent(new Event('input'));
    if (graph.params.x1>=graph.params.x2) throw new Error('滑块逆序');
  });
  await hit('[data-preset="2"]');
  await hit('.mls-auto-btn');
  await p.waitForTimeout(260);
  assert.ok(await p.evaluate(()=>{const g=pres.activeSlideCtrl.graph;return g.params.x2>g.params.x1 && g.params.x2!==1}));
  await hit('.mls-auto-btn');
  await hit('[data-preset="2"]');
  await hit('[data-act="ghost"]');
  const pop=p.waitForEvent('popup');
  await hit('[data-act="teacher"]');
  const teacher=await pop;
  await teacher.locator('h1').waitFor();
  const note=lessons[0].slides[2].cue.teacher;
  assert.ok((await teacher.locator('#notes').innerText()).includes(note));
  assert.ok(!(await p.locator('body').innerText()).includes(note));
  await teacher.locator('[data-act="clock"]').click();
  await teacher.locator('[data-act="next"]').click();
  assert.equal(await p.evaluate(()=>pres.currentSlide().id),'s4');
  assert.ok(await p.locator('.mls-first-question').count());
  await teacher.locator('[data-act="back"]').click();
  assert.ok(await p.evaluate(()=>pres.activeSlideCtrl.graph.ghosts.length===1 && pres.activeSlideCtrl.graph.params.x1===-2));
  await teacher.locator('select').selectOption('3');
  assert.equal(await p.evaluate(()=>pres.currentSlide().id),'counterexample');
  await dragCanvas('.mls-canvas-box canvas',[.25,.75],[.45,.45]);
  await teacher.locator('[data-act="reveal"]').click();
  assert.ok(await p.evaluate(()=>pres.activeSlideCtrl.graph.showAnswer));
  await teacher.locator('[data-act="reveal"]').click();
  assert.equal(await p.locator('.mls-reveal-ans').isVisible(),true);
  await go('s5');await go('counterexample');
  assert.equal(await p.evaluate(()=>pres.activeSlideCtrl.graph.userStrokes.length),1);
  await teacher.close();

  await go('s6');
  assert.equal(await p.locator('.mls-step-item:visible').count(),0);
  await hit('[data-st="next"]');
  await p.locator('.mls-pause input').fill('x₂ − x₁');
  await dragCanvas('.mls-scratchpad canvas',[.2,.2],[.8,.4]);
  const ink=()=>p.locator('.mls-scratchpad canvas').evaluate(c=>c.toDataURL());
  const before=await ink();
  await go('s7');await go('s6');
  assert.ok(await ink()===before,'返回后演算笔迹应保持不变');
  assert.equal(await p.locator('.mls-pause input').inputValue(),'x₂ − x₁');
  await hit('[data-st="all"]');
  assert.equal(await p.locator('.mls-board-line:visible').count(),5);
  await hit('[data-return]');
  assert.equal(await p.locator('.mls-step-item:visible').count(),1);
  await hit('[data-st="play"]');
  await p.waitForTimeout(2550);
  assert.equal(await p.locator('.mls-step-item:visible').count(),2);
  await go('s5');
  await hit('.mls-opt');
  await hit('[data-quiz-next]');await hit('[data-quiz-back]');
  assert.equal(await p.locator('.mls-qexplain:visible').count(),1);
  await go('s8');await hit('[data-oi="2"]');await hit('[data-check]');
  assert.match(await p.locator('.mls-feedback').innerText(),/顶点/);
  await hit('[data-retry]');await hit('[data-oi="0"]');await hit('[data-check]');await hit('[data-check]');
  assert.equal(await p.locator('.mls-qexplain:visible').count(),1);
  assert.equal(await p.locator('.with-graph canvas').count(),1);
  await p.evaluate(()=>pres.checkProjection());
  assert.ok(await p.evaluate(()=>pres.currentSlide().id==='s8' && document.querySelectorAll('.mls-player').length===1));
  await go('s6'); assert.ok(await ink()===before,'板书和放映检查不应破坏笔迹');
  await go('s9');
  assert.equal(await p.locator('[data-clock]').isVisible(),false);
  await p.evaluate(()=>{pres.next();pres.next();pres.next()});
  await hit('[data-clock]');await hit('[data-exit-answer]');
  assert.equal(await p.locator('.mls-exit .mls-reveal-ans').isVisible(),true);
  await hit('[data-reveal-next]');
  assert.equal(await p.locator('.mls-hw-list').isVisible(),true);
  await go('s3');
  await hit('[data-act="ink"]');
  await dragCanvas('.mls-ink-layer canvas',[.12,.34],[.48,.51]);
  await hit('[data-ink="close"]');
  assert.equal(await p.evaluate(()=>pres.annotations.s3?.length),1);
  await go('s4');await go('s3');
  assert.equal(await p.evaluate(()=>pres.ink.strokes.length),1);
  await p.evaluate(()=>pres.resetSlide());
  assert.equal(await p.evaluate(()=>pres.ink.strokes.length),0);
  assert.equal(await p.locator('.mls-graph-readouts').isVisible(),false);
  const lesson=structuredClone(lessons[0]);
  const question=lesson.slides.find(s=>s.id==='s5');
  delete question.mode;
  await openLesson(lesson,{profile:'daily'});
  await go('s5');await hit('.mls-opt');
  await p.locator('.mls-profile').selectOption('practice');
  assert.equal(await p.locator('.mls-quiz-wrap').getAttribute('data-quiz'),'review');
  assert.equal(await p.locator('.mls-qcard').count(),1);
  assert.equal(await p.locator('.mls-qexplain:visible').count(),1);
  await p.locator('.mls-profile').selectOption('daily');
  assert.equal(await p.locator('.mls-qcard').count(),2);
  console.log('通过教师双窗、拖动、批注与演算、逐步讲评、离堂题和返回现场');
}

async function experiments() {
  await openLesson(lessons[1]);
  await go('s3');
  const formula=()=>p.locator('.mls-graph-formula .mls-math').getAttribute('data-tex');
  assert.equal(await formula(),'y=\\sin x');
  await hit('[data-preset="2"]');
  assert.match(await p.locator('.mls-readout-grid').innerText(),/左移 π\/6/);
  assert.ok((await formula()).includes('\\frac{\\pi}{3}'));
  assert.equal(await p.locator('.mls-param-list input:visible').count(),1);
  await go('s5');assert.equal(await p.locator('.mls-graph-legend li').count(),1);
  await hit('[data-st="next"]');assert.equal(await p.locator('.mls-graph-legend li').count(),2);
  await openLesson(lessons[3]);
  await go('s3');await hit('[data-preset="2"]');
  assert.match(await p.locator('.mls-readout-grid').innerText(),/1\.99/);
  await hit('[data-act="zoom-view"]');
  assert.equal(await p.evaluate(()=>pres.activeSlideCtrl.graph.view.xmin),.8);
  await hit('[data-preset="3"]');
  assert.match(await p.locator('.mls-readout-grid').innerText(),/2\.01/);
  await openLesson(gallery);
  await go('chord');
  await hit('[data-preset="3"]');
  assert.deepEqual(await p.locator('.mls-readout-val').allTextContents(),['3','0']);
  await go('section');
  await hit('[data-level="1"]');assert.match(await p.locator('.mls-lab-data').innerText(),/交点 3/);
  await hit('[data-level="1.5"]');assert.match(await p.locator('.mls-lab-data').innerText(),/交点 6/);
  const cube=()=>p.locator('.mls-lab canvas').evaluate(c=>c.toDataURL());
  const orig=await cube();await dragCanvas('.mls-lab canvas',[.3,.3],[.6,.5]);
  assert.ok(orig!==await cube());
  await go('probability');
  await p.locator('.mls-lab-controls input').fill('1');
  await hit('[data-batch="100"]');
  assert.match(await p.locator('.mls-lab-data').innerText(),/命中 100/);
  await p.locator('.mls-lab-controls input').fill('0');
  assert.match(await p.locator('.mls-lab-data').innerText(),/试验 0/);
  await hit('[data-batch="10"]');
  assert.match(await p.locator('.mls-lab-data').innerText(),/命中 0/);
  await hit('[data-auto]');await go('section');await go('probability');
  assert.equal(await p.locator('[data-auto]').getAttribute('aria-pressed'),'false');

  const student=structuredClone(lessons[0]);
  student.slides.at(-2).mode='prompt';
  await openLesson(student,{audience:'student'});
  assert.equal(await p.locator('[data-act="teacher"]').count(),0);
  assert.ok(await p.evaluate(()=>!pres.lesson.design && pres.lesson.slides.every(s=>!s.cue)));
  await go('s8');await hit('.mls-opt');
  assert.equal(await p.locator('.mls-qexplain:visible').count(),0);
  await hit('[data-check]');assert.equal(await p.locator('.mls-qexplain:visible').count(),1);
  console.log('通过正弦变换、局部放大、解析几何、旋转截面、随机试验和学生版');
}

async function handouts() {
  let count=0;
  for (const width of [320,390,600]) {
    await p.setViewportSize({width,height:800});
    for (const l of examples) {
      await openLesson(l,{audience:'student'});
      const issues=await p.evaluate(async()=>{
        const result=new Set();
        for (let i=0;i<pres.lesson.slides.length;i++) {
          pres.go(i,'none',{silent:true});
          const root=pres.slideEl;
          const check=async()=>{
            await document.fonts.ready;
            for(const el of [pres.bar,pres.viewport,root,...root.querySelectorAll('.mls-card,.mls-slide-body,.mls-qcard,.mls-slide-header,.mls-graph-toolbar,.mls-opt,.mls-board-full,.mls-steps-list')]) {
              if (el.clientWidth && el.scrollWidth-el.clientWidth>4 && !['auto','scroll'].includes(getComputedStyle(el).overflowX)) {
                result.add((i+1)+' '+el.className);
              }
            }
          };
          await check();
          await pres.activeSlideCtrl?.rehearse?.(check);
          for (const btn of root.querySelectorAll('[data-tb="all"],.mls-reveal-btn[aria-expanded="false"]')) btn.click();
          await check();
        }
        return [...result];
      });
      assert.deepEqual(issues,[],l.topic+' 手机竖屏宽度 '+width);
      count+=l.slides.length;
    }
  }
  await p.setViewportSize({width:390,height:844});
  await openLesson(lessons[0],{audience:'student'});
  const choose=value=>p.locator('.mls-chapter').selectOption(String(value));
  await choose(2);await hit('[data-preset="2"]');await hit('[data-verify]');
  await choose(3);assert.equal(await p.evaluate(()=>pres.currentSlide().id),'counterexample');
  await choose(5);await hit('.mls-opt');
  await p.setViewportSize({width:844,height:390});
  await p.waitForFunction(()=>!pres.reading);
  assert.equal(await p.locator('.mls-qexplain:visible').count(),1);
  await p.setViewportSize({width:390,height:844});
  await p.waitForFunction(()=>pres.reading);
  assert.equal(await p.locator('.mls-qexplain:visible').count(),1);
  await choose(2);
  assert.match(await p.locator('.mls-verdict').textContent(),/4 > 1/);
  await p.setViewportSize({width:1280,height:720});
  console.log('通过学生版竖屏 '+count+' 页次及转屏后答题与实验状态保留');
}

async function studio() {
  const store=new LessonStore(join(dir,'studio'));
  const first=store.saveVersion(null,lessons[0],{source:'builtin'});
  const server=createServer(createStudioRequestHandler(store,{authToken:'test-only'}));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port;
  const click=text=>p.getByText(text,{exact:true}).first().click();
  try {
    await p.setViewportSize({width:1440,height:900});
    await p.goto(url+'/?token=test-only&topic='+encodeURIComponent(first.topicId));
    await click('互动课件');
    await p.locator('.slide-link').nth(2).click();
    await p.locator('.slide-link').nth(8).click();
    await click('微调课件');await click('内容');
    const field=p.locator('.tuner-subcard').first().locator('textarea').nth(1);
    const lines=(await field.inputValue()).split('\n');
    await field.fill([lines[1],lines[0],...lines.slice(2)].join('\n'));
    await field.press('Control+End');
    await field.press('Enter');
    await field.pressSequentially('55');
    assert.ok((await field.inputValue()).endsWith('\n55'));
    await p.locator('.projection-toolbar').getByText('草稿已保存').waitFor();
    const changed=store.getLesson(first.topicId,null,{preferDraft:true}).lesson.slides[8].questions[0];
    assert.equal(changed.answer,1);
    assert.equal(changed.feedback.length,5);
    assert.equal(changed.feedback[1],lessons[0].slides[8].questions[0].feedback[0]);
    await field.fill(lines.join('\n'));
    await click('完成微调');
    await p.locator('.slide-link').nth(2).click();
    await click('放映检查');
    await p.locator('.rehearsal').getByText('未发现内容溢出。',{exact:false}).waitFor();
    await click('微调课件');await click('授课');
    await p.locator('.slide-tuner select').first().selectOption('practice');
    await p.locator('.slide-tuner textarea').first().fill('本班教师的特别备忘');
    await p.locator('.slide-tuner select').last().selectOption('section');
    await click('插入机动页');
    await p.locator('.projection-toolbar').getByText('草稿已保存').waitFor();
    const draft=store.getLesson(first.topicId,null,{preferDraft:true});
    assert.ok(draft.isDraft && draft.lesson.slides[3].lab.kind==='section' && draft.lesson.slides[3].optional);
    assert.equal(draft.lesson.profile,'practice');
    assert.deepEqual(draft.lesson.design.process[1].slides,[3,4,5]);
    assert.equal(first.version,1);
    await click('保存版本');
    await p.locator('dialog').getByRole('button',{name:'保存版本'}).click();
    await p.getByText('已保存为第 2 版').waitFor();
    const committed=store.getLesson(first.topicId);
    assert.equal(committed.version,2);
    assert.equal(committed.lesson.slides[2].cue.teacher,'本班教师的特别备忘');
    const download=await context.request.get(url+'/api/topics/'+encodeURIComponent(first.topicId)+'/export/html?version=2&token=test-only&audience=student');
    assert.equal(download.status(),200);
    assert.ok(!(await download.text()).includes('本班教师的特别备忘'));
    const again=await context.request.post(url+'/api/topics/from-builtin?token=test-only',{data:{key:listBuiltinLessons()[0].key,classroom:true}});
    const sample=await again.json();
    assert.notEqual(sample.topicId,first.topicId);
    assert.equal(store.getLesson(first.topicId).version,2);
    assert.equal(store.getLesson(sample.topicId).lesson.variant,'课堂示例');
    const unsupported=await context.request.get(url+'/api/topics/'+encodeURIComponent(first.topicId)+'/export/docx?version=2&token=test-only&audience=student');
    assert.equal(unsupported.status(),400);
    console.log('通过 Studio 隔离课题库微调、保存、学生版下载和示例分离');

    // Two tabs begin from the same committed version. The second should
    // retain its local text without destroying the first teacher's draft.
    const other=await context.newPage();
    try {
      for (const tab of [p,other]) {
        tab.setDefaultTimeout(6000);
        await tab.goto(url+'/?token=test-only&topic='+encodeURIComponent(first.topicId));
        for (const label of ['互动课件','微调课件','授课']) await tab.getByText(label,{exact:true}).first().click();
      }
      await p.locator('.slide-tuner textarea').first().fill('窗口甲的追问');
      await p.locator('.projection-toolbar').getByText('草稿已保存').waitFor();
      await other.locator('.slide-tuner textarea').first().fill('窗口乙的板书');
      const event=other.waitForEvent('download');
      await other.getByText('下载本地草稿',{exact:true}).click();
      const backup=await event;
      const data=JSON.parse(readFileSync(await backup.path(),'utf8'));
      assert.equal(data.slides[0].cue.teacher,'窗口乙的板书');
      assert.equal(store.getLesson(first.topicId,null,{preferDraft:true}).lesson.slides[0].cue.teacher,'窗口甲的追问');
      console.log('通过双窗口同时编辑、冲突保护与下载本地草稿');
    } finally { await other.close(); }
  } finally {
    await p.goto('about:blank');
    server.closeAllConnections?.();
    server.close();
  }
}

try {
  await project();
  await interact();
  await experiments();
  await handouts();
  for (const l of [...lessons,guided]) {
    await openFile(buildPrintableLessonHtml(l));
    assert.equal(await p.locator('.katex-error').count(),0,l.topic+' 教案公式');
  }
  await studio();
  assert.deepEqual(issues,[]);
  console.log('浏览器回归通过，无意外网络请求或页面异常。');
} finally {
  await browser.close();
  rmSync(dir,{force:true,recursive:true});
}

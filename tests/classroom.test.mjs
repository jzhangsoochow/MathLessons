import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { teacherRequest, teacherDecision, teacherExample } from '../scripts/teacher-example.mjs';
import { MathLessonMcpRuntime } from '../src/server/mcp-server.mjs';
import { activities, createActivity } from '../src/core/activities.mjs';
import { listBuiltinLessons } from '../src/core/builtin-lessons.mjs';
import { prepareTeaching, applyOutline, storyboard, withSlides } from '../src/core/teaching.mjs';
import { applySemanticOps, createLessonSkeleton, normalizeLesson } from '../src/core/schema.mjs';
import { validateLesson } from '../src/core/validator.mjs';
import { graphModel as model } from '../src/core/graph-model.mjs';
import { compileExpr } from '../src/core/expr.mjs';
import { buildStandaloneSlideHtml, buildPrintableLessonHtml } from '../src/exporters/html-exporter.mjs';
import { teachingAppendix, studentCopy } from '../src/exporters/classroom-materials.mjs';

const lesson = (i=0) => structuredClone(listBuiltinLessons()[i].lesson);
const slide = (i,id='s3')=>lesson(i).slides.find(s=>s.id===id);
function runtime(t) {
  const dataDir=mkdtempSync(join(tmpdir(),'mls-classroom-'));
  t.after(()=>rmSync(dataDir,{recursive:true,force:true}));
  return new MathLessonMcpRuntime({dataDir});
}
const topic='函数的单调性';
const outline='先观察图象 5分钟，然后探究 $x_1 < x_2$，接着用定义证明，最后回看开头。';

test('备课模式与教师决定控制讨论，公式内部不切分',()=>{
  assert.equal(prepareTeaching({topic}).planning.mode,'auto');
  assert.equal(prepareTeaching({topic,notes:'学生基础薄弱'}).planning.mode,'collaborative');
  const r=prepareTeaching({topic,outline});
  assert.equal(r.planning.mode,'teacher');
  assert.equal(r.planning.outline,outline);
  assert.equal(r.planning.flow.length,4);
  assert.equal(r.planning.flow[0].minutes,5);
  assert.deepEqual(r.questions.map(q=>q.key),['反例','推导','检测']);
  assert.ok(r.questions.every(q=>q.why && q.suggestion && q.question));
  assert.equal(prepareTeaching({topic,outline,decisions:['保留手绘反例','证明由学生独立做','离堂题另发']}).questions.length,0);
  for (const notes of ['不要再追问','直接按我的思路做','原样制作','不再讨论','别再问了','不用再问我']) {
    assert.deepEqual(prepareTeaching({topic,outline,notes}).questions,[]);
  }
  assert.deepEqual(prepareTeaching({topic,outline,discussion:false}).questions,[]);
  const parts=prepareTeaching({topic,outline:'观察 $f(x)=a(x-1)^2$；计算 $x→0$；解释图象'}).planning.flow;
  assert.equal(parts[1].stage,'计算 $x→0$');
  assert.equal(prepareTeaching({topic,notes:outline}).planning.mode,'teacher');
});

test('整堂课按教师主线切分，建议指向具体数学选择，决策后不重复提问',()=>{
  const text='用动图引入，再比较割线斜率，之后研究趋近，最后巩固练习。';
  const args={topic:'导数的几何意义',notes:text};
  const initial=prepareTeaching(args);
  assert.equal(initial.planning.flow.length,4);
  assert.equal(initial.questions[0].key,'逼近方向');
  assert.deepEqual(prepareTeaching({...args,decisions:['先看右边再看左边']}).questions,[]);
  for(const [topic,outline,key] of [
    ['椭圆','利用绳子画出轨迹','边界'],
    ['等差数列','根据公差分类','零公差'],
    ['三角函数','讨论平移、伸缩','变换顺序'],
  ]) {
    assert.equal(prepareTeaching({topic,outline}).questions[0]?.key,key);
    assert.deepEqual(prepareTeaching({topic,outline,discussion:false}).questions,[]);
  }
});

test('自选课时与模板环节匹配，保留指定的回看顺序，提示意外调页',async t=>{
  const rt=runtime(t);
  for (const minutes of [5,35,40]) {
    const {skeleton}=await rt.callTool('lesson_start',{topic,minutes});
    assert.ok(skeleton.design.process.every(st=>st.minutes>0));
    assert.ok(Math.abs(skeleton.design.process.reduce((n,r)=>n+r.minutes,0)-minutes)<1e-6);
  }
  const {skeleton:l}=await rt.callTool('lesson_start',{topic,outline});
  const swapped=withSlides(l,[l.slides[1],l.slides[0],...l.slides.slice(2)]);
  assert.ok(validateLesson(swapped).warnings.some(w=>w.message.includes('页序')));
  const stages=l.design.process;
  stages.at(-1).slides=[4,1,4];
  stages.at(-1).slideIds=['s4','s1','s4'];
  const revised=withSlides(l,l.slides.map(s=>({...s,title:'新版'})));
  assert.deepEqual(revised.design.process.at(-1).slides,[4,1,4]);
  assert.equal(storyboard(l)[0].timing[0].minutes,5);
});

test('总课时与环节时长分开处理，保留口述原文、中文数字及公式中的分符号',async t=>{
  const rt=runtime(t);
  const text='这节课四十分钟，先用五分钟观察图象，然后探究，接着用十分钟讨论，最后一分钟独立检测。';
  const {intent,skeleton}=await rt.callTool('lesson_start',{topic,outline:text});
  assert.equal(intent.planning.outline,text);
  assert.equal(skeleton.duration,40);
  assert.deepEqual(skeleton.design.process.map(s=>s.minutes),[5,24,10,1]);
  const math=prepareTeaching({topic:'角度',outline:'先观察 $30′$ 与 $1°$，再用半分钟描述。'});
  assert.equal(math.planning.flow[0].minutes,undefined);
  assert.equal(math.planning.flow[1].minutes,.5);
  const explicit=prepareTeaching({topic,outline:text,minutes:35});
  assert.equal(explicit.duration,35);
  assert.ok(explicit.issues.some(s=>s.includes('40') && s.includes('35')));
  const x=prepareTeaching({topic,outline:'高一新授课《函数的单调性》，45 分钟。开头 5 分钟用气温曲线，然后写定义，最后检测。'});
  assert.equal(x.planning.flow[0].minutes,5);
  assert.equal(x.planning.flow.length,3);
});

test('冲突提示不改动教师给定时长，指定顺序与原话独立存储',()=>{
  const flow=[{id:'a',stage:'热身',minutes:12,student:'估计'}, {id:'b',stage:'讨论',minutes:15,teacher:'先别给答案'}];
  const r=prepareTeaching({topic,flow,outline,discussion:false},20);
  assert.ok(r.issues[0].includes('27'));
  assert.deepEqual(r.questions,[]);
  const l=applyOutline(createLessonSkeleton({topic,duration:20}),r.planning,flow);
  assert.deepEqual(l.design.process.map(s=>s.minutes),[12,15]);
  assert.deepEqual(l.design.process.map(s=>s.sourceId),['a','b']);
  assert.equal(storyboard(l)[0].student,'估计');
  assert.equal(storyboard(l)[1].teacher,'先别给答案');
  l.design.process.reverse();
  assert.ok(validateLesson(l).warnings.some(w=>w.message.includes('顺序')));
  assert.throws(()=>prepareTeaching({topic,flow:[flow[0],flow[0]]}),/重复/);
});

test('命中内置课题后仍优先定制，识别别名与已保存的版本，不重复存入模板',async t=>{
  const rt=runtime(t);
  const request={topic:'单调性',outline,minutes:35,profile:'practice'};
  const start=await rt.callTool('lesson_start',request);
  assert.equal(start.status,'skeleton');
  assert.equal(start.skeleton.profile,'practice');
  assert.equal(start.skeleton.design.process.reduce((x,s)=>x+s.minutes,0),35);
  assert.equal(rt.store.listTopics().length,0);
  assert.ok(!JSON.stringify(studentCopy(start.skeleton)).includes('回看开头'));
  const review=await rt.callTool('lesson_start',{topic:'函数的单调性与导数综合练习'});
  assert.equal(review.status,'skeleton');
  assert.equal(review.skeleton.topic,'函数的单调性与导数综合练习');
  const first=await rt.callTool('lesson_start',{topic});
  const again=await rt.callTool('lesson_start',request);
  assert.equal(again.status,'existing');
  assert.equal(again.topicId,first.topicId);
  assert.equal(again.intent.planning.outline,outline);
  assert.equal(again.currentVersion,1);
  const update=await rt.callTool('lesson_update',{topicId:first.topicId,baseVersion:1,
    ops:[{op:'set_planning',value:{...again.intent.planning,decisions:['安排反例','学生独立推导','末尾检测']}}],
    reason:'按老师确认的流程备课'});
  assert.equal(update.version,2);
  const next=await rt.callTool('lesson_start',request);
  assert.equal(next.intent.questions.length,0);
  assert.equal(rt.store.listTopics().length,1);
});

test('教师主导示范从口述到带分镜的独立版本，教师原意与学生版分离',async t=>{
  const rt=runtime(t);
  const spoken=prepareTeaching({...teacherRequest,flow:undefined});
  assert.equal(spoken.planning.flow.length,5);
  assert.equal(spoken.planning.flow[0].minutes,5);
  assert.equal(spoken.planning.flow[2].minutes,undefined);
  assert.equal(spoken.planning.flow[4].minutes,1);
  const first=await rt.callTool('lesson_start',teacherRequest);
  assert.equal(first.status,'skeleton');
  assert.deepEqual(first.intent.questions.map(q=>q.key),['反例']);
  const next=await rt.callTool('lesson_start',{...teacherRequest,decisions:[teacherDecision]});
  assert.deepEqual(next.intent.questions,[]);
  const final=teacherExample();
  assert.deepEqual(final.planning,next.intent.planning);
  assert.equal(final.design.process[1].slideIds[1],'counterexample');
  assert.deepEqual(final.design.process.map(s=>s.sourceId),teacherRequest.flow.map(s=>s.id));
  assert.equal(final.slides[3].optional,false);
  assert.equal(final.slides[5].startAt,0);
  assert.match(final.slides[5].problem,/2x-3/);
  assert.equal(final.slides.at(-1).exit.seconds,60);
  const result=await rt.callTool('lesson_validate',{lesson:final});
  assert.deepEqual(result.errors,[]);
  assert.deepEqual(result.warnings,[]);
  assert.equal(result.storyboard.length,7);
  const saved=await rt.callTool('lesson_save',{topicId:next.topicId,lesson:final});
  assert.equal(saved.version,1);
  const preview=await rt.callTool('lesson_export',{topicId:next.topicId,format:'html',audience:'student'});
  const html=readFileSync(preview.filePath,'utf8');
  assert.ok(!html.includes(teacherDecision) && !html.includes(teacherRequest.outline));
  assert.ok(html.includes('2x-3'));
});

test('MCP 保留手改草稿，旧版本号与过期草稿均不能提交',async t=>{
  const rt=runtime(t), {topicId}=await rt.callTool('lesson_start',{topic});
  const draft=lesson(); draft.slides[0].title='教师手改的标题';
  rt.store.saveDraft(topicId,draft,{baseVersion:1});
  assert.ok((await rt.callTool('lesson_start',{topic})).hasDraft);
  const edit={topicId,baseVersion:1,ops:[{op:'set_meta',field:'duration',value:40}],reason:'缩短时间'};
  await assert.rejects(rt.callTool('lesson_update',edit),/草稿/);
  const read=await rt.callTool('lesson_get',{topicId,preferDraft:true});
  const save={topicId,baseVersion:read.baseVersion,lesson:read.lesson};
  assert.equal(read.lesson.slides[0].title,draft.slides[0].title);
  assert.equal(rt.store.getLesson(topicId).version,1);
  await assert.rejects(rt.callTool('lesson_save',{...save,draftUpdatedAt:'旧的时间'}),/草稿/);
  const merged=await rt.callTool('lesson_save',{...save,draftUpdatedAt:read.draftUpdatedAt});
  assert.ok(merged.saved);
  assert.equal(rt.store.getLesson(topicId).lesson.slides[0].title,draft.slides[0].title);
  assert.throws(()=>rt.store.saveDraft(topicId,draft,{baseVersion:1}),/版本冲突/);
  const fail=await rt.callTool('lesson_update',{...edit,baseVersion:2,ops:[{op:'update_slide',id:'s3',patch:{graph:{curves:[{expr:'bad*x'}]}}}]});
  assert.equal(fail.updated,false);
  assert.ok(fail.validation.errors.length);
  assert.equal(rt.store.getLesson(topicId).version,2);
});

test('恢复单页保留其他草稿，阻止同页或整课覆盖，并检查多窗口写入',async t=>{
  const rt=runtime(t), {topicId}=await rt.callTool('lesson_start',{topic});
  const store=rt.store, base=store.getLesson(topicId).lesson;
  const changed=structuredClone(base);
  changed.slides[0].title='第二版标题';
  store.saveVersion(topicId,changed,{baseVersion:1});
  const work=structuredClone(changed);
  work.slides[2].title='老师正在修改的第3页';
  const stamp=store.saveDraft(topicId,work,{baseVersion:2,expectedDraftUpdatedAt:null}).updatedAt;
  const latest=store.saveDraft(topicId,work,{baseVersion:2,expectedDraftUpdatedAt:stamp}).updatedAt;
  assert.notEqual(stamp,latest);
  assert.throws(()=>store.discardDraft(topicId,{expectedDraftUpdatedAt:stamp}),/草稿冲突/);
  assert.throws(()=>store.saveDraft(topicId,base,{baseVersion:2,expectedDraftUpdatedAt:stamp}),/草稿冲突/);
  assert.throws(()=>store.saveDraft(topicId,base,{baseVersion:2,expectedDraftUpdatedAt:null}),/草稿冲突/);
  await assert.rejects(rt.callTool('lesson_restore',{topicId,version:1}),/草稿/);
  await assert.rejects(rt.callTool('lesson_restore',{topicId,version:1,scope:{kind:'slide',id:'s3'}}),/草稿/);
  const result=await rt.callTool('lesson_restore',{topicId,version:1,scope:{kind:'slide',id:'s1'}});
  assert.equal(result.newVersion,3);
  assert.ok(result.draftPreserved);
  const draft=store.getLesson(topicId,null,{preferDraft:true});
  assert.equal(draft.baseVersion,3);
  assert.equal(draft.lesson.slides[0].title,base.slides[0].title);
  assert.equal(draft.lesson.slides[2].title,work.slides[2].title);
  assert.equal(store.getLesson(topicId).lesson.slides[2].title,base.slides[2].title);
  await assert.rejects(rt.callTool('lesson_export',{topicId,format:'docx',audience:'student'}),/学生版/);
});

test('按稳定 ID 绑定分镜，移动和插入后更新教案，不丢失原步骤',()=>{
  const l=lesson();
  const insert=createActivity('chord');
  const next=withSlides(l,[l.slides[0],insert,...l.slides.slice(1)],{slideId:insert.id,stageIds:['p1']});
  assert.deepEqual(next.design.process[0].slides,[1,2,3]);
  assert.deepEqual(storyboard(next)[1].stages,['p1']);
  assert.equal(next.design.process[1].slides[0],4);
  assert.deepEqual(l.design.process[0].slides,[1,2]);
  const reverted=withSlides(next,l.slides);
  assert.deepEqual(reverted.design.process,l.design.process);
  assert.throws(()=>applySemanticOps(l,[{op:'reorder_slides',ids:l.slides.map(()=>l.slides[0].id)}]),/一一对应/);
  const missing=lesson();delete missing.slides.at(-1).exit;
  assert.ok(validateLesson(missing).warnings.some(w=>w.message.includes('离堂题')));
});

test('短课和思考页允许留白，异常的关联、选项、联动图象均能被定位',()=>{
  const l=lesson();
  const short=withSlides(l,[{id:'s1',type:'concept',title:'想一想',lead:'成立吗？'}]);
  short.design.process=[{...short.design.process[0],minutes:45}];
  assert.deepEqual(validateLesson(short).warnings,[]);
  const checks=[
    x=>x.slides[1].id='s1',
    x=>x.duration=0,
    x=>x.planning={mode:'unsupported'},
    x=>x.slides[4].formula='\\frac{1}{',
    x=>x.slides[5].questions[1].id=x.slides[5].questions[0].id,
    x=>x.slides[2].graph.curves[0].domain=['0'],
    x=>x.slides[1]={id:'s2',type:'table',title:'对比',headers:['变量','结果'],rows:[['a']]},
    x=>x.slides.at(-1).branches[0].items='不是数组',
    x=>x.slides[2].graph.presets[0].values.x1=3,
    x=>x.slides[2].graph.constraints[0].gap=0,
    x=>x.slides[2].graph.curves[2].drag='absent',
    x=>x.slides[2].graph.params[0].step=0,
    x=>delete x.slides[2].graph.params[0].min,
    x=>x.slides[2].graph.record={expr:'not_a_parameter'},
    x=>x.slides[2].graph.zoomView={xmin:2,xmax:1,ymin:0,ymax:4},
    x=>x.slides[2].graph.params={},
    x=>x.slides[2].graph.curves=[{kind:'seq',expr:'n',nmax:1e30}],
    x=>x.slides.at(-2).questions[0].graph.curves[0].expr='unknown*x',
    x=>x.slides.at(-2).questions[0].feedback=['少了一项'],
    x=>x.slides.at(-2).questions[0].options[0]=x.slides.at(-2).questions[0].options[1],
    x=>x.slides.at(-2).questions={},
    x=>x.slides.at(-1).exit.seconds=-5,
  ];
  for (const mutate of checks) {
    const broken=structuredClone(l);mutate(broken);
    const r=validateLesson(broken);
    assert.ok(!r.ok && r.errors.every(e=>e.path),String(mutate));
  }
  l.slides[2].graph.readouts[0].label='$x_2-x_1$';
  assert.ok(validateLesson(l).warnings.some(w=>w.message.includes('作差顺序')));
});

test('五套课例中的关键数学条件与每个预设均成立',()=>{
  for(const {lesson:l} of listBuiltinLessons()){
    assert.deepEqual(validateLesson(l).warnings,[]);
    assert.equal(l.slides.at(-1).exit.seconds,60);
    assert.ok(storyboard(l).every(r=>r.teacher && r.student));
    for(const {graph:g} of l.slides.filter(s=>s.graph)){
      const base=model.defaults(g);
      for(const {values} of g.presets || []){
        assert.equal(model.violation(g,{...base,...values}),'');
        for(const item of g.readouts || []) assert.ok(Number.isFinite(compileExpr(item.expr)({...base,...values})));
      }
    }
  }
  assert.match(slide(0,'s5').questions[3].stem,/定义域/);
  assert.match(slide(0,'s8').questions[1].stem,/\(0,2\]/);
  assert.ok(slide(2,'s5').steps.at(-1).body.includes('n-m'));
  const dg=slide(3).graph;
  assert.ok(!dg.params[0].values.includes(0));
  assert.deepEqual(dg.presets.map(p=>compileExpr(dg.record.expr)(p.values)),[1,1.9,1.99,2.01,2.1,3]);
  const ellipse=slide(4).graph;
  const sum=compileExpr(ellipse.readouts[2].expr);
  for(const c of [0,1.5,3,3.99,4]) for(let i=0;i<=96;i++){
    assert.ok(Math.abs(sum({c,th:i*Math.PI/48})-8)<1e-8);
  }
});

test('拖动与播放使用同一刻度和有序约束，旧课件自动补足已声明的不等关系',()=>{
  const page=slide(0), g=page.graph;
  let v=model.defaults(g);
  for(let i=0;i<2500;i++){
    const p=g.params[i%2];
    v[p.name]=model.valueFor(g,p,v,Math.sin(i)*5);
    assert.ok(v.x1<v.x2);
    assert.equal(model.violation(g,v),'');
  }
  delete g.constraints;
  const inferred=model.forSlide(page);
  assert.ok(inferred.constraints);
  assert.equal(g.constraints,undefined);
  page.task='任意拖动两个点';
  assert.equal(model.forSlide(page).constraints,undefined);
  assert.equal(model.pi(-Math.PI/6),'-π/6');
  assert.equal(model.pi(2*Math.PI),'2π');
  assert.equal(model.sineTex({A:1,w:1,phi:0}),'y=\\sin x');
  assert.ok(model.sineTex({A:2,w:2,phi:-Math.PI/3}).includes('-\\frac{\\pi}{3}'));
});

test('实验模板可以从 MCP 读取，截面上每个顶点位于棱与截平面的交点',async t=>{
  const rt=runtime(t);
  const res=await rt.handleMessage({jsonrpc:'2.0',id:1,method:'resources/read',params:{uri:'mathlesson://activities'}});
  const pages=JSON.parse(res.result.contents[0].text);
  assert.equal(pages.length,activities.length);
  assert.ok(validateLesson(withSlides(lesson(),pages)).ok);
  for(const [name,kind] of [['正方体截面','section'],['重复试验与频率','probability']]){
    const {skeleton}=await rt.callTool('lesson_start',{topic:name});
    assert.equal(skeleton.slides[2].lab.kind,kind);
  }
  const sandbox={window:{}};
  vm.runInNewContext(readFileSync(new URL('../src/player/labs.js',import.meta.url),'utf8'),sandbox);
  const { section }=sandbox.window.MathLessonLabs;
  for(let i=1;i<60;i++){
    const k=i/20,points=section(k);
    assert.equal(points.length,k>1 && k<2?6:3);
    for (const point of points) {
      assert.ok(point.filter(x=>x===0 || x===1).length>=2);
      assert.ok(Math.abs(point.reduce((a,b)=>a+b,0)-k)<1e-10);
    }
  }
});

test('学生版移除原文、提示、批注，教师版与打印教案保留授课提示',()=>{
  const l=lesson();
  l.planning=prepareTeaching({topic,outline:'private-outline'}).planning;
  l.slides[0].cue.teacher='private-cue';
  l.slides.at(-2).questions[0].teacherNotes='private-feedback';
  l.notes='private-notes';
  const annotations={s1:['private-ink']};
  const html=buildStandaloneSlideHtml(l,{annotations,audience:'student'});
  assert.ok(!html.includes('private-'));
  assert.ok(html.includes(l.slides.at(-2).questions[0].feedback[0]));
  const teacher=buildStandaloneSlideHtml(l,{annotations});
  for(const k of ['outline','cue','feedback','notes','ink'])assert.ok(teacher.includes('private-'+k));
  const printed=buildPrintableLessonHtml(l);
  assert.ok(printed.includes('private-cue') && printed.includes('逐页授课提示'));
  assert.ok(!printed.includes('private-outline'));
  assert.ok(teachingAppendix(l).at(-1).entries.some(([,text])=>text===l.slides.at(-1).exit.a));
  assert.deepEqual(normalizeLesson(l).planning,l.planning);
});

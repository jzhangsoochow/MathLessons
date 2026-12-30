// A worked conversation from the README. The agent supplies the mathematics
// after discussing a teaching choice. No changes to any local teacher library.
import { matchBuiltinLesson } from '../src/core/builtin-lessons.mjs';
import { normalizeLesson } from '../src/core/schema.mjs';
import { prepareTeaching, storyboard } from '../src/core/teaching.mjs';

export const teacherRequest = {
  topic:'函数的单调性', variant:'一次函数证明',
  outline:'高一新授课《函数的单调性》，45 分钟。开头 5 分钟用气温曲线，让学生先用自己的话描述变化。然后在二次函数上拖动两个点，比较同侧和跨过原点的情形，讨论几组数据能否代表整个区间。接着再给定义，强调“任意”。证明只讲一次函数，先让学生在纸上做，我再板书。结尾留一分钟，独立判断一个新例子。',
  flow:[
    {id:'temperature',stage:'用日常语言谈气温',minutes:5},
    {id:'pairs',stage:'比较点对，讨论样本的局限'},
    {id:'define',stage:'归纳定义，强调“任意”'},
    {id:'proof',stage:'一次函数的证明，先纸笔再板书'},
    {id:'exit',stage:'独立判断新例子，收集答案'},
  ],
};
export const teacherDecision = '让学生自己画反例。有困难再叠加提示。证明用一次函数，其他照原来的思路直接做。';

export function teacherExample() {
  const { planning }=prepareTeaching({...teacherRequest, decisions:[teacherDecision], discussion:false});
  const model=structuredClone(matchBuiltinLesson(teacherRequest.topic,{exactOnly:true}).lesson);
  const {s1,s2,s3,counterexample,s4}=Object.fromEntries(model.slides.map(s=>[s.id,s]));
  s1.subtitle='几组上升的数据，能说明整个区间都在上升吗？';
  s1.objectives[2]='用定义说明一次函数为什么递增';
  s1.cue.student='用一个手势表示上升或下降，想一想怎样用语言说清楚。';
  s3.cue.followUp='只保留几个上升的点，中间的线有几种画法？';
  counterexample.optional=false;
  counterexample.cue.teacher='先让学生在网格上画。如果画不出来，再提示可以在两点之间增加一个折点。';
  counterexample.cue.reveal='等学生试画后再按需叠加参考折线，保留学生自己的画法。';
  counterexample.section='环节二 · 动手画反例';
  s4.think={q:'只找到一对点，能说明哪些问题？',a:'一个不符合要求的点对能推翻判断。一个符合要求的点对无法代替任意一对。'};
  s4.cue.transition='怎样保证自己的论证适用于每一对点？在直线上试一试。';

  const proof={
    id:'proof',type:'steps',section:'环节四 · 独立证明',title:'怎样让一次比较代表所有点对？',
    problem:'用定义证明 $f(x)=2x-3$ 在 $\\mathbb R$ 上单调递增。',
    startAt:0,scratchpad:true,
    steps:[
      {tag:'选点',title:'约定次序',prompt:'先在纸上独立完成证明。第一句怎样写？',pause:true,
        body:'任取 $x_1,x_2\\in\\mathbb R$，且 $x_1<x_2$。',mistake:'取两个具体数只能验证这一对点。'},
      {tag:'作差',title:'同一顺序相减',prompt:'写出 $f(x_1)-f(x_2)$ 并化简。',pause:true,blank:true,
        body:'$f(x_1)-f(x_2)=(2x_1-3)-(2x_2-3)=2(x_1-x_2)$。',mistake:'减去第二个括号时，常数项也要变号。'},
      {tag:'定号',title:'由小于零到函数值的大小',prompt:'差的符号由哪个因式决定？',pause:true,
        body:'由 $x_1-x_2<0$ 和 $2>0$，得 $f(x_1)-f(x_2)<0$，即 $f(x_1)<f(x_2)$。'},
      {tag:'结论',title:'回到定义',body:'上述点对是任意的，所以 $f$ 在 $\\mathbb R$ 上单调递增。'},
    ],
    cue:{
      teacher:'先收两份学生的写法。按选点、作差、定号、结论四行板书。',
      student:'先独立写，再用笔圈出同桌证明中体现任意性的地方。',
      reveal:'学生写完再点下一步。先听去括号的解释，再补出第二行。',
      board:'$x_1<x_2\\Rightarrow 2(x_1-x_2)<0\\Rightarrow f(x_1)<f(x_2)$。',
      followUp:'若把常数项换成 5，证明中哪一步需要改变？',
      transition:'刚才的差是负数。换一条直线，差还一定是负数吗？',
    },
  };
  const exit={
    id:'ticket',type:'summary',section:'环节五 · 课堂小结',title:'换一条直线，你能独立判断吗？',
    center:'函数的单调性',progressive:true,
    branches:[
      {title:'如何观察',items:['先选区间，再比两点','用一个反例推翻判断']},
      {title:'如何证明',items:['任取两个不同的自变量','按相同顺序作差，判断符号']},
    ],
    exit:{q:'$g(x)=5-2x$ 在 $\\mathbb R$ 上递增还是递减？写出判断依据。',seconds:60,
      a:'任取 $x_1<x_2$，有 $g(x_1)-g(x_2)=-2(x_1-x_2)>0$。所以 $g$ 在 $\\mathbb R$ 上递减。'},
    homework:[
      {level:'基础必做',content:'用定义证明 $h(x)=3x+1$ 在 $\\mathbb R$ 上递增。'},
      {level:'能力提升',content:'将斜率改为 $-3$，指出证明中需要改变的符号。'},
      {level:'探究思考',content:'两条直线斜率相同、截距不同，它们的单调性有何关系？'},
    ],
    cue:{teacher:'先收集判断和算式，分开统计两项。',watch:'判断正确但未写任取，或作差前后次序相反。',reveal:'独立作答一分钟，收齐后再公布参考答案。'},
  };
  const schedule=[
    [5,['s1','s2'],'引导学生用自己的话描述气温曲线。','指出两个转折时刻和升温时段。','把时间先后和气温高低分开描述。'],
    [15,['s3','counterexample'],'先比较同侧，再比较跨过原点的点对。请学生自己画出反例。','预测大小、拖动验证，在网格上画一段局部下降的折线。','让学生亲自发现有限次观察的局限。'],
    [10,['s4'],'追问用什么词能覆盖整个区间，逐项整理定义。','用口语和不等式分别表述同一条件。','明确区间、任意性和不等号方向。'],
    [12,['proof'],proof.cue.teacher,proof.cue.student,'把“任意”写进证明，区分作差与定号。'],
    [3,['ticket'],'用两分钟回顾和讲评，预留一分钟独立答题。','独立交出判断和一行理由。','检查学生能否把作差法迁移到负斜率的一次函数。'],
  ];
  const process=schedule.map(([minutes,slideIds,teacher,student,intent],i)=>({
    id:'p'+(i+1),sourceId:planning.flow[i].id,stage:planning.flow[i].stage,minutes,slideIds,teacher,student,intent,
  }));
  return normalizeLesson({
    topic:teacherRequest.topic,variant:teacherRequest.variant,planning,profile:'daily',
    textbook:model.textbook,chapter:model.chapter,grade:model.grade,duration:45,type:'新授课',
    design:{
      textbook:'从气温变化和二次函数的图象进入单调性定义。用一次函数承接初中的图象认识，聚焦任意点对和作差的逻辑。',
      students:'学生能够描述直线上升或下降，容易用几个具体点代替对区间内所有点对的说明。',
      objectives:s1.objectives,literacy:s1.literacy,
      keyPoints:['用区间、任意点对和不等式表述单调性。'],
      difficulties:['理解任意性。用经过同样三个点却局部下降的折线辨析，再在证明中圈出任取。'],
      methods:'观察、预测、画反例、独立书写、同伴互评。',resources:'交互图象、学生纸笔、黑板。',process,
      board:['左侧保留气温曲线的两个转折时刻。','中间并列三点样本与学生反例，圈出“任意”。','右侧分四行写一次函数证明。'+proof.cue.board],
      homework:exit.homework.map(h=>'【'+h.level+'】'+h.content),
      reflection:'分别记录能判断方向、能写出作差、能完整表达任意性的学生人数。下次课先展示一份缺少量词的解答，请学生修订。',
    },
    slides:[s1,s2,s3,counterexample,s4,proof,exit],
  });
}

export function teacherNotes(lesson) {
  const prompt=prepareTeaching(teacherRequest).questions.find(q=>q.key==='反例');
  const pages=storyboard(lesson).map(s=>'| '+s.page+' | '+s.title+' | '+s.teacher+' | '+s.student+' |');
  return [
    '# 函数的单调性 · 教师主导备课示范','',
    '以下对话为示例。解压后可直接打开教师课件，按下表试讲。','',
    '## 老师的原话','',teacherRequest.outline,'',
    '## 一次会影响课件的讨论','',
    '备课助手　我会保留气温曲线、二次函数、定义、一次函数证明和独立检测的顺序。'+prompt.why+prompt.question+prompt.suggestion,'',
    '老师　'+teacherDecision,'',
    '## 落到课堂','',
    '第 4 页按老师的决定加入常规放映。第 6 页只用一次函数，学生写完前不展示推导。第 7 页倒计时结束后仍由教师手动公布答案。','',
    '开头 5 分钟和独立检测 1 分钟由老师指定。其余时间是备课建议，含检测在内共 45 分钟。','',
    '| 页 | 主题 | 教师活动 | 学生任务 |','| --- | --- | --- | --- |',...pages,'',
    '课程 JSON 保留备课原文和决定，仅供教师留存。学生版 HTML 可用于课后自测，包含答案。','',
  ].join('\n');
}

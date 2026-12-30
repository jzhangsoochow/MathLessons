/**
 * Teaching intent is teacher-only. The client model interprets natural language;
 * this module preserves the original, proposes a reversible outline and checks
 * the result without contacting a model, saving a version or asking a user.
 */
const clean = value => String(value ?? '').trim();
const list = value => (Array.isArray(value) ? value : [value]).map(clean).filter(Boolean);
const orders = /(?:首先|然后|接着|随后|接下来|之后|最后|结尾|收尾|课末|[。，,]\s*再(?!次|也|三)|→|->|第[一二三四五六七八九十\d]+(?:步|个?环节|段))/g;
const noDiscussion = /(?:不用|无需|不要|别|不必|不需要)(?:再)?(?:提问|问我|问(?!学生|同学)|追问|询问|确认|讨论)|不再(?:追问|讨论|提问|确认)|直接(?:按|照|做|制作|生成|出|开始|帮我)|(?:照|按)(?:着)?(?:我|原)(?:的)?(?:思路|安排|顺序|逻辑)直接(?:做|制作|生成)|原样(?:做|制作|生成)|照做/;

export function normalizePlanning(value = {}) {
  const plan = value || {};
  return {
    mode: ['teacher', 'collaborative', 'auto'].includes(plan.mode) ? plan.mode : 'auto',
    outline: clean(plan.outline),
    flow: Array.isArray(plan.flow) ? plan.flow.filter(Boolean).map((row, i) => ({
      id: clean(row.id) || 't' + (i + 1),
      stage: clean(row.stage ?? row),
      ...(Number(row.minutes) > 0 ? { minutes: Number(row.minutes) } : {}),
    })) : [],
    decisions: list(plan.decisions),
    suggestions: list(plan.suggestions),
    discussion: plan.discussion !== false,
  };
}

// The teacher can give a total in the introduction and different times for
// the individual activities. Keep the full sentence in planning.outline.
const timeValue = /(\d+(?:\.\d+)?|半|[零一二两三四五六七八九十百]+)\s*(?:分钟|mins?\b|分(?=[)）\s，,。]|$)|′)/i;
function minuteValue(token) {
  if (token === '半') return 0.5;
  if (/^\d/.test(token)) return Number(token);
  const digit = c => '零一二三四五六七八九'.indexOf(c === '两' ? '二' : c);
  let total = 0, n = 0;
  for (const c of token) {
    if (c === '十' || c === '百') { total += (n || 1) * (c === '十' ? 10 : 100); n = 0; }
    else n = digit(c);
  }
  return total+n;
}

function timingHeader(text) {
  const start = clean(text);
  const m = start.match(timeValue);
  if (!m || m.index > 64) return null;
  const prefix = start.slice(0,m.index).trim();
  const minutes = minuteValue(m[1]);
  if (!minutes || /[$；;\n]/.test(prefix)) return null;
  const explicit = /(?:本节课|这节课|这堂课|整堂课|本课|全课|课时|时长|新授课|习题课|公开课|一共|共计|总共|合计|总计)(?:[为共是约有用时长，,:：\s]*)$/.test(prefix);
  const heading = minutes >= 20 && (!prefix || /》[，,：:\s]*$/.test(prefix) && !/先|导入|讲解|引入|探究|练习/.test(prefix));
  if (!explicit && !heading) return null;
  return { minutes, rest:start.slice(m.index+m[0].length).replace(/^[，,。；;、：:\s]+/,'') };
}

export function statedDuration(args) {
  return timingHeader(args.outline)?.minutes || timingHeader(args.notes)?.minutes;
}

// Use punctuation and sequencing cues, never split an equation at a comma.
function splitOutline(text) {
  const math = [];
  const safe = (timingHeader(text)?.rest || text).replace(/\$\$[\s\S]*?\$\$|\$[^$\n]+\$/g, tex => '\uE000' + (math.push(tex)-1) + '\uE001');
  const blocks = safe.split(/(?:\r?\n|[；;]|→|->|。\s*(?=先|证明|例题|练习|拓展|小结|总结|作业|板书|补充|检测|巩固)|[。，,]\s*(?=首先|然后|接着|随后|接下来|之后|最后|结尾|收尾|课末|再(?!次|也|三)|第[一二三四五六七八九十\d]+(?:步|个?环节|段)))+/)
    .map(s => s.trim().replace(/^(?:\d+[.、]\s*|[一二三四五六七八九十]+、)/, '')
      .replace(/\uE000(\d+)\uE001/g, (raw,i)=>math[i] ?? raw)).filter(Boolean);
  return blocks.map((line, i) => {
    const m = line.replace(/\$\$[\s\S]*?\$\$|\$[^$\n]+\$/g, '').match(timeValue);
    return { id: 't' + (i + 1), stage: line, ...(m ? { minutes: minuteValue(m[1]) } : {}) };
  });
}

export function prepareTeaching(args = {}, minutes = args.minutes || statedDuration(args) || 45) {
  if (args.mode != null && !['auto','teacher','collaborative'].includes(args.mode)) throw new Error('未知的备课模式。');
  const raw = clean(args.outline);
  const notes = clean(args.notes);
  const supplied = Array.isArray(args.flow) ? args.flow : [];
  if (supplied.some(row => !row || !clean(row.stage ?? (typeof row === 'string' ? row : '')) ||
      (row.minutes != null && !(Number.isFinite(row.minutes) && row.minutes>0)))) {
    throw new Error('每个教师环节需要名称，已指定的分钟数应为正数。');
  }
  const decisions = list(args.decisions);
  const input = [raw, ...supplied.flatMap(s => [s.stage ?? s,s.teacher,s.student,s.intent].map(clean)), notes, ...decisions].join('\n');
  const detailed = raw || supplied.length || (notes.match(orders) || []).length >= 2 ||
    /按(?:照)?(?:我的|以下|这个|原有|上述)(?:顺序|思路|流程|逻辑)|整堂课|教学流程/.test(notes) ||
    notes.split(/\n|[;；]/).filter(Boolean).length >= 3;
  const mode = (args.mode === 'auto' && (raw || supplied.length)) ? 'teacher' : args.mode || (detailed ? 'teacher' : notes ? 'collaborative' : 'auto');
  const outline = raw || (mode === 'teacher' && !supplied.length ? notes : '');
  const flow = supplied.length ? supplied : splitOutline(outline);
  const planning = normalizePlanning({
    mode, outline, flow, decisions: args.decisions, suggestions: args.suggestions,
    discussion: args.discussion !== false && !noDiscussion.test(input),
  });
  const ids = planning.flow.map(row => row.id);
  if (new Set(ids).size !== ids.length) throw new Error('教师主线中的环节 ID 不能重复。');
  const resolved = { '时间':/时间|时长|机动|分钟|备用|课后/, '推导':/推导|示范|自主|证明|板演|教师讲|学生写/, '反例':/反例|有限.{0,6}点/, '检测':/检测|测验|离堂|课尾|小测|收尾|练习/ };
  const issues = [];
  const questions = [];
  const ask = (key, question, why, suggestion) => {
    if (!planning.discussion || questions.length >= 3 || decisions.some(d => resolved[key]?.test(d) || d.includes(key))) return;
    questions.push({ key, question, why, suggestion });
  };
  const total = statedDuration(args);
  if (total && total !== minutes) {
    issues.push('教师原文给出 ' + total + ' 分钟，当前设置为 ' + minutes + ' 分钟。请核对总时长。');
  }
  const specified = planning.flow.reduce((sum, r) => sum + (r.minutes || 0), 0);
  const open = planning.flow.filter(r => !r.minutes).length;
  if (specified > minutes || (open > 0 && specified >= minutes)) {
    issues.push('已指定的环节占用 ' + specified + ' 分钟，' + minutes + ' 分钟内无法按原时长完成全部活动。');
    ask('时间', '哪些练习可以列为机动内容？', issues.at(-1), '保留核心探究和独立作答时间，把最后一个拓展移到备用页。');
  } else if (specified && !open && specified < minutes) {
    issues.push('已安排 ' + specified + ' 分钟，尚有 ' + (minutes - specified) + ' 分钟留白。');
  }
  if (planning.mode !== 'auto' && !/任意.{0,12}(?:构造|反例)|反例|有限.{0,8}点/.test(input) &&
      /单调/.test(args.topic + input) && /定义|任意/.test(input) && /图[像象]|曲线|观察|动点|横坐标/.test(input)) {
    ask('反例', '要让学生自己画出穿过几个递增样本、局部却下降的曲线吗？',
      '观察有限组点容易被当作证明。', '先留一个空网格，学生遇到困难时再叠加反例，然后引出“任意”。');
  }
  // Ask about the particular mathematical choice that will affect the demonstration.
  const subject = (args.topic || '') + input;
  if (/导数|切线/.test(subject) && /割线|逼近|趋近/.test(input) &&
      !/双侧|两侧|左右|两边|正负|单侧|一侧|左边|右边/.test(input)) {
    ask('逼近方向', '动点从哪一侧靠近定点？', '只展示一个方向，学生可能忽视另一侧的变化。',
      '先从右侧逼近，再从左侧重复，保留两列割线斜率作比较。');
  }
  if (/三角函数|正弦|余弦|sin|cos/.test(subject) && /平移/.test(input) && /伸缩|压缩|拉伸/.test(input) &&
      !/先.{0,10}(?:平移|伸缩|压缩|拉伸)|两种|两条|顺序|路线/.test(input)) {
    ask('变换顺序', '希望从哪一步开始做水平变换？', '次序会影响平移量，直接读相位容易出错。',
      '先伸缩再平移，让学生用同一零点核对；另一种次序可以留作机动。');
  }
  if (/椭圆/.test(subject) && /画|作图|绳|距离|轨迹/.test(input) && !/退化|拉直|线段|边界|等于焦距|极端/.test(input)) {
    ask('边界', '要让学生试一次把绳长缩到恰好等于焦距吗？', '这能解释定义中距离和必须大于焦距的原因。',
      '学生作出椭圆后，再拉直绳子，比较两次能得到的轨迹。');
  }
  if (/等差数列/.test(subject) && /公差/.test(input) && !/常数列|零|d\s*=\s*0|公差.{0,4}0/.test(input)) {
    ask('零公差', '公差为零的数列准备放在哪一步讨论？', '学生容易把等差误解成每一项都在变。',
      '在正、负公差之间加入常数列，让学生用定义判断。');
  }
  if (/证明|推导/.test(input) && !/独立|自主|自己|先试|演算|板书|板演|分步|留白|示范|讲解|给出步骤/.test(input)) {
    ask('推导', '希望学生独立完成哪一步？', '这决定第一屏能展示多少信息。', '先只显示题干，留出演算区，关键变形在学生作答后揭示。');
  }
  if (/探究|讨论|发现/.test(input) && !/小测|练习|检测|离堂|出门测|出口题|巩固|评价|反馈|作答|作业|当堂|收集答案|独立.{0,5}(?:判断|完成|说明|计算|写|做|答)|(?:最后|收尾|结尾|课末).{0,12}(?:分钟|题|判断|作答)/.test(input) && planning.flow.length >= 3) {
    ask('检测', '收尾时要不要留一分钟让学生独立作答？', '课堂讨论难以判断每位学生是否理解。', '把最后一个追问改成离堂题，先收答案再讲评。');
  }
  return {
    planning, duration: minutes, issues, questions,
    instructions: [
      '以教师原话、明确顺序、指定例题、教学方法和已作决定为准。自动切分只供校对，修正误切，保留有意的回看和留白。',
      planning.discussion
        ? '先还原主线。只就未明确且会改变教学设计的问题与老师交流，每轮 0–3 个，给出原因和建议。已回答的不要再问。'
        : '按原意直接制作。可选改进列为建议，不改动主线；实质数学错误仍须指出并更正。',
      '核对学生起点、易错点、难度梯度、思考时间、数学条件和目标检测。先写逐页分镜，再生成课件。cue 仅供教师看。',
    ],
  };
}

// Only redistribute time for generic templates or stages the teacher left open.
export function distributeMinutes(weights, total) {
  const sum = weights.reduce((n, w) => n + w, 0);
  const quantum = total >= weights.length ? 1 : total / (weights.length * 10);
  let weight = 0, spent = 0;
  return weights.map((w, i) => {
    weight += w;
    const target = Math.round(total * weight / sum / quantum) * quantum;
    const left = weights.length - 1 - i;
    const end = left ? Math.max(spent + quantum, Math.min(target, total - left * quantum)) : total;
    const minutes = end - spent;
    spent = end;
    return Number(minutes.toFixed(8));
  });
}

export function fitMinutes(flow, total) {
  const rest = total - flow.reduce((sum, row) => sum + (row.minutes || 0), 0);
  const weights = flow.filter(row => !row.minutes).map(() => 1);
  const slots = rest > 0 ? distributeMinutes(weights, rest) : weights;
  let i = 0;
  return flow.map(row => row.minutes || slots[i++]);
}

export function applyOutline(skeleton, planning, rows = []) {
  skeleton.planning = planning;
  if (planning.mode === 'auto' || !planning.flow.length) return skeleton;
  const times = fitMinutes(planning.flow, skeleton.duration);
  // A teacher cue may contain an answer. Never copy it to the projected page.
  skeleton.slides = planning.flow.map((row, i) => ({
    id: 's' + (i + 1), type: 'concept', title: '（待填写）学生看到的问题 ' + (i + 1),
    lead: '（待填写）课堂任务', points: [], cue: { teacher: clean(rows[i]?.teacher) || row.stage },
  }));
  skeleton.design.process = planning.flow.map((row, i) => ({
    id: 'p' + (i + 1), sourceId: row.id, stage: row.stage, minutes: times[i],
    teacher: clean(rows[i]?.teacher) || row.stage, student: clean(rows[i]?.student),
    intent: clean(rows[i]?.intent), slides: [i + 1], slideIds: [skeleton.slides[i].id],
  }));
  return skeleton;
}

// Keep the teacher's bindings when slides are moved, added or removed.
// A stage may intentionally revisit a page that belongs to another stage.
export function withSlides(lesson, slides, binding = null) {
  const positions = new Map(slides.map((s,i)=>[s.id,i+1]));
  const process = lesson.design.process.map(stage => {
    const original = stage.slideIds?.length ? stage.slideIds : (stage.slides || []).map(n => lesson.slides[n-1]?.id);
    const ids = new Set(original);
    const revisit = stage.slides?.some((n,i)=>i>0 && n<=stage.slides[i-1]);
    if (binding) {
      if (binding.stageIds.includes(stage.id)) ids.add(binding.slideId);
      else ids.delete(binding.slideId);
    }
    const ordered = revisit
      ? [...original.filter(id=>ids.has(id)), ...[...ids].filter(id=>!original.includes(id))]
      : slides.map(s=>s.id).filter(id=>ids.has(id));
    const pages = ordered.map(id=>positions.get(id)).filter(Boolean);
    return { ...stage, slides:pages, slideIds:pages.map(n=>slides[n-1].id) };
  });
  return { ...lesson, slides, design:{ ...lesson.design, process } };
}

export const cueLabels = {
  teacher:'教师活动', student:'学生任务', watch:'预判与易错点',
  followUp:'可用追问', reveal:'揭示时机', board:'板书', transition:'过渡',
};

export function storyboard(lesson) {
  return lesson.slides.map((slide, i) => {
    const stages = lesson.design.process.filter(s => s.slideIds.includes(slide.id));
    const cue = slide.cue || {};
    return {
      page: i + 1, id: slide.id, title: slide.title, type: slide.type,
      stages: stages.map(s => s.id), optional: !!slide.optional,
      timing: stages.map(s => ({stage:s.stage, minutes:s.minutes, sourceId:s.sourceId})),
      task: slide.task || slide.problem || slide.lead || slide.questions?.[0]?.stem || slide.title,
      teacher: cue.teacher || stages.map(s => s.teacher).join(' '),
      student: cue.student || stages.map(s => s.student).join(' '),
      watch: cue.watch || '', followUp: cue.followUp || '', board: cue.board || '',
      transition: cue.transition || '', reveal: cue.reveal || '',
    };
  });
}

export function reviewTeaching(lesson, issues) {
  const warn = (path, message, suggestion) => issues.warnings.push({ path, message, suggestion });
  const stages = lesson.design.process;
  const covered = new Set(stages.flatMap(s => s.slideIds));
  const guided = lesson.planning;
  const seen = new Set();
  const visited = new Set();
  let last = -1;
  let lastPage = 0;
  for (const [i, stage] of stages.entries()) {
    const path = 'design.process[' + i + ']';
    if (stage.sourceId && guided?.flow?.length) {
      const index = guided.flow.findIndex(row => row.id === stage.sourceId);
      if (index < 0) warn(path, '找不到教师原始环节 ' + stage.sourceId, '请核对 sourceId。');
      else {
        if (index < last) warn(path, '环节与教师给定顺序不同', '核对是否为教师指定的回看。');
        const first = stage.slides.find(n => !visited.has(n) && !lesson.slides[n-1]?.optional);
        if (first && first < lastPage) warn(path, '课件页序与教师主线不同', '检查放映顺序，若是有意回看可保留。');
        if (first) lastPage = first;
        const planned = guided.flow[index].minutes;
        const actual = stages.filter(s=>s.sourceId===stage.sourceId).reduce((sum,s)=>sum+s.minutes,0);
        if (planned && !seen.has(stage.sourceId) && Math.abs(planned-actual)>1e-6) {
          warn(path, '环节时长与教师指定值不同', '核对时间调整是否符合教师决定。');
        }
        seen.add(stage.sourceId);
        last = index;
      }
    }
    stage.slides.forEach(n => visited.add(n));
    const slides = lesson.slides.filter(s => stage.slideIds.includes(s.id));
    if (/离堂题|出门测|出口题|离堂检测/.test(stage.teacher) &&
        !slides.some(s => s.exit || s.role === 'exit' || /离堂|出口题/.test(s.title))) {
      warn(path, '教案安排了离堂题，所绑定页面缺少对应任务', '给小结页补上 exit 或绑定标记 role 为 exit 的练习。');
    }
    if (/手绘|手画/.test(stage.teacher) && !slides.some(s => s.graph?.drawMode || s.scratchpad)) {
      warn(path, '手绘活动缺少演算区或手绘页', '如使用黑板或纸笔，可保留。');
    }
  }
  for (const row of guided?.flow || []) {
    if (!seen.has(row.id)) warn('planning.flow', '教师指定环节尚未绑定「' + row.stage + '」', '在对应教学环节标明 sourceId=' + row.id);
  }
  lesson.slides.forEach((s, i) => {
    const path = 'slides[' + i + ']';
    if (!covered.has(s.id) && !s.optional && s.type !== 'title') warn(path, '本页未对应教学环节', '请按稳定 ID 绑定，或设为机动页。');
    if (s.cue && (typeof s.cue !== 'object' || Array.isArray(s.cue))) issues.errors.push({path, message:'教师提示 cue 必须是对象'});
    if (s.exit && (s.type !== 'summary' || !clean(s.exit.q) || !clean(s.exit.a) ||
        (s.exit.seconds != null && (!Number.isFinite(s.exit.seconds) || s.exit.seconds <= 0)))) {
      issues.errors.push({ path, message: '小结页离堂题需要题干 q、参考答案 a 及有效的可选时长 seconds' });
    }
    if (s.type === 'steps' && s.steps?.some?.(st => st?.pause) && s.auto) warn(path, '关键追问需要手动停顿', '关闭自动播放。');
  });
}

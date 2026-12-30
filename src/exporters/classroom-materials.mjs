import { cueLabels } from '../core/teaching.mjs';

// Handouts retain self-checks and answer keys. Omit the design, the original
// request, decision log, private notes and all ink, even in nested activities.
const privateFields = new Set(['cue','planning','notes','teacherNotes','annotations','design','teacher','intent','speakerNotes']);
export function studentCopy(lesson) {
  const slides = lesson.slides.map(slide => slide.type === 'title' ? {
    ...slide,
    objectives:slide.objectives ?? lesson.design?.objectives,
    literacy:slide.literacy ?? lesson.design?.literacy,
  } : slide);
  return {
    topic: lesson.topic, textbook: lesson.textbook, grade: lesson.grade,
    type:lesson.type, duration: lesson.duration, profile:lesson.profile,
    slides:JSON.parse(JSON.stringify(slides,(k,v)=>privateFields.has(k)?undefined:v)),
  };
}

// Both printed and editable teaching plans have the same compact appendix.
// Do not distribute unedited chat transcripts or tentative suggestions.
export function teachingAppendix(lesson) {
  const rows = [];
  for (const [index,slide] of (lesson.slides || []).entries()) {
    const entries = Object.entries(cueLabels)
      .filter(([key]) => slide.cue?.[key])
      .map(([key,label])=>[label, slide.cue[key]]);
    if (slide.type === 'steps') {
      for (const [i,step] of (slide.steps || []).entries()) {
        if (step.prompt) entries.push(['第 '+(i+1)+' 步前',step.prompt]);
        if (step.mistake) entries.push(['易错点', step.mistake]);
      }
    }
    if (slide.exit) {
      entries.push(['离堂题（'+(slide.exit.seconds || 60)+' 秒）', slide.exit.q],['参考答案',slide.exit.a]);
    }
    if (entries.length) rows.push({
      title:'第 '+(index+1)+' 页 · '+(slide.optional?'机动 · ':'')+slide.title,
      entries,
    });
  }
  return rows;
}

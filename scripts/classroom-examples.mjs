// Create a self-contained preview set from the project files. Never open the
// user's Studio library. Keep this script safe to import in the browser tests.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listBuiltinLessons } from '../src/core/builtin-lessons.mjs';
import { teacherExample, teacherNotes } from './teacher-example.mjs';
import { activities, createActivity } from '../src/core/activities.mjs';
import { validateLesson } from '../src/core/validator.mjs';
import { buildStandaloneSlideHtml, buildPrintableLessonHtml } from '../src/exporters/html-exporter.mjs';
import { buildLessonDocxBuffer } from '../src/exporters/docx-exporter.mjs';

export function activityGallery() {
  const slides=activities.map(a=>createActivity(a.key));
  return {
    topic:'互动实验选辑',type:'活动示例',grade:'高中数学',duration:45,profile:'daily',slides,
    design:{
      objectives:['试用五个可独立插入课件的探究活动。'],
      process:slides.map((s,i)=>({
        id:'p'+(i+1),stage:s.title,minutes:9,slideIds:[s.id],slides:[i+1],
        teacher:s.cue.teacher || s.task, student:s.cue.student || s.task,
      })),
    },
  };
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const dir=resolve(process.argv[2] || 'dist-release/课堂示例');
  const folders=['教师课件','学生课件','教案'];
  for (const folder of folders) mkdirSync(join(dir,folder),{recursive:true});
  const lessons=listBuiltinLessons().map(b=>b.lesson);
  for (const [i,l] of [...lessons,activityGallery()].entries()) {
    const result=validateLesson(l);
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    const base=String(i+1).padStart(2,'0')+'-'+l.topic.replace(/[<>:"/\\|?*]/g,'');
    for (const [n,audience] of ['teacher','student'].entries()) {
      writeFileSync(join(dir,folders[n],base+'.html'),buildStandaloneSlideHtml(l,{audience}));
    }
    if (i<lessons.length) {
      writeFileSync(join(dir,'教案',base+'.docx'),buildLessonDocxBuffer(l));
      writeFileSync(join(dir,'教案',base+'-打印.html'),buildPrintableLessonHtml(l));
    }
    console.log(base+' · '+l.slides.length+' 页');
  }
  const guided=teacherExample();
  const check=validateLesson(guided);
  if (!check.ok) throw new Error(JSON.stringify(check.errors));
  const model=join(dir,'教师主导备课');
  mkdirSync(model,{recursive:true});
  const write=(name,source)=>writeFileSync(join(model,name),source);
  write('讲课思路与分镜.md',teacherNotes(guided));
  write('教师课件.html',buildStandaloneSlideHtml(guided));
  write('学生课件.html',buildStandaloneSlideHtml(guided,{audience:'student'}));
  write('教学设计.docx',buildLessonDocxBuffer(guided));
  write('打印教案.html',buildPrintableLessonHtml(guided));
  write('课程.json',JSON.stringify(guided,null,2)+'\n');
  console.log('教师主导备课 · '+guided.slides.length+' 页');
  console.log(dir);
}

/* Geometry is computed in model coordinates before an orthographic projection. */
(function(global) {
  'use strict';
  const TAU = Math.PI * 2;
  const vertices = Array.from({length:8}, (_,i) => [i&1,(i>>1)&1,(i>>2)&1]);
  const edges = vertices.flatMap((_,i)=>[1,2,4].filter(bit=>!(bit&i)).map(bit=>[i,i|bit]));
  const dot = (a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
  const compact = n=>String(Number(n.toFixed(3)));
  function section(level) {
    const points = [];
    for (const [i,j] of edges) {
      const a = vertices[i], b = vertices[j];
      const t = level-a[0]-a[1]-a[2];
      if (t < 0 || t > 1) continue;
      const p = a.map((x,k)=>x+t*(b[k]-x));
      if (!points.some(q=>q.every((x,k)=>Math.abs(x-p[k])<1e-8))) points.push(p);
    }
    const angle = ([x,y,z]) => Math.atan2(x+y-2*z,Math.sqrt(3)*(x-y));
    return points.sort((a,b)=>angle(a)-angle(b));
  }

  function render({root,slide,header,richHTML,hydrateMath,player}) {
    const config = slide.lab, geo = config.kind === 'section';
    root.innerHTML = header + `<div class="mls-slide-body"><div class="mls-lab">
      <div class="mls-lab-field"><canvas role="img"></canvas></div>
      <section class="mls-lab-panel">
        <h2 class="mls-card-title">探究任务</h2><div>${richHTML(slide.task || '')}</div>
        <div class="mls-lab-controls"></div>
        <output class="mls-lab-data"></output>
        ${slide.observe?.[0] ? `<div class="mls-lab-ask">${richHTML(slide.observe[0].q)}
          <button class="mls-reveal-btn" aria-expanded="false">查看结论</button>
          <div class="mls-reveal-ans" hidden>${richHTML(slide.observe[0].a)}</div></div>` : ''}
      </section></div></div>`;
    const find = s => root.querySelector(s);
    const field = find('.mls-lab-field'), canvas = find('canvas'), data = find('.mls-lab-data');
    const controls = find('.mls-lab-controls'), ctx = canvas.getContext('2d');
    const reveal = find('.mls-reveal-btn');
    if (reveal) reveal.onclick = ()=>{
      const ans = find('.mls-reveal-ans');
      ans.hidden = !ans.hidden;
      reveal.setAttribute('aria-expanded',String(!ans.hidden));
      reveal.textContent = ans.hidden ? '查看结论' : '收起结论';
      hydrateMath(ans);
    };
    let width,height,ink,accent,muted,second,grid,fill;
    function resize() {
      const dpr = Math.min(3,(devicePixelRatio||1)*Math.max(1,player.stageScale||1));
      width = field.clientWidth || 720; height = field.clientHeight || 570;
      canvas.width = Math.round(width*dpr); canvas.height = Math.round(height*dpr);
      ctx.setTransform(dpr,0,0,dpr,0,0);
      const v = getComputedStyle(player.root);
      const col = name => v.getPropertyValue('--mls-'+name).trim();
      ink=col('text');accent=col('accent');muted=col('text-2');second=col('teal');
      grid=col('border-strong');fill=col('canvas-bg');
      draw();
    }
    function path(points,color,weight=2,dashed=false) {
      ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=weight;
      ctx.setLineDash(dashed?[7,6]:[]);
      points.forEach(([x,y],i)=>i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
      ctx.stroke();ctx.setLineDash([]);
    }
    function text(label,x,y,color=ink,align='left') {
      ctx.fillStyle=color;ctx.textAlign=align;ctx.font='600 '+(width<460 ? 14 : 18)+'px "Microsoft YaHei UI",sans-serif';ctx.fillText(label,x,y);
    }
    function point([x,y],color,r=5) {
      ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fillStyle=color;ctx.fill();ctx.strokeStyle=fill;ctx.lineWidth=1.5;ctx.stroke();
    }
    let yaw=.62, pitch=.45, level=config.level??1.5, diagonal=false;
    let probability=config.p??.5, hits=0, observations=[], timer=0;
    const count = n=>n.toLocaleString('zh-CN');
    const percent = v=>(v*100).toFixed(1)+'%';
    function cube() {
      const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
      const facing=[cy*cp,sy*cp,sp],right=[-sy,cy,0],up=[-cy*sp,-sy*sp,cp];
      const scale=Math.min(width-64,height-66)/1.74;
      const project = v=>{
        const local=v.map(x=>x-.5);
        return [width/2+dot(local,right)*scale,height/2-dot(local,up)*scale];
      };
      const hidden=([a,b])=>vertices[a].every((v,k)=>v!==vertices[b][k] || (v-.5)*facing[k]<0);
      const contour=section(level), poly=contour.map(project);
      const edge=([i,j],bg)=>path([project(vertices[i]),project(vertices[j])],bg?muted:ink,bg?1.6:2.5,bg);
      edges.filter(hidden).forEach(e=>edge(e,true));
      path([...poly,poly[0]],second,3);
      ctx.globalAlpha=.25;ctx.fillStyle=second;ctx.fill();ctx.globalAlpha=1;
      edges.filter(e=>!hidden(e)).forEach(e=>edge(e,false));
      poly.forEach(p=>point(p,second,6));
      if (diagonal) {
        const a=project(vertices[0]),b=project(vertices[7]);
        path([a,b],accent,3,true);
        point(project([level/3,level/3,level/3]),accent,7);
        for (const [p,name] of [[a,'O'],[b,'D']]) { point(p,accent);text(name,p[0]+8,p[1]-8,accent); }
      }
      text('x + y + z = '+compact(level),22,34);
      text('拖动旋转',width-20,height-19,muted,'right');
      const perimeter=contour.reduce((sum,p,k)=>{
        const b=contour[(k+1)%contour.length];
        return sum+Math.hypot(...p.map((v,j)=>v-b[j]));
      },0);
      data.textContent = '交点 '+poly.length+' 个　截面周长 '+compact(perimeter);
      canvas.setAttribute('aria-label','单位正方体，截面与棱有 '+poly.length+' 个交点');
    }
    function frequency() {
      const x0=width<460 ? 53 : 72,x1=width-34,y0=height-55,y1=55,n=observations.length;
      const y=v=>y0-(y0-y1)*v,x=i=>x0+(x1-x0)*i/Math.max(10,n);
      for(let k=0;k<=4;k++){
        path([[x0,y(k/4)],[x1,y(k/4)]],grid,1);
        text(25*k+'%',x0-10,y(k/4)+6,muted,'right');
      }
      path([[x0,y1],[x0,y0],[x1,y0]],ink);
      const ticks=width<460 || n<12 ? 2 : 4;
      for(let k=0;k<=ticks;k++){
        const v=Math.round(Math.max(10,n)*k/ticks);
        text(count(v),x(v),y0+30,muted,'center');
      }
      path([[x0,y(probability)],[x1,y(probability)]],second,2.6,true);
      text('理论概率 '+percent(probability),x0,30,second);
      text('累计频率',x1,30,accent,'right');
      const series=[];
      for(let i=0;i<n;i+=Math.max(1,Math.floor(n/(width*2)))) series.push([x(i+1),y(observations[i])]);
      if(n) {
        const last=[x(n),y(hits/n)];
        path([...series,last],accent,2.5); point(last,accent,6);
      } else text(width<460?'选择试验次数':'选择试验次数，观察频率变化',(x0+x1)/2,y(.5)-28,muted,'center');
      data.textContent = '试验 '+count(n)+' 次　命中 '+count(hits)+' 次　频率 '+(n?percent(hits/n):'—');
      canvas.setAttribute('aria-label',data.textContent);
    }
    function draw() {
      ctx.clearRect(0,0,width,height);
      if (geo) cube(); else frequency();
    }
    function stop() {
      clearInterval(timer);timer=0;
      const b=find('[data-auto]');
      if (b) { b.textContent='连续试验';b.setAttribute('aria-pressed','false'); }
    }
    function run(batch) {
      for(let i=0;i<batch && observations.length<100000;i++){
        if (Math.random()<probability) hits++;
        observations.push(hits/(observations.length+1));
      }
      if(observations.length===100000) {
        stop();
        for(const button of controls.querySelectorAll('[data-batch],[data-auto]')) button.disabled=true;
      }
      draw();
    }
    function clear() {
      stop();hits=0;observations=[];
      for (const b of controls.querySelectorAll('button')) b.disabled=false;
      draw();
    }
    if(geo) {
      controls.innerHTML=`<label>截面位置 k　<output></output>
        <input type="range" min="0.05" max="2.95" step="0.05" value="${level}" aria-label="截面位置"></label>
        <div>${[.6,1,1.5,2,2.4].map(v=>`<button class="mls-gbtn" data-level="${v}">${v}</button>`).join('')}</div>
        <div><button class="mls-gbtn" data-rotate="-1">左转</button><button class="mls-gbtn" data-rotate="1">右转</button>
        <button class="mls-gbtn" data-home>正视</button><button class="mls-gbtn" data-line aria-pressed="false">辅助线 OD</button></div>`;
      const input=controls.querySelector('input');
      const update = v => {
        input.value=String(v);level=Number(input.value);
        controls.querySelector('output').textContent=compact(level);
        for(const b of controls.querySelectorAll('[data-level]')) b.setAttribute('aria-pressed',String(Number(b.dataset.level)===level));
        draw();
      };
      input.oninput=()=>update(input.value);
      controls.onclick=e=>{
        const b=e.target.closest('button');if(!b)return;
        if(b.dataset.level) return update(b.dataset.level);
        if(b.dataset.rotate)yaw+=Number(b.dataset.rotate)*Math.PI/12;
        if(b.hasAttribute('data-home')){yaw=5*Math.PI/4;pitch=-Math.asin(1/Math.sqrt(3));}
        if(b.hasAttribute('data-line')){diagonal=!diagonal;b.setAttribute('aria-pressed',String(diagonal));}
        draw();
      };
      let drag;
      canvas.onpointerdown=e=>{
        canvas.setPointerCapture(e.pointerId);
        drag={x:e.clientX,y:e.clientY,yaw,pitch};
      };
      canvas.onpointermove=e=>{
        if (!drag) return;
        yaw=drag.yaw-(e.clientX-drag.x)*.012;
        pitch=Math.max(-1.53,Math.min(1.53,drag.pitch+(e.clientY-drag.y)*.01));
        draw();
      };
      canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=()=>{drag=null};
      canvas.style.cursor='grab';resize();update(level);
    } else {
      controls.innerHTML=`<label>命中概率　<output>${percent(probability)}</output>
        <input type="range" min="0" max="1" step="0.01" value="${probability}" aria-label="命中概率，改变概率将重新试验"></label>
        <small>改变概率后重新计数</small>
        <div>${[1,10,100,1000].map(n=>`<button class="mls-gbtn" data-batch="${n}">+${n} 次</button>`).join('')}</div>
        <div><button class="mls-gbtn active" data-auto aria-pressed="false">连续试验</button><button class="mls-gbtn" data-clear>清空记录</button></div>`;
      controls.querySelector('input').oninput=e=>{
        probability=Number(e.target.value);controls.querySelector('output').textContent=percent(probability);clear();
      };
      controls.onclick=e=>{
        const b=e.target.closest('button');if(!b)return;
        if(b.dataset.batch) run(Number(b.dataset.batch));
        if(b.hasAttribute('data-clear'))clear();
        if(b.hasAttribute('data-auto')){
          if(timer) return stop();
          timer=setInterval(()=>run(10),110);
          b.textContent='暂停'; b.setAttribute('aria-pressed','true');
        }
      };
      resize();
    }
    return { resize, resume:resize, onThemeChange:resize, suspend:stop, destroy:stop,
      rehearse:async measure=>{
        if(geo)for(const b of controls.querySelectorAll('[data-level]')){b.click();await measure('截面变化')}
        else {run(1000);await measure('随机试验')}
      },
    };
  }
  global.MathLessonLabs={render,section};
})(window);

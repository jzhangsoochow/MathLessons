// Each insertion is an independent, editable slide. No network or runtime
// dependency on this catalogue is needed in a downloaded lesson.
const task = '动手探究';
const chord = 'sqrt(9-h^2)';
const catalogue = {
  counterexample: {
    type:'graph', section:'概念辨析', title:'只看这三个点，能断定函数递增吗？',
    task:'画出经过 $(1,1),(2,2),(3,3)$ 的函数图象，使它在 $[1,3]$ 上有一段下降。',
    graph:{
      view:{ xmin:0, xmax:4, ymin:0, ymax:4 }, equalAspect:true, drawMode:true,
      curves:[
        ...[1,2,3].map(n=>({kind:'point',x:String(n),y:String(n),label:'('+n+','+n+')'})),
        ...[['1','1','1.5','2.5'],['1.5','2.5','2','2'],['2','2','3','3']].map(
          ([x1,y1,x2,y2])=>({kind:'segment',x1,y1,x2,y2,answer:true,color:'#0d9488'})),
        {kind:'point',x:'1.5',y:'2.5',label:'P',answer:true,color:'#e11d48'},
      ],
    },
    observe:[{q:'哪一对点能推翻原来的判断？',a:'示例中 $1.5<2$，却有 $f(1.5)>f(2)$。'}],
    cue:{teacher:'先请一位同学画折线，再叠加一种可能的画法。',student:'找一对横坐标，说明图象出现了下降。',followUp:'再多给十个点能保证吗？',transition:'要把有限次观察变成证明，定义中要加哪个词？'},
  },
  parabola: {
    type:'graph',section:task,title:'抛物线与横轴有几个公共点？',
    task:'拖动顶点，观察交点个数。再改变开口方向，检验你的判断。',
    graph:{
      view:{xmin:-5,xmax:5,ymin:-5,ymax:5},equalAspect:true,
      params:[{name:'a',min:-1,max:1,values:[-1,1],value:1},{name:'k',min:-4,max:4,step:0.25,value:-2}],
      curves:[{kind:'fx',expr:'a*x^2+k',label:'y = ax² + k'},{kind:'point',x:'0',y:'k',label:'顶点',drag:'k'}],
      presets:[{label:'向上开口',values:{k:-2}},{label:'经过原点',values:{k:0}},{label:'顶点上移',values:{k:2}},{label:'向下开口',values:{a:-1,k:2}}],
      readouts:[{label:'判别式 $-4ak$',expr:'-4*a*k'}],
    },
    observe:[{q:'判别式与交点个数怎样对应？',a:'正、零、负分别对应两个、一个、零个交点。'}],
    cue:{watch:'只根据顶点高度判断，漏掉开口方向。',board:'$ax^2+k=0\\iff x^2=-k/a$。'},
  },
  chord:{
    type:'graph',section:task,title:'平移一条直线，弦长怎样变化？',
    task:'圆 $x^2+y^2=9$ 与直线 $y=h$ 相交。上下拖动直线，用圆心到直线的距离解释弦长。',
    graph:{
      view:{xmin:-4,xmax:4,ymin:-4,ymax:4},equalAspect:true,
      params:[{name:'h',min:-3,max:3,step:.1,value:1.8}],
      curves:[
        {kind:'param',x:'3*cos(t)',y:'3*sin(t)',tmin:'0',tmax:'2*pi',label:'半径 3'},
        {kind:'hline',y:'h',drag:'h',dashed:true},
        {kind:'segment',x1:'-'+chord,y1:'h',x2:chord,y2:'h',measure:true,color:'#e11d48',drag:'h',dragAxis:'y'},
        {kind:'segment',x1:'0',y1:'0',x2:'0',y2:'h',dashed:true},
        {kind:'segment',x1:'0',y1:'0',x2:chord,y2:'h'},
      ],
      presets:[0,1.8,-1.8,3].map(h=>({label:'h = '+h,values:{h}})),
      readouts:[{label:'弦心距',expr:'abs(h)'},{label:'两端点距离',expr:'2*'+chord}],
    },
    observe:[{q:'直线与圆相切时，端点发生什么变化？',a:'$|h|=3$ 时两端点重合；当 $|h|<3$ 时弦长为 $2\\sqrt{9-h^2}$。'}],
    cue:{watch:'弦心距是非负数。相切时只有一个公共点。',followUp:'把半径 3 换为一般的半径 R 呢？',board:'$d^2+(L/2)^2=R^2$。'},
  },
  section:{
    type:'lab',section:task,title:'一个平面截正方体，截面有几条边？',
    task:'在单位正方体 $[0,1]^3$ 中平移平面 $x+y+z=k$。先猜边数，再拖动图形核对交点。',
    lab:{kind:'section',level:1.5},
    observe:[{q:'经过正方体中心时，截面是什么图形？',a:'$k=1.5$ 时，六个交点都是棱的中点，截面为正六边形。'}],
    cue:{teacher:'先观察 k 接近 0 的情形，再依次停在 1、1.5、2。',student:'指出每条截线所在的面。',followUp:'为何经过顶点时不能重复计数？',board:'$0<k\\le1$ 或 $2\\le k<3$ 时为三角形，$1<k<2$ 时为六边形。'},
  },
  probability:{
    type:'lab',section:task,title:'重复试验，频率会怎样变化？',
    task:'每次试验独立，命中概率相同。先做少量试验，再增加次数。比较两次重新开始后的曲线。',
    lab:{kind:'probability',p:.5},
    observe:[{q:'增加试验次数，频率一定更接近概率吗？',a:'频率可能暂时偏离。大量重复试验中，频率通常在概率附近小幅波动。'}],
    cue:{teacher:'让两组各记录一个频率，再增加试验次数。改变命中概率会开始一轮新试验。',watch:'频率不会被强制拉回概率，也不保证单调逼近。',followUp:'前十次连续命中，会改变下一次的命中概率吗？'},
  },
};

export const activities = Object.entries(catalogue).map(([key,{type,title}])=>({key,type,title}));
export function createActivity(key, id) {
  if (!Object.hasOwn(catalogue,key)) throw new Error('未知活动 ' + key);
  return { id: id || key, ...JSON.parse(JSON.stringify(catalogue[key])) };
}

'use strict';

const dopDashboard = (() => {
  const stages=['Primaria','ESO','Bachillerato'];
  const planned=stages.flatMap((stage,index)=>Array.from({length:[6,4,2][index]},(_,i)=>({stage,course:(i+1)+'.º '+stage})));
  const words=['primero','segundo','tercero','cuarto','quinto','sexto'];
  const choice={view:'subject',stage:'',course:'',group:'',subject:'',period:'',reference:'',metric:'fail'};
  const metricNames={mean:'Nota media',fail:'% de insuficientes',change:'Variación de insuficientes'};
  const isRate=metric=>metric!=='mean';
  const failRate=stats=>stats.n?100*stats.fail/stats.n:null;
  const metricValue=(stats,previous,metric)=>metric==='mean'?stats.mean:metric==='fail'?failRate(stats):stats.n&&previous.n?failRate(stats)-failRate(previous):null;
  const format=(value,metric)=>value==null?'—':(metric==='change'&&value>0?'+':'')+fmt.format(value)+(metric==='change'?' pp':isRate(metric)?' %':'');
  const stageOf=course=>{
    const name=key(course);
    if(/\bprim(?:aria)?\b/.test(name))return 'Primaria';
    if(/\b(?:eso|secundaria)\b/.test(name))return 'ESO';
    if(/\b(?:bac|bachillerato|bach)\b/.test(name))return 'Bachillerato';
    return 'Otros';
  };
  function canonicalCourse(course) {
    const name=key(course), stage=stageOf(course);
    const number=Number(name.match(/^([1-6])/)?.[1]) || words.findIndex(word=>name.startsWith(word))+1;
    return planned.find(item=>item.stage===stage && item.course.startsWith(number+'.'))?.course || course;
  }
  function listOptions(parent,label,options,value,onChange) {
    const wrapper=element('label',label);
    const select=element('select');
    for(const [id,name] of options)select.append(new Option(name,id));
    if(options.some(([id])=>id===value))select.value=value;
    select.onchange=()=>onChange(select.value);
    wrapper.append(select);parent.append(wrapper);
    return select.value;
  }
  const forPeriod=(records,period)=>records.filter(record=>record.period===period);
  const itemStats=(records,subject)=>statistics(gradesOf(records,subject));
  const courseKeys=records=>distinct(records.map(record=>record.course+' · '+record.group));
  function coverage(records,current) {
    const expected=courseKeys(records), present=new Set(courseKeys(current));
    return {expected:expected.length,loaded:present.size,missing:expected.filter(item=>!present.has(item))};
  }
  function formatCoverage(value) {
    return value.loaded+' de '+value.expected+' grupos con archivo en esta evaluación, entre los conocidos en el histórico del año.';
  }
  function issuedStats(records) {
    let evaluated=0,passed=0,failed=0,three=0;
    for(const record of records)for(const student of record.students){
      const stats=statistics(Object.values(student.grades));
      if(!stats.n)continue;
      evaluated++;
      if(!stats.fail)passed++;
      if(stats.fail)failed++;
      if(stats.fail>=3)three++;
    }
    return {evaluated,passed,failed,three};
  }
  function statsTile(parent,label,value) {
    const tile=element('div',undefined,'stat');tile.append(element('strong',value),element('span',label));parent.append(tile);
  }
  function mainCoverage(parent,loaded,reference) {
    const block=element('details',undefined,'dop-coverage');
    block.append(element('summary','Cobertura de las evaluaciones'));
    for(const [period,data] of [[choice.period,loaded],[choice.reference,reference]]) {
      if(!period)continue;
      block.append(element('p',labels[period]+' · '+formatCoverage(data)));
      if(data.missing.length)block.append(element('p','Pendientes: '+data.missing.join(', ')+'.','muted'));
    }
    parent.append(block);
  }
  const statRow=(label,stats)=>[label,fmtValue(stats.mean),format(failRate(stats),'fail'),stats.n||'—'];
  function lineReading(subject,scopes) {
    const comparable=scopes.filter(([,current,reference])=>current.n&&reference.n);
    if(!comparable.length)return ['Faltan notas comparables entre las evaluaciones seleccionadas.'];
    const weakest=comparable.slice().sort((a,b)=>failRate(b[1])-failRate(a[1]))[0];
    const change=failRate(weakest[1])-failRate(weakest[2]);
    const prefix=subject?subject+' · ':'';
    return [
      prefix+weakest[0]+' tiene el mayor porcentaje de insuficientes entre los ámbitos comparables ('+format(failRate(weakest[1]),'fail')+').',
      (change>0?'Sube ':change<0?'Baja ':'Se mantiene en ') +(change===0?format(failRate(weakest[1]),'fail') : fmt.format(Math.abs(change))+' puntos porcentuales')+' frente a '+labels[choice.reference]+'.',
      weakest[1].fail?'Revisa el desglose de ese ámbito y el número de notas válidas antes de decidir una actuación.':'Mantén el seguimiento en la próxima evaluación.'
    ];
  }
  function tint(cell,value,metric) {
    if(value==null || metric==='change'&&value===0)return;
    const ratio=metric==='mean'?value/10:Math.abs(value)/100;
    const positive=metric==='mean'||(metric==='change'&&value<0);
    cell.style.backgroundColor=(positive?'rgba(198,140,10,':'rgba(143,18,44,')+(0.06+0.27*ratio)+')';
  }
  function mapView(parent,scope,current,previous,rerender,settings=choice,openDetail) {
    const offered=new Set(scope.flatMap(record=>record.subjects));
    const subjects=settings.subject?[settings.subject]:distinct([...offered]);
    const columns=settings.course?[settings.course]:[
      ...planned.filter(item=>!settings.stage||item.stage===settings.stage).map(item=>item.course),
      ...distinct(scope.map(record=>record.course)).filter(course=>!planned.some(item=>item.course===course))
    ];
    const groups=columns.map(course=>({
      label:course,known:scope.filter(record=>record.course===course),current:current.filter(record=>record.course===course),
      previous:previous.filter(record=>record.course===course)
    }));
    groups.unshift({label:settings.course||settings.stage?'Total de la selección':'Todo el centro',known:scope,current,previous});
    const grid=element('table',undefined,'grade-matrix dop-map');
    const thead=element('thead'), tr=element('tr');
    for(const title of ['Materia',...groups.map(group=>group.label)])tr.append(element('th',title));
    thead.append(tr);
    const body=element('tbody');
    const candidates=[];
    const pdfRows=[];
    for(const subject of subjects){
      const row=element('tr'),name=element('th',subject);name.scope='row';row.append(name);
      const pdfRow=[subject];
      for(const group of groups){
        const now=itemStats(group.current,subject),then=itemStats(group.previous,subject);
        const value=metricValue(now,then,settings.metric);
        const offeredHere=group.known.some(record=>record.subjects.includes(subject));
        const status=!group.current.length?'Sin archivos':!offeredHere?'Sin oferta registrada':!now.n?'Sin notas':!then.n&&settings.metric==='change'?'Sin comparación':'';
        const cell=element('td');
        if(value==null)cell.append(element('span',status,'muted'));
        else {
          const button=element('button',format(value,settings.metric),'dop-cell');
          button.title=group.label+' · '+subject+' · '+now.n+' notas válidas';
          button.onclick=()=>{
            const filters={view:'subject',subject,period:settings.period,stage:settings.stage,course:settings.course,group:settings.group};
            if(groups[0]!==group){filters.course=group.label;filters.stage=stageOf(group.label);}
            if(openDetail)openDetail(filters);
            else{Object.assign(settings,filters);rerender();}
          };
          cell.append(button,element('small',now.n+' notas','muted'));
          tint(cell,value,settings.metric);
          if(groups[0]!==group)candidates.push({subject,course:group.label,value,n:now.n});
        }
        row.append(cell);
        pdfRow.push(value==null?status:format(value,settings.metric)+' · '+now.n+' notas');
      }
      body.append(row);
      pdfRows.push(pdfRow);
    }
    grid.append(thead,body);
    const wrap=element('div',undefined,'scroll matrix-scroll');wrap.tabIndex=0;wrap.setAttribute('aria-label','Mapa de resultados por materia y curso');wrap.append(grid);parent.append(wrap);
    const notes=[];
    if(candidates.length){
      const item=candidates.sort((a,b)=>settings.metric==='mean'?a.value-b.value:b.value-a.value)[0];
      const label={mean:'Media más baja',fail:'Mayor porcentaje de insuficientes',change:'Mayor variación del porcentaje de insuficientes'}[settings.metric];
      notes.push(label+': '+item.subject+' · '+item.course+' · '+format(item.value,settings.metric)+' ('+item.n+' notas válidas).');
      notes.push('Abre el resultado para ver sus evaluaciones y comprobar qué grupos aportaron datos.');
    }
    return {headers:['Materia',...groups.map(group=>group.label)],rows:pdfRows,notes};
  }
  function breakdown(scope) {
    if(choice.group)return [[choice.course+' · Grupo '+choice.group,scope]];
    if(choice.course)return [['Total de '+choice.course,scope],...distinct(scope.map(record=>record.group)).map(group=>['Grupo '+group,scope.filter(record=>record.group===group)])];
    if(choice.stage)return [['Total de '+choice.stage,scope],...distinct(scope.map(record=>record.course)).map(course=>[course,scope.filter(record=>record.course===course)])];
    return [['Todo el centro',scope],...stages.map(stage=>[stage,scope.filter(record=>stageOf(record.course)===stage)])];
  }
  function subjectView(parent,scope) {
    const sections=breakdown(scope).filter(([,records])=>records.length);
    const chart=element('div',undefined,'dop-evolution');
    const series=sections.map(([label,records])=>({label,points:periods.map(period=>itemStats(forPeriod(records,period),choice.subject))}));
    gradesCharts.line(chart,'Evolución de '+(choice.subject||'todas las materias'),series);
    parent.append(chart);
    const headers=['Ámbito','Evaluación','Media','% IN','Notas válidas'];
    const rows=series.flatMap(({label,points})=>points.map((stats,i)=>[label,labels[periods[i]],...statRow('',stats).slice(1)]));
    const scopes=sections.slice(sections.length>1?1:0).map(([label,records])=>[label,itemStats(forPeriod(records,choice.period),choice.subject),itemStats(forPeriod(records,choice.reference),choice.subject)]);
    return {headers,rows,notes:lineReading(choice.subject,scopes),series};
  }
  function groupsView(parent,scope) {
    const groups=breakdown(scope);
    const headers=['Ámbito','Materia','Media','% IN','Notas','Media de referencia','% IN de referencia','Variación de IN'];
    const rows=[];
    for(const [label,records] of groups) {
      const subjects=choice.subject?[choice.subject]:['',...distinct(records.flatMap(record=>record.subjects))];
      for(const subject of subjects){
        const now=itemStats(forPeriod(records,choice.period),subject);
        const then=itemStats(forPeriod(records,choice.reference),subject);
        const delta=metricValue(now,then,'change');
        rows.push([label,subject||'Todas',fmtValue(now.mean),format(failRate(now),'fail'),String(now.n||'—'),fmtValue(then.mean),format(failRate(then),'fail'),format(delta,'change')]);
      }
    }
    table(parent,'Comparación de ámbitos y materias',headers,rows);
    const scopes=groups.slice(groups.length>1?1:0).map(([label,records])=>[label,itemStats(forPeriod(records,choice.period),choice.subject),itemStats(forPeriod(records,choice.reference),choice.subject)]);
    return {headers,rows,notes:lineReading(choice.subject,scopes)};
  }
  function exportPdf(report) {
    const doc=new jspdf.jsPDF({orientation:'landscape'});
    let y=15;
    function text(value,size=9,bold=false) {
      doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size);
      for(const line of doc.splitTextToSize(String(value),265)){
        if(y>193){doc.addPage();y=15;}
        doc.text(line,15,y);y+=size*.41+1;
      }
    }
    text('DOP · '+report.title,17,true);
    text(report.context);
    text(report.coverage);
    if(report.stats.n){
      const {stats}=report;
      text('Media '+fmtValue(stats.mean)+' · '+format(failRate(stats),'fail')+' de insuficientes · '+stats.n+' calificaciones válidas',10,true);
      doc.setFillColor('#c68c0a');doc.rect(15,y,175*stats.rate/100,3,'F');
      doc.setFillColor('#12355b');doc.rect(15+175*stats.rate/100,y,175*(100-stats.rate)/100,3,'F');
      y+=8;
    }
    if(report.series?.length){
      y+=5;
      const baseline=y+43;
      const x=i=>38+i*66;
      const lineY=value=>baseline-value*3.7;
      const colors=['#12355b','#9b6800','#76506f','#a74616','#584843'];
      doc.setFontSize(8);
      for(const tick of [0,5,10]){
        doc.setDrawColor('#c7d3df');doc.line(30,lineY(tick),250,lineY(tick));
        doc.text(String(tick),20,lineY(tick)+1);
      }
      periods.forEach((period,i)=>doc.text(labels[period],x(i),baseline+6,{align:'center'}));
      report.series.forEach(({points},index)=>{
        const color=colors[index%colors.length];
        doc.setDrawColor(color);doc.setFillColor(color);
        points.forEach(({mean},i)=>{
          if(mean===null)return;
          if(points[i-1]?.mean!=null)doc.line(x(i-1),lineY(points[i-1].mean),x(i),lineY(mean));
          doc.circle(x(i),lineY(mean),1.2,'F');
        });
      });
      y=baseline+13;
      report.series.forEach(({label},index)=>{
        doc.setTextColor(colors[index%colors.length]);text(label,8);
      });
      doc.setTextColor('#16212c');
    }
    for(const note of report.notes)text(note);
    const {headers,rows}=report;
    for(let start=1;start<headers.length;start+=5) {
      const indexes=[0,...headers.slice(start,start+5).map((_,index)=>start+index)];
      const widths=[55,...indexes.slice(1).map(()=>210/(indexes.length-1))];
      function row(values,header=false) {
        doc.setFont('helvetica',header?'bold':'normal');doc.setFontSize(8);
        const lines=indexes.map((index,i)=>doc.splitTextToSize(String(values[index]??'—'),widths[i]-4));
        const height=4+Math.max(...lines.map(cell=>cell.length))*3.6;
        if(y+height>196){doc.addPage();y=15;if(!header)row(headers,true);}
        if(header){doc.setFillColor('#e3ecf4');doc.rect(15,y-3,265,height,'F');}
        let x=15;
        lines.forEach((cell,index)=>{doc.text(cell,x+2,y,{lineHeightFactor:1.15});x+=widths[index];});
        doc.setDrawColor('#c7d3df');doc.line(15,y+height-3,280,y+height-3);
        y+=height;
      }
      y+=8;row(headers,true);
      for(const item of rows)row(item);
    }
    doc.save('dop-resultados.pdf');
  }
  const transitions=[[1,2],[5,6],[7,8],[9,10],[10,11]].map(pair=>pair.map(index=>planned[index].course));
  const comparisonTypes={
    levels:'Entre niveles, mismo año',
    cohort:'Misma promoción, dos años',
    annual:'Mismo nivel, distintos años'
  };
  const historyChoice={type:'levels',transition:1,course:'',group:'',paired:false};
  const shiftYear=(year,offset)=>{
    const start=Number(year.slice(0,4))+offset;
    return start+'–'+String(start+1).slice(-2);
  };
  const normalizedStudentName=name=>key(name).replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  function uniqueStudents(records) {
    const byName=new Map();
    for(const record of records)for(const student of record.students){
      const name=normalizedStudentName(student.name);
      if(name)byName.set(name,byName.has(name)?null:student);
    }
    return byName;
  }
  function historyView(parent,records,year,rerender) {
    const controls=element('div',undefined,'filters');
    const update=(field,value)=>{
      historyChoice[field]=value;
      if(['type','transition','course'].includes(field))historyChoice.group='';
      rerender();
    };
    const select=(label,options,value,onchange)=>listOptions(controls,label,options,value,onchange);
    const type=historyChoice.type;
    select('Comparación',Object.entries(comparisonTypes),type,value=>update('type',value));
    const annual=type==='annual',cohort=type==='cohort';
    if(annual){
      const courseOptions=planned.map(({course})=>[course,course]);
      historyChoice.course=select('Nivel',courseOptions,historyChoice.course||transitions[historyChoice.transition][1],value=>update('course',value));
    }
    const [leftCourse,rightCourse]=annual?[historyChoice.course,historyChoice.course]:transitions[historyChoice.transition];
    const leftYear=annual?shiftYear(year,-1):year, rightYear=cohort?shiftYear(year,1):year;
    const scopes=[[leftCourse,leftYear],[rightCourse,rightYear]];
    const all=scopes.map(([course,academicYear])=>records.filter(record=>record.course===course&&record.year===academicYear));
    const termOptions=periods.map(period=>[period,labels[period]]);
    choice.period=select('Evaluación',termOptions,choice.period||'FINAL',value=>{choice.period=value;rerender();});
    const groups=distinct(all.flatMap(side=>side.map(record=>record.group)));
    historyChoice.group=select('Grupo',['',...groups].map(group=>[group,group?'Grupo '+group:'Todos los grupos']),historyChoice.group,value=>update('group',value));
    const scoped=all.map(side=>side.filter(record=>!historyChoice.group||record.group===historyChoice.group));
    const sides=scoped.map(side=>forPeriod(side,choice.period));
    const subjects=distinct(sides.flatMap(side=>side.flatMap(record=>record.subjects)));
    const offered=distinct(scoped.flatMap(side=>side.flatMap(record=>record.subjects)));
    const selected=select('Materia',['',...distinct([...offered,...(choice.subject?[choice.subject]:[])])].map(subject=>[subject,subject||'Todas las materias']),choice.subject,value=>{choice.subject=value;rerender();});
    if(cohort){
      const label=element('label','Alumnado');
      const input=element('select');
      input.append(new Option('Toda la promoción','all'),new Option('Presente en ambos años','paired'));
      input.value=historyChoice.paired?'paired':'all';
      input.onchange=()=>update('paired',input.value==='paired');
      label.append(input);controls.append(label);
    }
    parent.append(controls);
    if(!annual){
      const buttons=element('div',undefined,'filters matrix-tabs');
      buttons.setAttribute('role','group');
      buttons.setAttribute('aria-label','Transiciones');
      transitions.forEach(([from,to],index)=>{
        const button=element('button',from+' a '+to);
        button.type='button';
        button.setAttribute('aria-pressed',String(index===historyChoice.transition));
        if(index===historyChoice.transition)button.classList.add('primary');
        button.onclick=()=>update('transition',index);
        buttons.append(button);
      });
      parent.append(buttons);
    }
    const headings=scopes.map(([course,academicYear])=>course+' · '+academicYear);
    const context=headings.join(' frente a ')+' · '+labels[choice.period]+(historyChoice.group?' · Grupo '+historyChoice.group:'');
    const coverageNotes=sides.map((side,index)=>headings[index]+'. '+(side.length?formatCoverage(coverage(scoped[index],side)):'Falta el archivo de '+labels[choice.period]+' para esta selección.'));
    parent.append(element('h3',context),...coverageNotes.map(note=>element('p',note,'muted')));
    const students=cohort?sides.map(uniqueStudents):[];
    const pairs=cohort?[...students[0]].filter(([name,student])=>student&&students[1].get(name)).map(([name,student])=>[student,students[1].get(name)]):[];
    const paired=cohort&&historyChoice.paired;
    if(cohort&&sides.every(side=>side.length)){
      parent.append(element('p',pairs.length+' coincidencias únicas por nombre completo. Las coincidencias ambiguas quedan fuera del seguimiento individual.','muted'));
    }
    const displaySubjects=selected?[selected]:subjects;
    const results=displaySubjects.map(subject=>{
      const validPairs=pairs.filter(pair=>pair.every(student=>Number.isFinite(student.grades[subject])));
      const stats=paired?[0,1].map(index=>statistics(validPairs.map(pair=>pair[index].grades[subject]))):sides.map(side=>itemStats(side,subject));
      const [before,after]=stats;
      const delta=before.n&&after.n?after.mean-before.mean:null;
      return {subject,stats,delta,validPairs};
    });
    if(!results.length){parent.append(element('p','Las materias aparecerán al importar notas de esta evaluación.'));return;}
    const signed=(number,suffix='')=>number===null?'—':(number>0?'+':'')+fmtValue(number)+suffix;
    const headers=['Materia','Media inicial','Media posterior','Diferencia','Suspensos iniciales','Suspensos posteriores','Cambio de suspensos'];
    const failSummary=stats=>stats.n?stats.fail+'/'+stats.n+' ('+format(failRate(stats),'fail')+')':'—';
    function status(subject,index) {
      if(!sides[index].length)return 'Archivo pendiente';
      if(!sides[index].some(record=>record.subjects.includes(subject)))return 'Sin oferta registrada';
      return paired?'Sin pares con nota':'Sin notas válidas';
    }
    const rows=results.map(({subject,stats:[before,after],delta})=>[
      subject,before.n?fmtValue(before.mean):status(subject,0),after.n?fmtValue(after.mean):status(subject,1),signed(delta),
      failSummary(before),failSummary(after),signed(delta===null?null:failRate(after)-failRate(before),' pp')
    ]);
    const chart=element('div',undefined,'dop-history-chart');
    chart.append(element('h3','Medias por materia (0–10)'));
    for(const {subject,stats} of results){
      const figure=element('div',undefined,'dop-history-subject');
      figure.append(element('strong',subject));
      stats.forEach(({mean,n},index)=>{
        const line=element('div',undefined,'dop-history-line');
        line.append(element('span',headings[index]));
        const track=element('div',undefined,'dop-history-track');
        track.setAttribute('aria-hidden','true');
        const bar=element('div',undefined,'dop-history-bar');
        bar.dataset.series=String(index);
        bar.style.width=(n?mean*10:0)+'%';
        track.append(bar);
        line.append(track,element('span',n?fmtValue(mean):status(subject,index)));
        figure.append(line);
      });
      chart.append(figure);
    }
    parent.append(chart);
    table(parent,'Detalle por materia',headers,rows);
    const compared=results.filter(item=>item.delta!==null);
    const notes=[];
    if(compared.length){
      for(const [label,getValue,suffix] of [
        ['Mayor subida de media',item=>item.delta,' puntos'],
        ['Mayor aumento de suspensos',({stats:[before,after]})=>failRate(after)-failRate(before),' pp']
      ]){
        const ranked=compared.map(item=>({subject:item.subject,value:getValue(item)})).sort((a,b)=>b.value-a.value);
        if(ranked[0].value>=0.005)notes.push(label+' en '+ranked[0].subject+' ('+signed(ranked[0].value,suffix)+').');
      }
      const lowest=compared.slice().sort((a,b)=>a.delta-b.delta)[0];
      if(lowest.delta<=-0.005)notes.push('Mayor descenso de media en '+lowest.subject+' ('+signed(lowest.delta,' puntos')+').');
      if(!notes.length)notes.push('Las materias comparables mantienen su media y no aumentan el porcentaje de suspensos.');
    }else notes.push('Aún faltan notas comparables para calcular diferencias.');
    if(type==='cohort'&&!paired)notes.push('La vista de toda la promoción incluye las incorporaciones y salidas de alumnado de cada año.');
    if(selected===''||key(selected).includes('taller')){
      for(const [index,side] of sides.entries()){
        if(!side.some(record=>record.subjects.some(subject=>key(subject).includes('taller de refuerzo'))))continue;
        const options=['Deutsch','Français','Taller de refuerzo'];
        const counts=options.map(subject=>subject+' '+itemStats(side,subject).n);
        notes.push(headings[index]+' · Calificaciones de segunda lengua y refuerzo: '+counts.join(', ')+'.');
      }
    }
    parent.append(element('h3','Lectura de resultados'),...notes.map(note=>element('p',note)));
    if(cohort&&pairs.length){
      const followup=element('details');
      followup.append(element('summary','Seguimiento del alumnado presente en ambos años'));
      const followupRows=[];
      for(const {subject,validPairs} of results)for(const [before,after] of validPairs){
        const first=before.grades[subject],last=after.grades[subject];
        if(first>=5&&last>=5)continue;
        const outcome=first>=5?'Pasa a insuficiente':last>=5?'Se recupera':'Mantiene insuficiente';
        followupRows.push([before.name,subject,fmtValue(first),fmtValue(last),outcome]);
      }
      if(followupRows.length)table(followup,'Cambios respecto al aprobado',['Alumno/a','Materia','Inicial','Posterior','Resultado'],followupRows);
      else followup.append(element('p','Sin suspensos en las notas emparejadas de esta selección.'));
      if(sides[1].some(record=>record.subjects.includes('Taller de refuerzo'))){
        const support=pairs.filter(([,after])=>Number.isFinite(after.grades['Taller de refuerzo']));
        const progress=support.map(([before,after])=>[
          before.name,['Deutsch','Français'].filter(subject=>Number.isFinite(before.grades[subject])).join(' / ')||'Sin nota registrada',
          ...['Lengua Castellana y Literatura','Valencià','Matemáticas'].map(subject=>[before,after].map(student=>fmtValue(student.grades[subject]??null)).join(' → '))
        ]);
        if(progress.length)table(followup,'Seguimiento del Taller de refuerzo',['Alumno/a','Segunda lengua anterior','Lengua','Valencià','Matemáticas'],progress);
      }
      parent.append(followup);
    }
    const button=element('button','Descargar PDF de la selección','primary');
    button.onclick=()=>run(()=>exportPdf({title:comparisonTypes[type],context,coverage:coverageNotes.join(' '),stats:{n:0},notes,headers,rows}));
    parent.append(button);
  }
  const alarmKinds={student:'Alumno',group:'Grupo',level:'Nivel',stage:'Etapa',center:'Centro',transition:'Transición'};
  const alarmFilters={kind:'',stage:'',course:'',group:'',subject:'',student:''};
  const latestPeriod=records=>periods.filter(period=>forPeriod(records,period).length).at(-1);
  const previousPeriod=period=>periods[periods.indexOf(period)-1];
  const failedSubjects=student=>Object.keys(student.grades).filter(subject=>validGrade(student.grades[subject])&&student.grades[subject]<5);
  const critical=stats=>stats.n>=10&&stats.fail>=4&&stats.fail*100>=40*stats.n;
  const worsening=(now,then)=>now.n>=10&&then.n>=10&&now.fail*100>=30*now.n&&
    100*(now.fail*then.n-then.fail*now.n)>=15*now.n*then.n;
  const alarmRate=stats=>stats.fail+' de '+stats.n+' ('+format(failRate(stats),'fail')+')';
  const byGroup=(a,b)=>key(a.group)===key(b.group);
  const withNotes=(record,subject)=>record.students.some(student=>validGrade(student.grades[subject]));
  function collectAlarms(history,year) {
    const records=history.filter(record=>record.year===year);
    const alerts=[];
    for(const course of distinct(records.map(record=>record.course))){
      const level=records.filter(record=>record.course===course);
      const stage=stageOf(course);
      const groups=distinct(level.map(record=>record.group));
      const scopes=groups.map(group=>({group,records:level.filter(record=>record.group===group)}));
      if(groups.length>1)scopes.push({group:'',records:level});
      for(const {group,records:scope} of scopes){
        const period=latestPeriod(scope);
        const current=forPeriod(scope,period);
        const earlier=forPeriod(scope,previousPeriod(period));
        const kind=group?'group':'level';
        const base={kind,course,stage,group,period};
        const missing=coverage(scope,current).missing;
        const annual=history.filter(record=>record.year===shiftYear(year,-1)&&record.course===course&&record.period===period&&(!group||record.group===group));
        for(const subject of distinct(current.flatMap(record=>record.subjects))){
          const now=itemStats(current,subject), then=itemStats(earlier,subject);
          const reasons=[];
          if(critical(now))reasons.push('Muchos suspensos: '+alarmRate(now)+'.');
          const matchesCoverage=reference=>{
            const active=current.filter(record=>withNotes(record,subject));
            const prior=reference.filter(record=>withNotes(record,subject));
            return active.length===prior.length&&active.every(record=>prior.some(other=>byGroup(record,other)));
          };
          const sameCoverage=matchesCoverage(earlier);
          if(sameCoverage&&worsening(now,then))reasons.push('Sube de '+alarmRate(then)+' a '+alarmRate(now)+' desde '+labels[previousPeriod(period)]+'.');
          const lastYear=itemStats(annual,subject);
          if(matchesCoverage(annual)&&worsening(now,lastYear))reasons.push('Respecto al año anterior, sube de '+alarmRate(lastYear)+' a '+alarmRate(now)+'.');
          const improving=sameCoverage&&critical(then)&&now.n>=10&&failRate(now)<failRate(then);
          const resolved=!reasons.length&&improving;
          if(resolved)reasons.push('Baja de '+alarmRate(then)+' a '+alarmRate(now)+' y sale del umbral de alarma.');
          if(reasons.length)alerts.push({...base,subjects:[subject],reasons,missing,status:improving?'Mejora':critical(then)&&sameCoverage?'Persiste':'Nueva',inactive:resolved});
        }
        if(!group)continue;
        const previous=uniqueStudents(earlier);
        const currentStudents=uniqueStudents(current);
        for(const record of current)for(const student of record.students){
          const name=normalizedStudentName(student.name);
          const old=currentStudents.get(name)?previous.get(name):null;
          const failed=failedSubjects(student);
          const persistent=old?failed.filter(subject=>old.grades[subject]<5):[];
          const falls=old?failed.filter(subject=>old.grades[subject]>=5&&old.grades[subject]-student.grades[subject]>=2):[];
          const reasons=[];
          const subjects=new Set();
          if(failed.length>=3){reasons.push(failed.length+' suspensos: '+failed.join(', ')+'.');failed.forEach(subject=>subjects.add(subject));}
          if(persistent.length>=2){reasons.push('Repite suspenso en '+persistent.join(', ')+'.');persistent.forEach(subject=>subjects.add(subject));}
          if(falls.length>=2){
            reasons.push('Pasa a suspenso en '+falls.map(subject=>subject+' ('+fmtValue(old.grades[subject])+' → '+fmtValue(student.grades[subject])+')').join(', ')+'.');
            falls.forEach(subject=>subjects.add(subject));
          }
          const comparableFailures=old?failedSubjects(old).filter(subject=>validGrade(student.grades[subject])):[];
          const improved=!reasons.length&&comparableFailures.length>=3&&failed.length<3;
          if(improved){reasons.push('Baja de '+comparableFailures.length+' a '+failed.length+' suspensos y sale del umbral de alarma.');comparableFailures.forEach(subject=>subjects.add(subject));}
          if(reasons.length&&validGrade(student.grades['Taller de refuerzo'])){
            const core=failed.filter(subject=>['Lengua Castellana y Literatura','Valencià','Matemáticas'].includes(subject));
            reasons.push('Cursa Taller de refuerzo.'+(core.length?' Revisar el apoyo en '+core.join(', ')+'.':''));
          }
          if(reasons.length)alerts.push({...base,kind:'student',record,student:student.name,subjects:[...subjects],reasons,status:improved?'Mejora':persistent.length>=2||comparableFailures.length>=3?'Persiste':'Nueva',inactive:improved});
        }
      }
    }
    const groupAlerts=alerts.filter(item=>item.kind==='group'&&!item.inactive);
    for(const subject of distinct(groupAlerts.flatMap(item=>item.subjects))){
      for(const period of periods){
        const related=groupAlerts.filter(item=>item.period===period&&item.subjects.includes(subject));
        const affectedStages=distinct(related.map(item=>item.stage));
        const addSummary=(kind,stage,children)=>{
          const known=stage?records.filter(record=>stageOf(record.course)===stage):records;
          alerts.push({kind,stage,period,subjects:[subject],children,missing:coverage(known,forPeriod(known,period)).missing,
            status:children.every(item=>item.status==='Persiste')?'Persiste':children.every(item=>item.status==='Mejora')?'Mejora':'Nueva',
            reasons:[children.length+' grupos en alerta: '+children.map(item=>item.course+' '+item.group).join(', ')+'.']});
        };
        for(const stage of affectedStages){
          const children=related.filter(item=>item.stage===stage);
          if(children.length>=2)addSummary('stage',stage,children);
        }
        if(affectedStages.length>=2)addSummary('center','',related);
      }
    }
    for(const [index,[from,to]] of transitions.entries()){
      const before=history.filter(record=>record.year===shiftYear(year,-1)&&record.course===from);
      const after=records.filter(record=>record.course===to);
      const period=latestPeriod(after);
      if(!period)continue;
      const first=forPeriod(before,period),second=forPeriod(after,period);
      const left=uniqueStudents(first),right=uniqueStudents(second);
      const pairs=[...left].filter(([name,student])=>student&&right.get(name)).map(([name,student])=>[student,right.get(name)]);
      const missing=[...coverage(before,first).missing,...coverage(after,second).missing];
      for(const subject of distinct(second.flatMap(record=>record.subjects))){
        const comparable=pairs.filter(pair=>pair.every(student=>validGrade(student.grades[subject])));
        const fallen=comparable.filter(([a,b])=>a.grades[subject]>=5&&b.grades[subject]<5);
        if(comparable.length>=10&&fallen.length>=4&&4*fallen.length>=comparable.length){
          alerts.push({kind:'transition',course:to,from,stage:stageOf(to),period,subjects:[subject],status:'Nueva',transition:index,missing,
            reasons:[fallen.length+' de '+comparable.length+' ('+format(100*fallen.length/comparable.length,'fail')+') pasan de aprobado a suspenso.']});
        }
      }
    }
    return alerts;
  }
  function alarmView(parent,alerts,records,year,rerender,openStudent,historyForAlarms) {
    parent.append(element('h3','Alarmas rojas'),element('p','Prioridades calculadas con la última evaluación disponible de cada grupo o nivel. Selecciona el año académico arriba.','muted'));
    const controls=element('div',undefined,'filters');
    const filter=(name,label,items,allLabel)=>{
      alarmFilters[name]=listOptions(controls,label,[['',allLabel],...items],alarmFilters[name],value=>{
        alarmFilters[name]=value;
        if(name==='stage'){alarmFilters.course='';alarmFilters.group='';}
        if(name==='course')alarmFilters.group='';
        rerender();
      });
    };
    const options=items=>distinct(items.filter(Boolean)).map(item=>[item,item]);
    filter('kind','Tipo',Object.entries(alarmKinds),'Todos los tipos');
    filter('stage','Etapa',options(records.map(record=>stageOf(record.course))),'Todas las etapas');
    const inStage=records.filter(record=>!alarmFilters.stage||stageOf(record.course)===alarmFilters.stage);
    filter('course','Nivel',options(inStage.map(record=>record.course)),'Todos los niveles');
    const inCourse=inStage.filter(record=>!alarmFilters.course||record.course===alarmFilters.course);
    filter('group','Grupo',options(inCourse.map(record=>record.group)),'Todos los grupos');
    filter('subject','Materia',options(alerts.flatMap(item=>item.subjects)),'Todas las materias');
    filter('student','Alumno/a',options(alerts.map(item=>item.student)),'Todo el alumnado');
    parent.append(controls);
    const matches=(item)=>{
      const scope=item.children||[item];
      return (!alarmFilters.kind||item.kind===alarmFilters.kind)&&(!alarmFilters.subject||item.subjects.includes(alarmFilters.subject))&&
        (!alarmFilters.student||item.student===alarmFilters.student)&&scope.some(part=>
          (!alarmFilters.stage||part.stage===alarmFilters.stage)&&(!alarmFilters.course||part.course===alarmFilters.course||part.from===alarmFilters.course)&&
          (!alarmFilters.group||!part.group||part.group===alarmFilters.group));
    };
    const openDetail=item=>{
      if(item.student){
        const finals=recordPupils(forPeriod(historyForAlarms,'FINAL')).filter(entry=>entry.record.year===year&&entry.record.course===item.course&&entry.record.group===item.group&&entry.student.name===item.student);
        if(finals.length===1){followupChoice.student=finals[0].id;choice.view='pupils';rerender();}
        else openStudent(item.record,item.student);
        return;
      }
      choice.period=item.period;
      choice.subject=item.subjects[0];
      if(item.kind==='transition'){
        historyChoice.type='cohort';historyChoice.transition=item.transition;historyChoice.paired=true;historyChoice.group='';
        $('year').value=shiftYear(year,-1);
        choice.view='history';refreshFilters();return;
      }
      choice.stage=item.stage;choice.course=item.course||'';choice.group=item.group||'';
      choice.view='subject';rerender();
    };
    const selected=alerts.filter(matches);
    const grouped=new Set(selected.filter(item=>!item.inactive).flatMap(item=>item.children||[]));
    const summarized=selected.filter(item=>!item.inactive&&!grouped.has(item)&&!(item.kind==='stage'&&!alarmFilters.stage&&selected.some(parent=>parent.kind==='center'&&parent.period===item.period&&parent.subjects[0]===item.subjects[0])));
    const list=element('ul',undefined,'dop-alarms');
    function addItem(container,item) {
      const line=element('li',undefined,'dop-alarm');
      const titles=[alarmKinds[item.kind],item.student||item.subjects[0],item.from?item.from+' a '+item.course:item.course||item.stage,
        item.group?'Grupo '+item.group:'',labels[item.period]].filter(Boolean);
      line.append(element('strong',titles.join(' · ')),element('span',item.status+(item.missing?.length?' · Provisional':''),'dop-alarm-status'),
        element('p',item.reasons.join(' ')));
      if(item.missing?.length)line.append(element('p','Grupos pendientes: '+item.missing.join(', ')+'.','muted'));
      if(item.children){
        const childList=element('ul',undefined,'dop-alarms');
        const details=element('details');
        details.append(element('summary','Ver grupos afectados'),childList);
        for(const child of item.children)addItem(childList,child);
        line.append(details);
      }else{
        const button=element('button',item.student?'Ver evolución':item.kind==='transition'?'Ver promoción':'Ver materia');
        button.type='button';button.onclick=()=>openDetail(item);line.append(button);
      }
      container.append(line);
    }
    for(const item of summarized)addItem(list,item);
    parent.append(summarized.length?list:element('p','No hay alarmas rojas activas para esta selección.'));
    const improving=selected.filter(item=>item.inactive);
    if(improving.length){
      const details=element('details'), resolved=element('ul',undefined,'dop-alarms');
      details.append(element('summary','Mejoras recientes ('+improving.length+')'),resolved);
      for(const item of improving)addItem(resolved,item);
      parent.append(details);
    }
  }
  const meanChoice={period:'all',group:'AB',scope:'courses'};
  const meanPeriods={'1EV':'1.º trimestre','2EV':'2.º trimestre','3EV':'3.º trimestre',FINAL:'Final'};
  const meanColors={'1EV':'#256895','2EV':'#42704a','3EV':'#875400',FINAL:'#12355b'};
  const meanGroups={A:'Grupo A',B:'Grupo B',AB:'Grupos A + B'};
  const meanScopes={courses:'Por curso',stages:'Por etapa',center:'Todo el centro'};
  const shortCourse=course=>course.replace('Primaria','Prim.').replace('Bachillerato','Bach.');
  function meanRows(records,group,scope,selected) {
    const letters=group==='AB'?['A','B']:[group];
    const filtered=records.filter(record=>letters.includes(record.group.trim().toUpperCase()));
    const units=scope==='courses'?planned.map(({course})=>[course,course]):scope==='stages'?stages.map(stage=>[stage,stage]):[['Todo el centro','']];
    return units.map(([name,id])=>{
      const unit=filtered.filter(record=>scope==='courses'?record.course===id:scope==='stages'?stageOf(record.course)===id:stageOf(record.course)!=='Otros');
      const cells=selected.map(period=>{
        const included=forPeriod(unit,period);
        const stats=itemStats(included,'');
        const loaded=distinct(included.filter(record=>itemStats([record],'').n).map(record=>record.group.trim().toUpperCase()));
        const known=coverage(unit,included);
        return {stats,loaded,partial:stats.n>0&&(loaded.length<letters.length||known.missing.length>0)};
      });
      return {name,cells};
    });
  }
  function meanCanvas(width,height) {
    const canvas=element('canvas');
    canvas.width=width*2;canvas.height=height*2;
    const ctx=canvas.getContext('2d');
    ctx.scale(2,2);
    ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);
    return {canvas,ctx};
  }
  function downloadMeans(canvas,filename) {
    canvas.toBlob(blob=>{
      if(!blob){message('No se ha podido crear la imagen.',true);return;}
      const url=URL.createObjectURL(blob);
      const link=element('a');
      link.href=url;link.download=filename;link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    },'image/png');
  }
  function meanImageTitle(ctx,title,context) {
    ctx.fillStyle='#12355b';ctx.font='bold 23px sans-serif';ctx.fillText(title,26,34);
    ctx.fillStyle='#2f3a45';ctx.font='15px sans-serif';ctx.fillText(context,26,59);
  }
  const meanValue=({stats,partial})=>stats.n?fmtValue(stats.mean)+(partial?'*':''):'—';
  const meanCount=({stats})=>stats.n?' · '+stats.n+' notas':'';
  function meansTableImage(rows,selected,context) {
    const width=Math.max(620,248+selected.length*182), top=111, rowHeight=34;
    const {canvas,ctx}=meanCanvas(width,top+rows.length*rowHeight+65);
    meanImageTitle(ctx,'Tabla de medias',context);
    ctx.fillStyle='#e6eef6';ctx.fillRect(20,80,width-40,31);
    ctx.fillStyle='#18222d';ctx.font='bold 15px sans-serif';
    ctx.fillText('Curso / ámbito',28,101);
    selected.forEach((period,i)=>ctx.fillText(meanPeriods[period],248+i*182,101));
    rows.forEach(({name,cells},index)=>{
      const y=top+index*rowHeight;
      ctx.fillStyle=index%2?'#f4f7fa':'#fff';ctx.fillRect(20,y,width-40,rowHeight);
      ctx.fillStyle='#18222d';ctx.font='15px sans-serif';ctx.fillText(name,28,y+22);
      cells.forEach((cell,i)=>ctx.fillText(meanValue(cell)+meanCount(cell),248+i*182,y+22));
    });
    ctx.font='13px sans-serif';ctx.fillStyle='#4a5764';
    ctx.fillText('— Sin notas válidas.  * Cobertura parcial de los grupos seleccionados.',26,top+rows.length*rowHeight+30);
    return canvas;
  }
  function meansChart(rows,selected,context) {
    const width=Math.max(650,rows.length*85+75), height=410;
    const {canvas,ctx}=meanCanvas(width,height);
    meanImageTitle(ctx,'Medias por '+(meanChoice.scope==='courses'?'curso':meanChoice.scope==='stages'?'etapa':'centro'),context);
    const top=115,bottom=325,left=53,right=width-26;
    const x=index=>rows.length===1?(left+right)/2:left+(right-left)*(index+.5)/rows.length;
    const y=value=>bottom-(bottom-top)*value/10;
    ctx.lineWidth=1;
    for(const tick of [0,2,4,6,8,10]){
      ctx.strokeStyle='#d6dee6';ctx.beginPath();ctx.moveTo(left,y(tick));ctx.lineTo(right,y(tick));ctx.stroke();
      ctx.fillStyle='#485461';ctx.font='13px sans-serif';ctx.textAlign='right';ctx.fillText(String(tick),left-9,y(tick)+4);
    }
    ctx.textAlign='center';
    rows.forEach(({name},index)=>{
      ctx.fillStyle='#18222d';ctx.font='12px sans-serif';ctx.fillText(shortCourse(name),x(index),348);
    });
    ctx.textAlign='left';
    selected.forEach((period,column)=>{
      const color=meanColors[period];
      ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=2.5;
      ctx.beginPath();
      let previous=false;
      rows.forEach(({cells},index)=>{
        const {stats}=cells[column];
        if(!stats.n){previous=false;return;}
        if(previous)ctx.lineTo(x(index),y(stats.mean));
        else ctx.moveTo(x(index),y(stats.mean));
        previous=true;
      });
      ctx.stroke();
      rows.forEach(({cells},index)=>{
        const {stats,partial}=cells[column];
        if(!stats.n)return;
        ctx.beginPath();ctx.arc(x(index),y(stats.mean),4,0,2*Math.PI);
        if(partial){ctx.fillStyle='#fff';ctx.fill();ctx.stroke();}
        else{ctx.fillStyle=color;ctx.fill();}
      });
      const legendX=26+column*145;
      ctx.fillStyle=color;ctx.fillRect(legendX,83,16,4);
      ctx.font='14px sans-serif';ctx.fillText(meanPeriods[period],legendX+23,90);
    });
    if(!rows.some(({cells})=>cells.some(({stats})=>stats.n))){
      ctx.fillStyle='#485461';ctx.textAlign='center';ctx.font='16px sans-serif';
      ctx.fillText('Sin notas válidas para esta selección',width/2,220);
      ctx.textAlign='left';
    }
    ctx.fillStyle='#4a5764';ctx.font='13px sans-serif';
    ctx.fillText('Punto hueco: cobertura parcial. Los huecos indican que faltan notas válidas.',26,385);
    canvas.setAttribute('role','img');
    canvas.setAttribute('aria-label','Gráfica lineal de medias. Los valores exactos están en la tabla anterior.');
    return canvas;
  }
  function meansView(parent,records,year,rerender) {
    const controls=element('div',undefined,'filters');
    const pick=(field,label,options)=>listOptions(controls,label,options,meanChoice[field],value=>{meanChoice[field]=value;rerender();});
    pick('period','Evaluación',[['all','Todas las evaluaciones'],...Object.entries(meanPeriods)]);
    pick('group','Grupos',Object.entries(meanGroups));
    pick('scope','Ver medias',Object.entries(meanScopes));
    const selected=meanChoice.period==='all'?periods:[meanChoice.period];
    const rows=meanRows(records,meanChoice.group,meanChoice.scope,selected);
    const context=[year||'Sin año importado',meanGroups[meanChoice.group],meanChoice.period==='all'?'Todas las evaluaciones':meanPeriods[meanChoice.period]].join(' · ');
    const fileSuffix=[year||'sin-ano',meanChoice.group.toLowerCase(),meanChoice.period.toLowerCase(),meanChoice.scope].join('-');
    parent.append(element('h3','Medias de calificaciones'),controls,element('p',context,'muted'));
    table(parent,'', [meanChoice.scope==='courses'?'Curso':'Ámbito',...selected.map(period=>meanPeriods[period])],
      rows.map(({name,cells})=>[name,...cells.map(cell=>meanValue(cell)+meanCount(cell))]));
    parent.append(element('p','Cada media se calcula con todas las calificaciones válidas. — Sin datos. * Cobertura parcial de los grupos seleccionados.','muted'));
    const tableButton=element('button','Descargar tabla (PNG)');
    tableButton.onclick=()=>downloadMeans(meansTableImage(rows,selected,context),'medias-tabla-'+fileSuffix+'.png');
    parent.append(tableButton,element('h3','Gráfica lineal'));
    const chart=meansChart(rows,selected,context);
    const scroll=element('div',undefined,'scroll dop-means-chart');
    scroll.tabIndex=0;scroll.setAttribute('aria-label','Gráfica de medias con desplazamiento horizontal');
    scroll.append(chart);parent.append(scroll);
    const chartButton=element('button','Descargar gráfica (PNG)');
    chartButton.onclick=()=>downloadMeans(chart,'medias-grafica-'+fileSuffix+'.png');
    parent.append(chartButton);
  }
  const followupChoice={mode:'terms',subject:'',subjectPeriod:'FINAL',series:'levels',student:'',subjectStudent:'',peer:'yes',pendingStatus:'open',pendingYear:'',pendingCourse:'',pendingSubject:'',pendingFlag:''};
  const pendingStates={review:'Por confirmar',pending:'Pendiente',tracking:'En seguimiento',recovered:'Recuperada',excluded:'No procede'};
  const selectValues=(items,allLabel)=>[[ '',allLabel],...distinct(items).map(item=>[item,item])];
  const groupLabel=record=>record.course+' · Grupo '+record.group;
  const orderedCourses=items=>{
    const found=new Set(items);
    return [...planned.map(item=>item.course).filter(course=>found.delete(course)),...distinct([...found])];
  };
  const pupilRef=(record,student)=>JSON.stringify([record.year,key(record.originalCourse??record.course),key(record.group),student.name]);
  const recordPupils=records=>records.flatMap(record=>record.students.map(student=>({record,student,id:pupilRef(record,student)})));
  const pendingKey=(entry,subject)=>JSON.stringify([entry.id,subject]);
  function navigation(parent,label,handler){
    const button=element('button',label);
    button.type='button';button.onclick=handler;parent.append(button);
    return button;
  }
  function annualSubjects(parent,history,scope,rerender) {
    const controls=element('div',undefined,'filters');
    const setting=(field,label,options)=>listOptions(controls,label,options,followupChoice[field],value=>{followupChoice[field]=value;rerender();});
    followupChoice.subject=setting('subject','Materia',distinct(history.flatMap(record=>record.subjects)).map(subject=>[subject,subject]));
    setting('subjectPeriod','Evaluación',periods.map(period=>[period,labels[period]]));
    setting('series','Comparar ámbitos',Object.entries({levels:'Cursos',stages:'Etapas',total:'Solo total de la selección'}));
    parent.append(controls);
    const subject=followupChoice.subject, period=followupChoice.subjectPeriod;
    const years=distinct(history.map(record=>record.year));
    const selected=scope;
    const total=choice.course||choice.stage||choice.group?'Total de la selección':'Todo el centro';
    const breakdowns=[[total,selected]];
    const dimensions=followupChoice.series==='levels'?orderedCourses(selected.map(r=>r.course)):followupChoice.series==='stages'?stages:[];
    for(const dimension of dimensions){
      const subset=selected.filter(record=>(followupChoice.series==='levels'?record.course:stageOf(record.course))===dimension);
      if(subset.some(record=>record.subjects.includes(subject)))breakdowns.push([dimension,subset]);
    }
    const series=breakdowns.map(([label,records])=>({label,points:years.map(year=>itemStats(records.filter(r=>r.year===year&&r.period===period),subject))}));
    gradesCharts.line(parent,subject+' · '+labels[period],series,false,years);
    table(parent,'Resultados por año',['Ámbito','Año','Media','Suspensos','Notas válidas','Grupos con notas'],series.flatMap(({label,points},index)=>points.map((stats,i)=>{
      const yearRecords=breakdowns[index][1].filter(r=>r.year===years[i]&&r.subjects.includes(subject));
      const current=forPeriod(yearRecords,period).filter(record=>itemStats([record],subject).n);
      const loaded=coverage(yearRecords,current);
      return [label,years[i],fmtValue(stats.mean),stats.n?alarmRate(stats):'—',stats.n,loaded.expected?loaded.loaded+'/'+loaded.expected:'—'];
    })));
    parent.append(element('p','La cobertura se calcula sobre los grupos conocidos que ofrecen la materia en cada año. Los huecos del gráfico indican que faltan notas válidas.','muted'));
  }
  function pupilHistory(parent,history,rerender){
    const entries=recordPupils(forPeriod(history,'FINAL'));
    const counts=new Map();
    for(const entry of entries)counts.set(entry.id,(counts.get(entry.id)||0)+1);
    const pupils=entries.filter(entry=>counts.get(entry.id)===1);
    const years=distinct(history.map(record=>record.year));
    const controls=element('div',undefined,'filters');
    const searchLabel=element('label','Buscar por apellido o nombre');
    const search=element('input');
    searchLabel.append(search);controls.append(searchLabel);
    const label=element('label','Alumno y evaluación final de referencia'),select=element('select');
    label.append(select);controls.append(label);
    parent.append(controls);
    const detail=element('div');parent.append(detail);
    function renderDetail(){
      detail.replaceChildren();
      const anchor=pupils.find(entry=>entry.id===followupChoice.student);
      if(!anchor){detail.append(element('p','Selecciona una evaluación final para consultar el historial.'));return;}
      const saved=state.pupilLinks?.[anchor.id]||{};
      const name=normalizedStudentName(anchor.student.name);
      const picked=years.map(year=>{
        if(year===anchor.record.year)return anchor;
        if(saved[year])return pupils.find(entry=>entry.id===saved[year]&&entry.record.year===year);
        return undefined;
      });
      const validation=element('details');
      validation.append(element('summary','Confirmar coincidencias de otros años'),
        element('p','Selecciona el registro correcto de cada año. Las sugerencias por nombre requieren confirmación.'));
      for(const year of years){
        if(year===anchor.record.year)continue;
        const available=pupils.filter(entry=>entry.record.year===year);
        const matches=available.filter(entry=>normalizedStudentName(entry.student.name)===name);
        const yearLabel=element('label',year);
        const yearSelect=element('select');
        yearSelect.append(new Option('Sin vincular',''));
        for(const entry of [...matches,...available.filter(item=>!matches.includes(item))]){
          const text=entry.student.name+' · '+groupLabel(entry.record)+(matches.includes(entry)?' · Coincidencia de nombre':'');
          yearSelect.append(new Option(text,entry.id));
        }
        yearSelect.value=saved[year]||'';
        yearSelect.onchange=()=>run(()=>{
          const links={...state.pupilLinks};
          const anchorLinks={...links[anchor.id]};
          if(yearSelect.value)anchorLinks[year]=yearSelect.value;
          else delete anchorLinks[year];
          links[anchor.id]=anchorLinks;
          saveDopFollowup({pupilLinks:links});
          renderDetail();
          detail.querySelector('details').open=true;
        });
        yearLabel.append(yearSelect);validation.append(yearLabel);
      }
      detail.append(element('h3',anchor.student.name),validation);
      const subjects=distinct(picked.flatMap(entry=>Object.keys(entry?.student.grades||{})));
      const totals=picked.map(entry=>statistics(Object.values(entry?.student.grades||{})));
      table(detail,'Notas finales por año',['Año académico','Nivel y grupo','Media final','Suspensos',...subjects],
        years.map((year,i)=>[year,picked[i]?groupLabel(picked[i].record):'Sin vínculo confirmado',fmtValue(totals[i].mean),totals[i].n?totals[i].fail:'—',
          ...subjects.map(subject=>fmtValue(picked[i]?.student.grades[subject]??null))]));
      gradesCharts.line(detail,'Media final del alumno',[{label:'Media final',points:totals}],false,years);
      if(!subjects.length)return;
      const filters=element('div',undefined,'filters');
      followupChoice.subjectStudent=listOptions(filters,'Materia',subjects.map(subject=>[subject,subject]),followupChoice.subjectStudent,value=>{followupChoice.subjectStudent=value;renderDetail();});
      listOptions(filters,'Referencia de grupo',[['yes','Mostrar media del grupo'],['no','Solo nota del alumno']],followupChoice.peer,value=>{followupChoice.peer=value;renderDetail();});
      detail.append(filters);
      const subject=followupChoice.subjectStudent;
      const lines=[{label:'Nota del alumno',points:picked.map(entry=>statistics([entry?.student.grades[subject]]))}];
      if(followupChoice.peer==='yes')lines.push({label:'Media del grupo',points:picked.map(entry=>itemStats(entry?[entry.record]:[],subject))});
      gradesCharts.line(detail,subject,lines,false,years);
      const rows=picked.flatMap(entry=>entry?failedSubjects(entry.student).map(subject=>[entry.record.year,subject,fmtValue(entry.student.grades[subject]),pendingStates[state.pendingCases?.[pendingKey(entry,subject)]?.status||'review']]):[]);
      if(rows.length){
        table(detail,'Suspensos finales y seguimiento',['Año de origen','Materia','Nota final','Estado'],rows);
        navigation(detail,'Abrir Materias pendientes',()=>{choice.view='pending';followupChoice.pendingName=name;followupChoice.pendingStatus='';rerender();});
      }
    }
    function searchPupils(){
      const query=normalizedStudentName(search.value);
      const hits=pupils.filter(entry=>!query||normalizedStudentName(entry.student.name).includes(query));
      hits.sort((a,b)=>a.student.name.localeCompare(b.student.name,'es')||b.record.year.localeCompare(a.record.year));
      select.replaceChildren(new Option('Selecciona un alumno',''),...hits.map(entry=>new Option(entry.student.name+' · '+entry.record.year+' · '+groupLabel(entry.record),entry.id)));
      select.value=hits.some(entry=>entry.id===followupChoice.student)?followupChoice.student:hits.length===1?hits[0].id:'';
      followupChoice.student=select.value;
      renderDetail();
    }
    search.oninput=searchPupils;
    select.onchange=()=>{followupChoice.student=select.value;renderDetail();};
    searchPupils();
  }
  function pendingView(parent,history,year,rerender){
    const finals=recordPupils(forPeriod(history,'FINAL'));
    const count=new Map();
    for(const entry of finals)count.set(entry.id,(count.get(entry.id)||0)+1);
    const current=recordPupils(history.filter(record=>record.year===year));
    const cases=finals.filter(entry=>count.get(entry.id)===1).flatMap(entry=>Object.keys(entry.student.grades).filter(subject=>
      entry.student.grades[subject]<5||state.pendingCases?.[pendingKey(entry,subject)]).map(subject=>{
      const id=pendingKey(entry,subject);
      const matches=current.filter(item=>normalizedStudentName(item.student.name)===normalizedStudentName(entry.student.name));
      const confirmed=state.pupilLinks?.[entry.id]?.[year];
      const candidates=[...new Map(matches.map(item=>[item.id,item])).values()];
      const suggestions=distinct(matches.map(item=>groupLabel(item.record)));
      const place=current.find(item=>item.id===(confirmed||(entry.record.year===year?entry.id:'')));
      return {id,entry,subject,data:state.pendingCases?.[id]||{},place:place?groupLabel(place.record):'',candidates,suggestion:suggestions.length===1?suggestions[0]:''};
    }));
    parent.append(element('h3','Materias pendientes'),element('p','Los suspensos de la final salen por confirmar. Registra la recuperación con su fecha y nota una vez comprobada. El grupo actual se refiere al año seleccionado arriba.','muted'));
    const controls=element('div',undefined,'filters');
    const filter=(field,label,options)=>{followupChoice[field]=listOptions(controls,label,options,followupChoice[field],value=>{followupChoice[field]=value;renderCases();});};
    filter('pendingStatus','Estado',[['','Todos'],['open','Casos abiertos'],...Object.entries(pendingStates)]);
    filter('pendingYear','Año de origen',selectValues(cases.map(item=>item.entry.record.year),'Todos'));
    filter('pendingCourse','Nivel de origen',selectValues(cases.map(item=>item.entry.record.course),'Todos'));
    filter('pendingSubject','Materia',selectValues(cases.map(item=>item.subject),'Todas'));
    filter('pendingFlag','Revisión',[['','Todos'],['owner','Sin responsable'],['late','Revisión vencida'],['group','Sin grupo actual confirmado']]);
    const searchLabel=element('label','Buscar alumno'),search=element('input');
    search.value=followupChoice.pendingName||'';
    search.oninput=()=>{followupChoice.pendingName=search.value;renderCases();};
    searchLabel.append(search);controls.append(searchLabel);parent.append(controls);
    const list=element('div');parent.append(list);
    const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid'}).format(new Date());
    function renderCases(){
      list.replaceChildren();
      const chosen=cases.filter(({entry,subject,data,place})=>{
        const status=data.status||'review', filter=followupChoice.pendingStatus, flag=followupChoice.pendingFlag;
        return (!followupChoice.pendingName||normalizedStudentName(entry.student.name).includes(normalizedStudentName(followupChoice.pendingName)))&&
          (!followupChoice.pendingYear||entry.record.year===followupChoice.pendingYear)&&(!followupChoice.pendingCourse||entry.record.course===followupChoice.pendingCourse)&&
          (!followupChoice.pendingSubject||subject===followupChoice.pendingSubject)&&(!filter||(filter==='open'?!['excluded','recovered'].includes(status):status===filter))&&
          (!flag||(flag==='owner'?!data.owner:flag==='late'?data.due&&data.due<today&&!['excluded','recovered'].includes(status):!place));
      }).sort((a,b)=>b.entry.record.year.localeCompare(a.entry.record.year)||a.entry.student.name.localeCompare(b.entry.student.name,'es'));
      list.append(element('p',chosen.length+' casos en la selección.'));
      for(const item of chosen){
        const {entry,subject,data,place,suggestion,candidates}=item;
        const card=element('details',undefined,'dop-pending');
        const status=pendingStates[data.status||'review'];
        card.append(element('summary',[entry.student.name,subject,entry.record.year,groupLabel(entry.record),fmtValue(data.original??entry.student.grades[subject]),status].join(' · ')));
        if(data.original!==undefined&&data.original!==entry.student.grades[subject])card.append(element('p','Nota final vigente: '+fmtValue(entry.student.grades[subject])+'. Revisa el estado del caso.'));
        card.append(element('p',place?'Grupo actual confirmado: '+place:suggestion?'Posible grupo actual: '+suggestion+'. Confírmalo en el historial del alumno.':'Grupo actual pendiente de identificar.'));
        if(!place&&candidates.length){
          const label=element('label','Confirmar grupo actual');
          const select=element('select');
          select.append(new Option('Selecciona el registro',''),...candidates.map(candidate=>new Option(candidate.student.name+' · '+groupLabel(candidate.record),candidate.id)));
          select.onchange=()=>run(()=>{
            if(!select.value)return;
            const links={...state.pupilLinks,[entry.id]:{...state.pupilLinks?.[entry.id],[year]:select.value}};
            saveDopFollowup({pupilLinks:links});
            rerender();message('Grupo actual confirmado.');
          });
          label.append(select);card.append(label);
        }
        const form=element('form',undefined,'grade-change-fields');
        const statusField=element('select');
        for(const [id,title] of Object.entries(pendingStates))statusField.append(new Option(title,id));
        statusField.value=data.status||'review';
        function addField(title,input){
          const label=element('label',title);label.append(input);form.append(label);return input;
        }
        function field(title,type,value){
          const input=element('input');input.type=type;input.value=value||'';return addField(title,input);
        }
        addField('Estado',statusField);
        const owner=field('Responsable','text',data.owner), due=field('Fecha de revisión','date',data.due);
        const recovery=field('Fecha de recuperación','date',data.recovery), grade=field('Nota de recuperación','text',data.grade);
        const note=addField('Observaciones',element('textarea'));note.value=data.note||'';
        const save=element('button','Guardar seguimiento','primary');save.type='submit';form.append(save);
        form.onsubmit=event=>{
          event.preventDefault();
          run(()=>{
            const raw=grade.value.trim(), value=Number(raw.replace(',','.'));
            if(statusField.value==='recovered'&&(!recovery.value||!raw||!validGrade(value)||value<5))throw Error('Indica la fecha de recuperación y una nota de 5 a 10.');
            saveDopFollowup({pendingCases:{...state.pendingCases,[item.id]:{status:statusField.value,owner:owner.value.trim(),due:due.value,recovery:recovery.value,grade:raw,note:note.value.trim(),original:data.original??entry.student.grades[subject]}}});
            rerender();message('Seguimiento guardado.');
          });
        };
        card.append(form);
        navigation(card,'Ver historial del alumno',()=>{followupChoice.student=entry.id;choice.view='pupils';rerender();});
        list.append(card);
      }
    }
    renderCases();
  }
  const centerChoice={stage:'',course:'',group:'',subject:'',period:'',reference:null,map:false,metric:'fail',dimension:'levels'};
  const distributionNames=['Menos de 5','De 5 a menos de 7','De 7 a menos de 9','De 9 a 10'];
  const distributionColors=['#a3172b','#c68c0a','#256895','#42704a'];
  const totalLabel=(count,total)=>total?count+' de '+total+' ('+format(100*count/total,'fail')+')':'—';
  function centerDonuts(parent,title,entries,labels,onSelect) {
    parent.append(element('h3',title));
    if(!entries.length){parent.append(element('p','Sin datos para esta selección.','muted'));return;}
    const sections=new Map();
    for(const entry of entries){
      if(!sections.has(entry.stage))sections.set(entry.stage,[]);
      sections.get(entry.stage).push(entry);
    }
    for(const [stage,items] of sections){
      if(stage)parent.append(element('h4',stage,'center-chart-stage'));
      const grid=element('div',undefined,'center-chart-grid');
      for(const {name,counts} of items){
        const total=counts.reduce((sum,count)=>sum+count,0);
        const card=element('article',undefined,'center-chart-card');
        card.append(element('h4',name));
        if(!total){card.append(element('p','Sin datos','muted'));grid.append(card);continue;}
        const body=element('div',undefined,'center-chart-body');
        const ring=element('div',undefined,'center-chart-ring');
        ring.setAttribute('aria-hidden','true');
        let position=0;
        const stops=counts.flatMap((count,index)=>{
          if(!count)return [];
          const from=100*position/total;
          position+=count;
          return [distributionColors[index]+' '+from+'% '+(100*position/total)+'%'];
        });
        ring.style.background='conic-gradient('+stops.join(', ')+')';
        const hole=element('div',undefined,'center-chart-hole');
        hole.append(element('strong',total),element('span','Total'));
        ring.append(hole);
        const legend=element('ul',undefined,'center-chart-legend');
        counts.forEach((count,index)=>{
          const row=element('li');
          const interactive=Boolean(onSelect&&count);
          const item=element(interactive?'button':'div',undefined,'center-chart-stat');
          if(interactive){
            item.type='button';
            item.onclick=()=>onSelect(name,index);
            item.setAttribute('aria-label',name+' · '+labels[index]+' · '+totalLabel(count,total));
          }
          const swatch=element('span',undefined,'center-chart-swatch');
          swatch.style.backgroundColor=distributionColors[index];
          swatch.setAttribute('aria-hidden','true');
          item.append(swatch,element('span',labels[index]),element('span',totalLabel(count,total),'center-chart-value'));
          row.append(item);legend.append(row);
        });
        body.append(ring,legend);card.append(body);grid.append(card);
      }
      parent.append(grid);
    }
  }
  function centerView(parent,records,year,rerender,openStudent,openDop) {
    const c=centerChoice;
    const controls=element('div',undefined,'filters');
    const pick=(field,label,options,value=c[field])=>{
      c[field]=listOptions(controls,label,options,value,next=>{
        c[field]=next;
        if(field==='stage'){c.course='';c.group='';}
        if(field==='course')c.group='';
        if(field==='period')c.reference=null;
        rerender();
      });
    };
    parent.append(element('p',year+' · Resultados académicos del centro','muted'));
    if(!records.length){parent.append(element('p','Importa alguna evaluación para ver los datos de centro.'));return;}
    pick('stage','Etapa',selectValues(records.map(record=>stageOf(record.course)),'Todas las etapas'));
    const stageRecords=records.filter(record=>!c.stage||stageOf(record.course)===c.stage);
    pick('course','Nivel',selectValues(stageRecords.map(record=>record.course),'Todos los niveles'));
    const levelRecords=stageRecords.filter(record=>!c.course||record.course===c.course);
    pick('group','Grupo',selectValues(levelRecords.map(record=>record.group),'Todos los grupos'));
    const scope=levelRecords.filter(record=>!c.group||record.group===c.group);
    pick('subject','Materia',selectValues(scope.flatMap(record=>record.subjects),'Todas las materias'));
    const offered=scope.filter(record=>!c.subject||record.subjects.includes(c.subject));
    const available=periods.filter(period=>forPeriod(offered,period).length);
    pick('period','Evaluación',periods.map(period=>[period,labels[period]+(available.includes(period)?'':' · Sin archivos')]),c.period||available.at(-1));
    const older=periods.slice(0,periods.indexOf(c.period));
    const referencePeriod=listOptions(controls,'Evaluación de referencia',[['','Sin referencia'],...older.map(period=>[period,labels[period]])],
      c.reference??older.filter(period=>available.includes(period)).at(-1),next=>{c.reference=next;rerender();});
    pick('dimension','Desglose',Object.entries({levels:'Por nivel',groups:'Por grupo',stages:'Por etapa',subjects:'Por materia'}));
    parent.append(controls);
    const current=forPeriod(offered,c.period),reference=forPeriod(offered,referencePeriod);
    const loaded=coverage(offered,current);
    const stats=itemStats(current,c.subject);
    const eligible=recordPupils(current).map(entry=>{
      const scores=c.subject?[entry.student.grades[c.subject]]:Object.values(entry.student.grades);
      return {...entry,stats:statistics(scores)};
    }).filter(entry=>entry.stats.n);
    const tiles=element('div',undefined,'stats');
    statsTile(tiles,'Nota media',fmtValue(stats.mean));
    statsTile(tiles,'Calificaciones suspensas',totalLabel(stats.fail,stats.n));
    statsTile(tiles,'Alumnado evaluado',eligible.length);
    statsTile(tiles,'Alumnado con algún suspenso',totalLabel(eligible.filter(entry=>entry.stats.fail).length,eligible.length));
    statsTile(tiles,'Alumnado con 3 o más suspensos',totalLabel(eligible.filter(entry=>entry.stats.fail>=3).length,eligible.length));
    parent.append(tiles,element('p',formatCoverage(loaded)+(loaded.missing.length?' Pendientes: '+loaded.missing.join(', ')+'.':''),'muted'));
    if(c.subject)parent.append(element('p','La acumulación se calcula sobre la materia seleccionada. Elige todas las materias para ver los casos con varios suspensos.','muted'));
    const courses=orderedCourses(current.map(record=>record.course));
    const units=c.dimension==='stages'?distinct(current.map(record=>stageOf(record.course))).map(name=>({name})):
      c.dimension==='groups'?courses.flatMap(course=>distinct(current.filter(record=>record.course===course).map(record=>record.group))
        .map(group=>({name:groupLabel({course,group}),stage:stageOf(course),course,group}))):
      courses.map(course=>({name:course,stage:stageOf(course),course}));
    const belongs=(record,unit)=>unit.course?record.course===unit.course&&(!unit.group||record.group===unit.group):stageOf(record.course)===unit.name;
    const subjectList=c.subject?[c.subject]:distinct(current.flatMap(record=>record.subjects));
    const bins=values=>values.reduce((counts,value)=>{
      if(validGrade(value))counts[value<5?0:value<7?1:value<9?2:3]++;
      return counts;
    },[0,0,0,0]);
    const distributions=c.dimension==='subjects'?subjectList.map(name=>({name,counts:bins(gradesOf(current,name))})):
      units.map(unit=>({...unit,counts:bins(gradesOf(current.filter(record=>belongs(record,unit)),c.subject))}));
    centerDonuts(parent,'Distribución de notas',distributions,distributionNames,c.dimension==='subjects'?(subject)=>openDop('subject',{subject,period:c.period,stage:c.stage,course:c.course,group:c.group}):null);
    const suspLabels=['0 suspensos','1 suspenso','2 suspensos','3 o más suspensos'];
    const cohorts=units.map(unit=>{
      const members=eligible.filter(entry=>belongs(entry.record,unit));
      return {...unit,buckets:suspLabels.map((_,i)=>members.filter(entry=>Math.min(entry.stats.fail,3)===i))};
    });
    const roster=element('details');
    const rosterSummary=element('summary','Alumnado de la franja seleccionada');
    const rosterBody=element('div');roster.append(rosterSummary,rosterBody);
    centerDonuts(parent,'Acumulación de suspensos',cohorts.map(({name,stage,buckets})=>({name,stage,counts:buckets.map(bucket=>bucket.length)})),suspLabels,(name,index)=>{
      rosterBody.replaceChildren();
      rosterSummary.textContent=name+' · '+suspLabels[index];
      const members=cohorts.find(item=>item.name===name).buckets[index];
      for(const {student,record} of members)navigation(rosterBody,student.name+' · '+groupLabel(record),()=>openStudent(record,student.name));
      roster.open=true;roster.scrollIntoView({block:'nearest'});
    });
    parent.append(roster);
    const matched=current.flatMap(record=>{
      const earlier=reference.filter(other=>other.course===record.course&&byGroup(record,other));
      if(earlier.length!==1)return [];
      const before=uniqueStudents(earlier),after=uniqueStudents([record]);
      return [...before].flatMap(([name,pupil])=>pupil&&after.get(name)?[[pupil,after.get(name)]]:[]);
    });
    const movements=subjectList.map(subject=>{
      const pairs=matched.filter(pair=>pair.every(student=>validGrade(student.grades[subject])));
      return {subject,total:pairs.length,down:pairs.filter(([a,b])=>a.grades[subject]>=5&&b.grades[subject]<5).length,
        stays:pairs.filter(([a,b])=>a.grades[subject]<5&&b.grades[subject]<5).length,
        up:pairs.filter(([a,b])=>a.grades[subject]<5&&b.grades[subject]>=5).length};
    }).filter(item=>item.total);
    const movementRows=movements.map(({subject,total,down,stays,up})=>[subject,total,totalLabel(down,total),totalLabel(stays,total),totalLabel(up,total)]);
    parent.append(element('h3','Evolución y recuperación'));
    if(movementRows.length){
      centerDonuts(parent,'Cambios entre evaluaciones',movements.map(({subject,total,down,stays,up})=>({name:subject,counts:[down,stays,up,total-down-stays-up]})),
        ['Pasa a suspenso','Mantiene suspenso','Vuelve a aprobar','Mantiene aprobado'],subject=>openDop('subject',{subject,period:c.period,stage:c.stage,course:c.course,group:c.group}));
      table(parent,'',['Materia','Alumnado comparable','Pasa a suspenso','Mantiene suspenso','Vuelve a aprobar'],movementRows);
      parent.append(element('p','Coincidencia única por nombre dentro del mismo grupo, con nota en ambas evaluaciones.','muted'));
    }else parent.append(element('p','Faltan notas emparejadas entre las evaluaciones seleccionadas.'));
    const groupScope=levelRecords;
    const comparisonCourses=orderedCourses(forPeriod(groupScope,c.period).map(record=>record.course));
    const gaps=[];
    for(const course of comparisonCourses){
      const here=groupScope.filter(record=>record.course===course);
      const statsFor=(period,subject)=>['a','b'].map(group=>itemStats(forPeriod(here.filter(record=>key(record.group)===group),period),subject));
      const comparisonSubjects=c.subject?[c.subject]:distinct(forPeriod(here,c.period).flatMap(record=>record.subjects));
      for(const subject of comparisonSubjects){
        const [a,b]=statsFor(c.period,subject);
        if(!a.n&&!b.n)continue;
        const gap=a.n&&b.n?failRate(b)-failRate(a):null;
        const significant=(x,y)=>x.n>=5&&y.n>=5&&Math.abs(failRate(y)-failRate(x))>=10?Math.sign(failRate(y)-failRate(x)):0;
        const direction=significant(a,b);
        const repeating=direction?older.filter(period=>significant(...statsFor(period,subject))===direction):[];
        gaps.push([course,subject,fmtValue(a.mean),a.n?alarmRate(a):'—',fmtValue(b.mean),b.n?alarmRate(b):'—',
          gap===null?'—':format(gap,'change'),repeating.length?'Se repite · '+repeating.map(period=>labels[period]).join(', '):'—']);
      }
    }
    parent.append(element('h3','Diferencias entre grupos A y B'),element('p','La comparación A/B conserva ambos grupos del nivel. Se destaca una brecha de suspensos de al menos 10 puntos porcentuales si se repite en la misma dirección y hay al menos 5 notas por grupo en cada evaluación.','muted'));
    if(gaps.length)table(parent,'',['Nivel','Materia','Media A','Suspensos A','Media B','Suspensos B','Diferencia B − A','Persistencia'],gaps);
    else parent.append(element('p','Sin calificaciones de A o B en esta selección.'));
    const notes=[];
    const concentration=cohorts.filter(item=>item.buckets[3].length).sort((a,b)=>b.buckets[3].length-a.buckets[3].length)[0];
    if(concentration)notes.push(concentration.name+' reúne '+totalLabel(concentration.buckets[3].length,concentration.buckets.flat().length)+' alumnos con tres o más suspensos.');
    const worsening=movements.filter(item=>item.down>0).sort((a,b)=>b.down-a.down)[0];
    if(worsening)notes.push(worsening.subject+' registra el mayor número de nuevos suspensos entre las materias comparables. Pasan a suspenso '+totalLabel(worsening.down,worsening.total)+'.');
    const repeated=gaps.filter(row=>row[7]!=='—');
    if(repeated.length)notes.push(repeated.length+' diferencias A/B se repiten en evaluaciones anteriores.');
    if(loaded.missing.length)notes.push('La lectura es provisional mientras falten grupos conocidos en esta evaluación.');
    if(!notes.length)notes.push(stats.n?'Los datos disponibles no muestran concentración de tres o más suspensos ni brechas repetidas con estas reglas.':'Aún faltan datos para esta evaluación y ámbito.');
    parent.append(element('h3','Lectura de resultados'),...notes.map(note=>element('p',note)));
    navigation(parent,'Abrir seguimiento por materia en DOP',()=>openDop('subject',{subject:c.subject||worsening?.subject||'',period:c.period,stage:c.stage,course:c.course,group:c.group}));
    const map=element('details');map.open=c.map;
    map.ontoggle=()=>{c.map=map.open;};
    map.append(element('summary','Mapa de resultados por materia y curso'));
    const indicators=element('div',undefined,'filters');
    listOptions(indicators,'Indicador',Object.entries(metricNames),c.metric,value=>{c.metric=value;rerender();});
    map.append(indicators);
    const result=mapView(map,offered,current,reference,rerender,c,filters=>openDop('subject',filters));
    navigation(map,'Descargar mapa en PDF',()=>run(()=>exportPdf({...result,title:'Datos de centro · Mapa',
      context:[year,labels[c.period],c.stage,c.course,c.group,c.subject,metricNames[c.metric]].filter(Boolean).join(' · '),
      coverage:formatCoverage(loaded),stats})));
    parent.append(map);
  }
  const names={pupils:'Seguimiento por alumno',pending:'Materias pendientes',subject:'Seguimiento por materia',groups:'Comparación de cursos y grupos',history:'Transiciones e histórico',means:'Medias',alarms:'Alarmas rojas'};
  return function showDop(records,year,openStudent,center=false) {
    const parent=$('content');
    const history=records.map(record=>({...record,originalCourse:record.course,course:canonicalCourse(record.course)}));
    const normalized=history.filter(record=>record.year===year);
    const alarms=collectAlarms(history,year);
    const activeCount=alarms.filter(item=>!item.inactive&&!item.children).length;
    function render(){
      if(center){
        parent.replaceChildren(element('h2','Datos de centro'));
        centerView(parent,normalized,year,render,openStudent,(tab,filters)=>{
          Object.assign(choice,filters,{view:tab});
          followupChoice.mode='terms';changeView('dop');
        });
        return;
      }
      parent.replaceChildren(element('h2','DOP'),element('p',year+' · Resultados académicos del centro','muted'));

      const update=(name,value)=>{
        choice[name]=value;
        if(name==='stage'){choice.course='';choice.group='';}
        if(name==='course')choice.group='';
        render();
      };
      const tabs=element('div',undefined,'filters matrix-tabs');
      tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Vistas DOP');
      for(const [id,label] of Object.entries(names)){
        const button=element('button',id==='alarms'?label+' ('+activeCount+')':label,id==='alarms'?'dop-alarm-tab':undefined);
        button.setAttribute('aria-pressed',String(choice.view===id));
        if(choice.view===id)button.classList.add('primary');
        button.onclick=()=>update('view',id);
        tabs.append(button);
      }
      parent.append(tabs);
      if(choice.view==='pupils'){pupilHistory(parent,history,render);return;}
      if(choice.view==='pending'){pendingView(parent,history,year,render);return;}
      if(choice.view==='means'){meansView(parent,normalized,year,render);return;}
      if(choice.view==='alarms'){alarmView(parent,alarms,normalized,year,render,openStudent,history);return;}
      if(!history.length){parent.append(element('p','Importa las evaluaciones de un año académico para consultar el centro.'));return;}
      if(choice.view==='history'){historyView(parent,history,year,render);return;}
      const controls=element('div',undefined,'filters');
      const options=(items,allLabel)=>[['',allLabel],...items.map(item=>[item,item])];
      const available=periods.filter(period=>forPeriod(normalized,period).length);
      const academicStages=normalized.some(record=>stageOf(record.course)==='Otros')?[...stages,'Otros']:stages;
      choice.stage=listOptions(controls,'Etapa',options(academicStages,'Todas las etapas'),choice.stage,value=>update('stage',value));
      if(choice.view==='subject'){
        const modes=element('div',undefined,'filters');
        listOptions(modes,'Vista',[['terms','Evaluaciones del año'],['annual','Histórico por años']],followupChoice.mode,value=>{followupChoice.mode=value;render();});
        parent.append(modes);
      }
      const annual=choice.view==='subject'&&followupChoice.mode==='annual';
      const inStage=(annual?history:normalized).filter(record=>!choice.stage||stageOf(record.course)===choice.stage);
      choice.course=listOptions(controls,'Curso',options(distinct(inStage.map(record=>record.course)),'Todos los cursos'),choice.course,value=>update('course',value));
      const inCourse=inStage.filter(record=>!choice.course||record.course===choice.course);
      choice.group=(choice.course||annual)?listOptions(controls,'Grupo',options(distinct(inCourse.map(record=>record.group)),'Todos los grupos'),choice.group,value=>update('group',value)):'';
      const scope=inCourse.filter(record=>!choice.group||record.group===choice.group);
      if(annual){parent.append(controls);annualSubjects(parent,history,scope,render);return;}
      const subjectOptions=options(distinct(scope.flatMap(record=>record.subjects)),'Todas las materias');
      choice.subject=listOptions(controls,'Materia',subjectOptions,choice.subject,value=>update('subject',value));
      const termOptions=periods.map(period=>[period,labels[period]+(available.includes(period)?'':' · Sin archivos')]);
      choice.period=listOptions(controls,'Evaluación',termOptions,choice.period||available.at(-1),value=>update('period',value));
      const reference=available.filter(period=>periods.indexOf(period)<periods.indexOf(choice.period)).at(-1) || periods.find(period=>period!==choice.period);
      if(choice.reference===choice.period)choice.reference='';
      choice.reference=listOptions(controls,'Comparar con',termOptions.filter(([period])=>period!==choice.period),choice.reference||reference,value=>update('reference',value));
      parent.append(controls);
      const current=forPeriod(scope,choice.period),previous=forPeriod(scope,choice.reference);
      const loaded=coverage(scope,current),referenceLoaded=coverage(scope,previous);
      const pupils=issuedStats(current),summary=itemStats(current,choice.subject);
      const tiles=element('div',undefined,'stats');
      statsTile(tiles,'Nota media',fmtValue(summary.mean));
      statsTile(tiles,'Insuficientes',format(failRate(summary),'fail'));
      statsTile(tiles,'Notas válidas',summary.n);
      statsTile(tiles,'Alumnado evaluado',pupils.evaluated);
      statsTile(tiles,'Con todo aprobado',pupils.passed);
      statsTile(tiles,'Con algún IN',pupils.failed);
      statsTile(tiles,'Con 3 o más IN',pupils.three);
      parent.append(tiles,element('p','Las medias se calculan a partir de las notas válidas. Los indicadores de alumnado abarcan todas sus materias.','muted'));
      mainCoverage(parent,loaded,referenceLoaded);
      const unresolved=scope.reduce((sum,record)=>sum+record.languageConflicts.filter(item=>!item.chosen).length,0);
      if(unresolved)parent.append(element('p',unresolved+' calificaciones de materias unificadas están pendientes de revisión en los grupos de esta selección.','muted'));
      const body=element('div',undefined,'dop-detail');
      parent.append(body);
      if(!scope.length){body.append(element('p','No hay archivos para esta selección.'));return;}
      const result=choice.view==='subject'?subjectView(body,scope):groupsView(body,scope);
      if(result.notes.length)body.append(element('h3','Lectura de resultados'),...result.notes.map(note=>element('p',note)));
      const button=element('button','Descargar PDF de la selección','primary');
      const context=[year,choice.stage||'Todas las etapas',choice.course,choice.group?'Grupo '+choice.group:'',choice.subject,labels[choice.period]+' frente a '+labels[choice.reference]].filter(Boolean).join(' · ');
      button.onclick=()=>run(()=>exportPdf({...result,title:names[choice.view],context,coverage:formatCoverage(loaded),stats:summary}));
      parent.append(button);
    }
    render();
  };
})();

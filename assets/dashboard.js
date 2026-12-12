import {$,icon,workspace} from './ui.js';
import {bedFor,farmMetrics,display,sampleFarm} from './model.js';
import {rackArt} from './art.js';
$('blueprint').innerHTML=rackArt();
const ws=workspace({onRender(farm,rows,docs){
 const m=farmMetrics(farm,docs),sample=farm===sampleFarm;
 $('mode').textContent=sample?'Sample farm':'Registered farm';
 $('farmName').textContent=farm.name;$('location').innerHTML=icon('pin');$('location').append(farm.location||'Location unspecified');
 $('status').textContent=m.status;$('status').dataset.status=m.status;const verticals=farm.verticals||rows.length, beds=bedFor(verticals);
 $('dimensions').textContent=beds+(beds===1?' bed':' beds')+' · '+verticals+(verticals===1?' vertical':' verticals')+' · '+m.total+(m.total===1?' plant':' plants');
 $('metrics').innerHTML=[['score','Overall farm score',m.score,'/ 100'],['water','Average moisture',m.moisture,'%'],['fruit','Tomato yield',m.count,'fruit'],['plant','Plant positions',m.total,'plants']].map(([i,title,n,unit])=>`<article class="metric"><header>${icon(i)}${title}</header><div class="number">${display(n)}<small>${unit}</small></div></article>`).join('');
 $('connection').textContent=sample?'Sample readings · Registered farms appear here when available.':m.observed+' of '+m.total+' positions have health readings.';
},onError:e=>{$('connection').textContent='Firebase unavailable · '+e.message;}});
ws.start().catch(e=>{$('connection').textContent='Sample readings · Unable to connect to Firebase. '+e.message;});

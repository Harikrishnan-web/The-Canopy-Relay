import {$,icon,workspace} from './ui.js';
import {bedFor,farmMetrics,display} from './model.js';
import {rackArt} from './art.js';
$('blueprint').innerHTML=rackArt();
const connection=$('connection');
let stateMessage='Loading registered farms…';
function showStatus(message=stateMessage){
 stateMessage=message;
 connection.textContent=navigator.onLine ? message : 'Offline. Reconnect to load live farm data.';
 connection.hidden=!connection.textContent;
}
window.addEventListener('offline',()=>showStatus());
window.addEventListener('online',()=>showStatus());
function onError(){
 showStatus('Unable to load farm data. Check your connection and reload the page.');
}
const ws=workspace({onError,onRender(farm,rows,docs,{farmsReady,loaded}){
 $('farmPicker').hidden=!farm;
 $('overview').hidden=!farm || (!loaded && !docs.length);
 if(!farm){
   showStatus(farmsReady?'No farms registered yet. Add a farm in Admin to get started.':'Loading registered farms…');
   return;
 }
 if(!loaded && !docs.length){
   showStatus('Loading readings for '+farm.name+'…');
   return;
 }
 showStatus(loaded && farmsReady?'':'Reconnecting to live farm data…');
 const m=farmMetrics(farm,docs);
 $('farmName').textContent=farm.name;$('location').innerHTML=icon('pin');$('location').append(farm.location||'Location unspecified');
 $('status').textContent=m.status;$('status').dataset.status=m.status;const verticals=farm.verticals||rows.length, beds=bedFor(verticals);
 $('dimensions').textContent=beds+(beds===1?' bed':' beds')+' · '+verticals+(verticals===1?' vertical':' verticals')+' · '+m.total+(m.total===1?' plant':' plants');
 $('metrics').innerHTML=[['score','Overall farm score',m.score,'/ 100'],['water','Average moisture',m.moisture,'%'],['fruit','Tomato yield',m.count,'fruit'],['plant','Plant positions',m.total,'plants']].map(([i,title,n,unit])=>`<article class="metric"><header>${icon(i)}${title}</header><div class="number">${display(n)}<small>${unit}</small></div></article>`).join('');
 $('coverage').textContent=m.observed+' of '+m.total+' positions have health readings.';
}});
ws.start().catch(onError);

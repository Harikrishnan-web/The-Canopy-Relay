const leaf=(x,y,angle,size,color)=>`<g transform="translate(${x} ${y}) rotate(${angle}) scale(${size})"><path d="M0 0Q6 -14 23 -10Q18 4 0 0" fill="${color}"/><path d="M1 0L18 -8" stroke="#34654c" stroke-width=".9" fill="none"/></g>`;
function tomato(p){
 const young=p.stage==='sapling', weak=p.health!==null&&p.health<55;
 const a=weak?'#a39644':'#53965b', b=weak?'#bbb563':'#83b968';
 const leaves=[[48,67,185,1.05],[49,58,3,1.05],[48,47,198,.97],[52,41,-11,.9],[51,32,207,.8],[52,25,-20,.72]];
 const fruit=(x,y,r)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="#ec654e" stroke="#ba4d39"/><path d="M${x-4} ${y-r+1}l3 1 1 -4 1 4 4 -1 -4 3Z" fill="#426f47"/><circle cx="${x-2}" cy="${y-1}" r="1.2" fill="#ffc4a2"/>`;
 return `<ellipse cx="50" cy="99" rx="26" ry="3" fill="#293f2d" opacity=".12"/><g class="foliage" transform="rotate(${weak?9:0} 50 77)"><g transform="${young?'translate(23 42) scale(.54)':''}"><path d="M50 79Q44 59 51 42T52 20" stroke="#44754d" stroke-width="3.2" fill="none"/>${leaves.slice(0,young?4:6).map(([x,y,r,s],i)=>leaf(x,y,r+(weak?12:0),s,i%2?a:b)).join('')}${p.stage==='fruiting'?fruit(39,55,7)+fruit(60,48,6)+fruit(65,61,7):''}</g></g><path d="M33 77h34l-5 18q-12 5-24 0Z" fill="#c18d6e"/><path d="M48 78h18l-5 17q-6 2-13 2Z" fill="#ad7559"/><rect x="31" y="73" width="38" height="7" rx="2" fill="#dbac8d"/>`;
}
const crops={tomato};
export function plantArt(p){return `<svg class="plant-art" viewBox="0 0 100 106" aria-hidden="true">${(crops[p.species]||(()=>'<path d="M50 85V45q-24 0-25-23 25 1 25 23 3-22 26-25-2 22-26 25" fill="#779a68" stroke="#547d57"/>'))(p)}</svg>`;}
export function rackArt(){
 const point=(x,y,z)=>[62+x*43+y*19,113+x*13-y*12-z*40];
 const pts=(arr)=>arr.map(a=>point(...a).join(',')).join(' ');
 const line=(a,b)=>`<polyline points="${pts([a,b])}" fill="none" stroke="#a0bea4" stroke-width="2.5"/>`;
 let out='';
 for(const z of [0,1,2]){
 out+=`<polygon points="${pts([[0,0,z],[4,0,z],[4,2,z],[0,2,z]])}" fill="#456859" stroke="#b6cbb2"/>`;
 for(let x=.4;x<4;x+=.8)for(const y of [1.48,.4]){const [a,b]=point(x,y,z);out+=`<g transform="translate(${a} ${b})"><path d="M-5 -4h10L3 1h-6Z" fill="#c4a082"/><path d="M0 -4v-12m0 7q-9 0-9-7 9 0 9 7m0-3q7-9 10-6-2 7-10 6" fill="#9aca83" stroke="#9aca83"/>${z===2||x>2?'<circle cx="3" cy="-8" r="2.4" fill="#fa8765"/>':''}</g>`;}
 out+=`<polygon points="${pts([[0,0,z],[4,0,z],[4,0,z-.09],[0,0,z-.09]])}" fill="#9db69f"/>`;
 }
 for(const [x,y] of [[0,0],[4,0],[4,2]])out+=line([x,y,-.24],[x,y,2.48]);
 out+=line([0,0,2.48],[4,0,2.48])+line([4,0,2.48],[4,2,2.48]);
 return `<svg class="rack" viewBox="0 -10 330 210" aria-hidden="true">${out}</svg>`;
}
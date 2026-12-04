const $ = id => document.getElementById(id);
const read = id => JSON.parse($(id).textContent);
const {features} = read('data');
const basemap = read('basemap');
const neighborhoods = basemap.neighborhoods;
const neighborhoodZoom = 13.5;
const guide = read('guide');
const cards = new Map(guide.cards.map(card => [card.id,card]));
const featuresById = new Map(features.map(feature => [feature.properties.id,feature]));
const toLatLng = ([lon,lat]) => [lat,lon];
const districtName = name => name === '浦东' ? '浦东新区' : name+'区';
const map = L.map('map',{zoomSnap:.25,minZoom:9,maxZoom:18,scrollWheelZoom:false,zoomAnimation:false})
  .setView([31.22,121.44],12);
map.attributionControl.setPrefix(false);
map.attributionControl.addAttribution('© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>');
L.control.scale({imperial:false,maxWidth:80}).addTo(map);
map.createPane('basemap').style.zIndex = 230;
map.createPane('roads').style.zIndex = 425;
const baseStroke = {interactive:false,pane:'basemap',smoothFactor:1.2};
const detailBasemap = L.layerGroup();
const lines = (values,style,group=map) => {
  if(values?.length) L.polyline(values.map(line=>line.map(toLatLng)),{...baseStroke,...style}).addTo(group);
};
const polygons = (values,style,group=map) => {
  if(values?.length) L.polygon(values.map(line=>[line.map(toLatLng)]),{...baseStroke,...style}).addTo(group);
};
polygons(basemap.districtBounds,{color:'#c7c7b7',weight:.65,opacity:.6,fill:false});
polygons(basemap.parks,{stroke:false,fillColor:'#dce8d8',fillOpacity:.8});
polygons(basemap.waterAreas,{stroke:false,fillColor:'#b8d8e1',fillOpacity:1});
lines(basemap.roads.local,{color:'#ddd9ce',weight:.65,opacity:.65});
lines(basemap.roads.minor,{color:'#d1cdc0',weight:1,opacity:.85});
lines(basemap.roads.major,{color:'#b9b7aa',weight:1.25,opacity:.9});
lines(basemap.water,{color:'#9ec9d6',weight:2.4,opacity:.9});
polygons(neighborhoods.parks,{stroke:false,fillColor:'#dce8d8',fillOpacity:1},detailBasemap);
polygons(neighborhoods.waterAreas,{stroke:false,fillColor:'#b1d3de',fillOpacity:1},detailBasemap);
lines(neighborhoods.water,{color:'#8cbfce',weight:2.6,opacity:.9},detailBasemap);
lines(neighborhoods.paths,{color:'#c0bba9',weight:.85,opacity:.82,dashArray:'2 3'},detailBasemap);
lines(neighborhoods.streets,{color:'#c3bfaf',weight:1.35,opacity:.94},detailBasemap);
lines(neighborhoods.arterials,{color:'#a9a596',weight:2,opacity:.9},detailBasemap);
const labels = L.layerGroup().addTo(map);
const roads = L.featureGroup().addTo(map);
const pins = L.layerGroup().addTo(map);
const layers = new Map();
let selection = guide.cards[0]?.id ?? features[0].properties.id;
let activePhoto = 0;

function make(tag,text='',className=''){
  const node = document.createElement(tag);
  node.textContent = text;
  if(className) node.className = className;
  return node;
}
function link(text,url,style=''){
  const a=make('a',text,style);
  a.href=url;
  a.target='_blank';
  a.rel='noopener noreferrer';
  return a;
}
function button(text,callback){
  const item=make('button',text);
  item.type='button';
  item.addEventListener('click',callback);
  return item;
}
const announcementYear = 2026;
const dayMs = 86400000;
const shanghaiDate = new Intl.DateTimeFormat('en-CA',{
  timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'
});
const planDate = day=>Date.UTC(announcementYear,11,day);
function calendarAt(now){
  const parts=Object.fromEntries(shanghaiDate.formatToParts(now).map(({type,value})=>[type,value]));
  const today=Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day));
  const weekday=new Date(today).getUTCDay()||7;
  const saturday=today+(6-weekday)*dayMs;
  return {today,saturday,sunday:saturday+dayMs};
}
let calendar=calendarAt(new Date());
let dateRefreshTimer;
const shortDate = date=>(date.getUTCMonth()+1)+'月'+date.getUTCDate()+'日';
function weekendLabel(){
  const saturday=new Date(calendar.saturday);
  const sunday=new Date(calendar.sunday);
  const year=saturday.getUTCFullYear()===announcementYear?'':saturday.getUTCFullYear()+'年';
  return year+(saturday.getUTCMonth()===sunday.getUTCMonth() ?
    (saturday.getUTCMonth()+1)+'月'+saturday.getUTCDate()+'–'+sunday.getUTCDate()+'日' :
    shortDate(saturday)+'–'+shortDate(sunday));
}
function plannedOn(p,day){
  return planDate(p.first)<=day && day<=planDate(p.last);
}
function dateStatus(p){
  const period=announcementYear+'年12月'+p.first+'日–'+p.last+'日';
  if(plannedOn(p,calendar.today)) return period+' · 今天在计划期';
  const daysUntilStart=(planDate(p.first)-calendar.today)/dayMs;
  return period+(daysUntilStart>0?' · '+daysUntilStart+' 天后开始':' · 计划已结束');
}
function distance(m){
  return m>=1000?(m/1000).toFixed(1)+' 公里':Math.round(m/10)*10+' 米';
}
function walk(m){
  return '步行约 '+Math.max(2,Math.round(m/75))+' 分钟';
}
function routeUrl(name){
  const url = new URL('https://uri.amap.com/search');
  url.search = new URLSearchParams({keyword:name,city:'上海',callnative:'1'});
  return url.toString();
}
const weekendStates = [
  {label:'周末无计划',color:'#96988e'},
  {label:'仅周六在计划期',color:'#326d91'},
  {label:'仅周日在计划期',color:'#577a39'},
  {label:'周六、周日均在计划期',color:'#b4431e'},
];
function weekendState(p){
  return Number(plannedOn(p,calendar.saturday))+2*Number(plannedOn(p,calendar.sunday));
}
function legendSwatch(state,dashed=false){
  const swatch=make('i','',dashed?'dashed':'');
  swatch.style.color=weekendStates[state].color;
  swatch.setAttribute('aria-hidden','true');
  return swatch;
}
function renderLegend(){
  const legend=$('legend');
  legend.replaceChildren();
  legend.setAttribute('aria-label',weekendLabel()+'路段计划图例');
  const states=new Set(features.map(f=>weekendState(f.properties)));
  for(const state of [3,1,2,0]){
    if(!states.has(state)) continue;
    const item=make('span','', 'legend-state');
    item.append(legendSwatch(state),weekendStates[state].label);
    legend.append(item);
  }
  const approxStates=new Set(features.filter(f=>f.properties.approx).map(f=>weekendState(f.properties)));
  if(approxStates.size){
    const uncertain=make('span');
    uncertain.append(...Array.from(approxStates,state=>legendSwatch(state,true)),'端点约略');
    legend.append(uncertain);
  }
}
function style(p,on){
  return {pane:'roads',color:weekendStates[weekendState(p)].color,weight:on?7:4.5,opacity:1,
    dashArray:p.approx?'6 6':null,lineCap:p.approx?'butt':'round'};
}
for(const f of features){
  const p=f.properties;
  const road=L.geoJSON(f,{style:style(p,false)});
  road.on('click',()=>choose(p.id,{focusRoad:map.getZoom()<neighborhoodZoom}));
  road.bindTooltip(p.name);
  layers.set(p.id,road);
  roads.addLayer(road);
}
function divMarker(coordinates,html,cls,size,options={}){
  return L.marker(toLatLng(coordinates),{
    icon:L.divIcon({className:cls,html,iconSize:size}),
    interactive:false,keyboard:false,...options
  });
}
const neighborhoodLabelPriority = {river:1,lake:1,park:2,station:2,arterial:3,street:4};
function labelOverlaps(placed,point,halfWidth){
  return placed.some(other=>Math.abs(other.point.x-point.x)<other.halfWidth+halfWidth+9 &&
    Math.abs(other.point.y-point.y)<22);
}
function drawOverviewLabels(){
  const bounds=map.getBounds();
  const placed=[];
  for(const label of basemap.labels){
    if(map.getZoom()<11 && label.category==='water') continue;
    const position=toLatLng(label.coordinates);
    if(!bounds.contains(position)) continue;
    const point=map.latLngToContainerPoint(position);
    const halfWidth=label.name.length*6;
    if(labelOverlaps(placed,point,halfWidth)) continue;
    const text=make('span',label.name,label.category==='water'?'river-label':'');
    divMarker(label.coordinates,text,'map-label',[66,18],{zIndexOffset:-1000}).addTo(labels);
    placed.push({point,halfWidth});
  }
}
function nearestRoutePoint(points,center){
  let nearest;
  let distance=Infinity;
  for(let i=1;i<points.length;i++){
    const point=L.LineUtil.closestPointOnSegment(center,points[i-1],points[i]);
    const candidate=center.distanceTo(point);
    if(candidate<distance){
      nearest=point;
      distance=candidate;
    }
  }
  return nearest;
}
function drawNeighborhoodLabels(){
  const size=map.getSize();
  const bounds=map.getBounds();
  const center=size.divideBy(2);
  const selected=featuresById.get(selection);
  const labelData=[...neighborhoods.labels];
  const related=new Set();
  if(selected){
    const {name,start,end}=selected.properties;
    related.add(start).add(end);
    const points=selected.geometry.coordinates.map(position=>map.latLngToContainerPoint(toLatLng(position)));
    const {lng,lat}=map.containerPointToLatLng(nearestRoutePoint(points,center));
    labelData.unshift({name,category:'selected-road',coordinates:[lng,lat]});
  }
  const candidates=[];
  for(const label of labelData){
    if(!bounds.contains(toLatLng(label.coordinates))) continue;
    const point=map.latLngToContainerPoint(toLatLng(label.coordinates));
    const halfWidth=Math.max(18,label.name.length*6+4);
    if(point.x-halfWidth<12 || point.x+halfWidth>size.x-12 || point.y<55 || point.y>size.y-58) continue;
    const rank=label.category==='selected-road'?-1:related.has(label.name)?0:neighborhoodLabelPriority[label.category];
    candidates.push({label,point,halfWidth,score:rank*2000+point.distanceTo(center)});
  }
  candidates.sort((a,b)=>a.score-b.score);
  const placed=[];
  const usedNames=new Set();
  for(const {label,point,halfWidth} of candidates){
    if(usedNames.has(label.name)) continue;
    if(labelOverlaps(placed,point,halfWidth)) continue;
    const text=make('span',label.name,label.category+'-label');
    divMarker(label.coordinates,text,'map-label neighborhood-label',[halfWidth*2,18],{zIndexOffset:-1000}).addTo(labels);
    usedNames.add(label.name);
    placed.push({point,halfWidth});
  }
}
function drawLabels(){
  labels.clearLayers();
  if(map.getZoom()>=neighborhoodZoom){
    map.addLayer(detailBasemap);
    drawNeighborhoodLabels();
  }else{
    map.removeLayer(detailBasemap);
    drawOverviewLabels();
  }
}
map.on('moveend',drawLabels);
drawLabels();
function renderPhotoRoutes(){
  const group=$('route-buttons');
  for(const card of guide.cards){
    const control=button(card.label,()=>{
      choose(card.id,{focusRoad:true});
    });
    control.dataset.roadId=String(card.id);
    control.setAttribute('aria-label','查看'+card.label+'实拍和机位');
    control.setAttribute('aria-pressed',String(selection===card.id));
    group.append(control);
  }
}
function updateRoadStyles(){
  for(const f of features){
    const p=f.properties;
    layers.get(p.id).setStyle(style(p,p.id===selection));
  }
  layers.get(selection)?.bringToFront();
}
function focusRoad(id){
  const bounds=layers.get(id).getBounds();
  const size=map.getSize();
  const maxZoom=size.x<540?15:15.5;
  const zoom=Math.min(maxZoom,map.getBoundsZoom(bounds,false,[116,160]));
  const topLeft=map.project(bounds.getNorthWest(),zoom);
  const bottomRight=map.project(bounds.getSouthEast(),zoom);
  const points=featuresById.get(id).geometry.coordinates.map(position=>map.project(toLatLng(position),zoom));
  const nearest=nearestRoutePoint(points,topLeft.add(bottomRight).divideBy(2));
  // Start close to the route without cutting off its endpoints.
  const available=size.divideBy(2).subtract([24,46]);
  const center=L.point(
    Math.max(bottomRight.x-available.x,Math.min(nearest.x,topLeft.x+available.x)),
    Math.max(bottomRight.y-available.y,Math.min(nearest.y,topLeft.y+available.y))
  );
  map.setView(map.unproject(center,zoom),zoom,{animate:false});
}
function initialCore(){
  const collection = features.filter(f=>['黄浦','徐汇','长宁','静安','虹口','杨浦','普陀','浦东'].includes(f.properties.district));
  if(collection.length) map.fitBounds(L.featureGroup(collection.map(f=>layers.get(f.properties.id))).getBounds(),
    {padding:[26,32],maxZoom:12.5,animate:false});
  else map.setView([31.22,121.44],12);
}
function choose(id,options={}){
  if(!featuresById.has(id)) return;
  selection=id;
  activePhoto=0;
  updateRoadStyles();
  for(const control of $('route-buttons').children){
    control.setAttribute('aria-pressed',String(Number(control.dataset.roadId)===id));
  }
  renderDetail();
  if(options.focusRoad) focusRoad(id);
  else drawLabels();
}
function renderPhotos(card){
  const block=$('photo-block');
  block.replaceChildren();
  if(!card?.photos?.length){
    block.append(make('p','这段路暂未收录可核对的实拍。','photo-unavailable'));
    return;
  }
  const photo=card.photos[activePhoto];
  const figure=make('figure');
  const image=make('img','','photo');
  image.referrerPolicy='no-referrer';
  image.src=photo.image;
  image.alt=photo.label;
  figure.append(image);
  const caption=make('figcaption',photo.when+' · '+photo.label+' · ');
  caption.append(link(photo.credit||'查看原文',photo.source));
  figure.append(caption);
  block.append(figure);
  if(card.photos.length>1){
    const tabs=make('div','','photo-tabs');
    tabs.setAttribute('aria-label','切换现场照片');
    card.photos.forEach((item,index)=>{
      const control=button(item.label,()=>{activePhoto=index;renderPhotos(card);});
      control.setAttribute('aria-pressed',String(index===activePhoto));
      tabs.append(control);
    });
    block.append(tabs);
  }
}
function showSpot(spot,control){
  pins.clearLayers();
  for(const button of $('spots').querySelectorAll('button')) {
    button.setAttribute('aria-pressed',String(button===control));
  }
  map.setView(toLatLng(spot.coordinate),Math.max(map.getZoom(),16),{animate:false});
  divMarker(spot.coordinate,'','spot-icon',[14,14],{zIndexOffset:100})
    .bindTooltip(make('span',spot.name),{direction:'top',offset:[0,-8],permanent:true})
    .addTo(pins);
}
function renderDetail(){
  const f=featuresById.get(selection);
  if(!f) return;
  const p=f.properties;
  const card=cards.get(selection);
  $('area').textContent=districtName(p.district)+(card?.neighborhood?' · '+card.neighborhood:'');
  $('road-name').textContent=p.name;
  $('date-status').textContent=dateStatus(p);
  $('description').textContent=card?.summary||p.start+' → '+p.end+' · 约 '+distance(p.length);
  renderPhotos(card);
  $('spots-section').hidden=!card?.spots?.length;
  $('spots').replaceChildren();
  pins.clearLayers();
  for(const spot of card?.spots||[]){
    const row=make('div','','spot');
    const text=make('span');
    text.append(make('strong',spot.name),make('small',spot.note));
    row.append(text);
    const actions=make('div','','spot-actions');
    if(spot.coordinate){
      const control=button('地图定位',()=>showSpot(spot,control));
      control.setAttribute('aria-pressed','false');
      control.setAttribute('aria-label','在地图上定位'+spot.name);
      actions.append(control);
    }
    const nav=link('高德地图',spot.navUrl||routeUrl(spot.name));
    nav.setAttribute('aria-label','在高德查看'+spot.name);
    actions.append(nav);
    row.append(actions);
    $('spots').append(row);
  }
  $('nearby-section').hidden=!card?.nearby;
  $('nearby').replaceChildren();
  if(card?.nearby) $('nearby').append(make('p',card.nearby));
  const visit=$('visit');
  visit.replaceChildren(make('h3','怎么到'));
  visit.append(make('p',p.start+' → '+p.end+' · 约 '+distance(p.length)+' · '+walk(p.length)));
  if(card?.transit) visit.append(make('p',card.transit));
  visit.append(make('p','沿路树种 · '+p.trees));
  if(p.approx) visit.append(make('p',p.approx));
  visit.append(link('在高德找起点',card?.navUrl||routeUrl(p.name+'与'+p.start+'交叉口'),'nav'));
  if(card?.source) visit.append(link('机位与路线来源',card.source,'link'));
}
function renderSchedule(){
  const weekendCount=features.filter(f=>weekendState(f.properties)).length;
  $('count').textContent=announcementYear+' 年公告 · '+features.length+' 条路段';
  $('schedule').textContent=weekendLabel()+' · '+(weekendCount?
    weekendCount+' 条在计划期':'无计划路段');
  $('date-status').textContent=dateStatus(featuresById.get(selection).properties);
  updateRoadStyles();
  renderLegend();
}
function refreshCalendar(){
  const now=new Date();
  const next=calendarAt(now);
  if(next.today!==calendar.today){
    calendar=next;
    renderSchedule();
  }
  clearTimeout(dateRefreshTimer);
  const nextMidnight=next.today+dayMs-8*60*60*1000;
  dateRefreshTimer=setTimeout(refreshCalendar,Math.max(100,nextMidnight-now.getTime()+100));
}
$('core').onclick=initialCore;
function showCity(){
  const bounds=roads.getBounds();
  if(bounds.isValid()) map.fitBounds(bounds,{padding:[26,32],maxZoom:13,animate:false});
}
$('reset').onclick=showCity;
new ResizeObserver(()=>map.invalidateSize({pan:false})).observe($('map'));
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden) refreshCalendar();
});
renderPhotoRoutes();
renderDetail();
renderSchedule();
showCity();
refreshCalendar();

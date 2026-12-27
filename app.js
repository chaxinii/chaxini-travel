"use strict";
const $ = id => document.getElementById(id);
const CATEGORIES = {
  breakfast:{name:"Kahvaltı",color:"#db8a36",glyph:"☀"},
  cafe:{name:"Kafe",color:"#b28b36",glyph:"☕"},
  restaurant:{name:"Restoran",color:"#ce6550",glyph:"♨"},
  market:{name:"Market",color:"#d86baf",glyph:"🛒"},
  doner:{name:"Döner",color:"#88563b",glyph:"🥙"},
  historical:{name:"Tarihi",color:"#737b83",glyph:"▥"},
  personal:{name:"Kişisel",color:"#577db8",glyph:"★"},
  hotel:{name:"Otel",color:"#263b35",glyph:"⌂"},
  station:{name:"Tren istasyonu",color:"#525f72",glyph:"▣"},
  airport:{name:"Havalimanı",color:"#525f72",glyph:"✈"}
};
const fixed = new Set(["hotel","station","airport"]);
const FILTERS = ["breakfast","cafe","restaurant","market","doner","historical","personal"];
const state = {cities:[],points:{},city:null,day:null,filter:"all",selected:null,position:null,route:null,routeResult:null,watch:null,request:0};
const STORAGE_KEY = "chaxini-travel.visited.v1";
let visited;
try {visited = new Set(JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]"));} catch {visited = new Set();}
const tile = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{
  maxZoom:19, noWrap:true, attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener">Hata bildir</a>'
});
const map=L.map("map",{zoomControl:true,attributionControl:true,maxBoundsViscosity:1,worldCopyJump:false,zoomSnap:0.5,zoomDelta:0.5});
tile.addTo(map);
let tileSuccess=0;
tile.on("loading",()=>{tileSuccess=0;});
tile.on("tileload",()=>{tileSuccess++;$("mapError").hidden=true;});
tile.on("load",()=>{$("mapError").hidden=tileSuccess>0;});
$("mapError").onclick=()=>{$("mapError").hidden=true;tile.redraw();};
const layers = L.layerGroup().addTo(map);
const locationLayer = L.layerGroup().addTo(map);
const routes = L.layerGroup().addTo(map);
let mask, toastTimer, lastFocus;
function toast(msg) {clearTimeout(toastTimer);$("toast").textContent=msg;$("toast").hidden=false;toastTimer=setTimeout(()=>$("toast").hidden=true,4500);}
function el(tag, cls, value) { const e=document.createElement(tag); if(cls)e.className=cls; if(value!==undefined)e.textContent=value;return e;}
function safeURL(v) {if(typeof v!=="string"||!v.trim())return null;try {const u=new URL(v,location.href); return ["https:","http:"].includes(u.protocol)?u.href:null;} catch{return null;}}
function link(label,url) {const u=safeURL(url); if(!u)return null; const a=el("a","link-button",label);a.href=u;a.target="_blank";a.rel="noopener";return a;}
function fmtDate(iso) {return new Intl.DateTimeFormat("tr-TR",{day:"numeric",month:"long",weekday:"short",timeZone:"UTC"}).format(new Date(iso+"T00:00:00Z"));}
function shortDate(iso) {const [y,m,d]=iso.split("-");return d+"."+m;}
function daysBetween(start,end) {let d=new Date(start+"T00:00:00Z");const all=[];while(d.toISOString().slice(0,10)<=end){all.push(d.toISOString().slice(0,10));d.setUTCDate(d.getUTCDate()+1);}return all;}
function cityDays(day){return state.cities.filter(c=>c.start<=day&&day<=c.end);}
function allDays(){return [...new Set(state.cities.flatMap(c=>daysBetween(c.start,c.end)))].sort();}
function setSelect(select, items, val) {select.replaceChildren(...items.map(([value,title])=>new Option(title,value)));select.value=val;}
function refreshSelectors(){
  setSelect($("daySelect"),allDays().map(day=>[day,fmtDate(day)]),state.day);
  setSelect($("citySelect"),state.cities.map(c=>[c.id,cityDays(state.day).includes(c)?c.name:c.name+" · "+shortDate(c.start)+"–"+shortDate(c.end)]),state.city.id);
  $("travelTitle").textContent=state.city.name+" · "+shortDate(state.city.start)+" – "+shortDate(state.city.end);
}
function selectDay(day){
  const choices=cityDays(day);if(!choices.length)return;
  state.day=day;
  // A transfer day keeps the selected city if it is still possible.
  setCity(choices.includes(state.city)?state.city:choices[choices.length-1],false);
}
function setCity(city,adjustDay=true){
  if(!city)return;
  const changed=state.city?.id!==city.id;
  if(adjustDay&&(!state.day||state.day<city.start||state.day>city.end))state.day=city.start;
  if(changed){closeDetail();state.request++; state.routeResult=null;clearRoute();state.city=city;state.filter="all";setCityMap();}
  else state.city=city;
  refreshSelectors();renderFilters();renderMarkers();renderTravel();renderLocation();
}
function setCityMap(){
  // Remove former bounds before fitting the new city's travel envelope.
  const bounds=L.latLngBounds(state.city.bounds);
  map.setMaxBounds(null);
  tile.options.bounds=bounds;
  map.setMinZoom(0);
  map.setMaxBounds(bounds);
  map.setView(state.city.center,state.city.zoom,{animate:false});
  map.setMinZoom(Math.max(1,map.getBoundsZoom(bounds,true)));
  map.setMaxBounds(bounds);
  tile.redraw();
  if(mask)mask.remove();
  const s=bounds.getSouth(),n=bounds.getNorth(),w=bounds.getWest(),e=bounds.getEast();
  if(!map.getPane("outside")){map.createPane("outside");map.getPane("outside").style.zIndex=350;map.getPane("outside").style.pointerEvents="none";}
  mask=L.polygon([[[-85,-180],[-85,180],[85,180],[85,-180]],[[s,w],[s,e],[n,e],[n,w]]],{pane:"outside",stroke:false,fillColor:"#e9eee9",fillOpacity:1,fillRule:"evenodd",interactive:false}).addTo(map);
}
function resetView(){if(!state.city)return;map.setView(state.city.center,Math.max(map.getMinZoom(),state.city.zoom),{animate:true});}
function renderFilters(){
  const container=$("filters");
  container.replaceChildren();
  for (const [id,label] of [["all","Tümü"],...FILTERS.map(k=>[k,CATEGORIES[k].name]),["visited","Gidildi"]]){
    const button=el("button","chip"+(state.filter===id?" active":""),label);
    button.type="button";button.setAttribute("aria-pressed",String(state.filter===id));
    if(id!=="all"){const dot=el("i");dot.style.setProperty("--cat",id==="visited"?"#25965b":CATEGORIES[id].color);button.prepend(dot);}
    button.onclick=()=>{state.filter=state.filter===id?"all":id;renderFilters();renderMarkers();};
    container.append(button);
  }
}
function markerSVG(point){
  const cat=CATEGORIES[point.category]||CATEGORIES.personal;
  const color=visited.has(point.id)&&!fixed.has(point.category)?"#269552":cat.color;
  if(point.category==="hotel")return '<svg viewBox="0 0 40 45" width="40" height="45"><path d="M20 43 15 35H5a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h30a3 3 0 0 1 3 3v25a3 3 0 0 1-3 3H25Z" fill="'+color+'" stroke="#fff" stroke-width="2"/><path d="M9 17 20 8l11 9v13H23v-8h-6v8H9Z" fill="white"/></svg>';
  return '<svg viewBox="0 0 34 42" width="34" height="42"><path d="M17 40C14 34 2 23 2 16a15 15 0 0 1 30 0c0 7-12 18-15 24Z" stroke="white" stroke-width="2" fill="'+color+'"/><text x="17" y="21" text-anchor="middle" font-family="Arial,sans-serif" font-size="16" fill="white" font-weight="bold">'+(visited.has(point.id)&&!fixed.has(point.category)?"✓":cat.glyph)+'</text></svg>';
}
function renderMarkers(){
  layers.clearLayers();if(!state.city)return;
  for (const p of state.points[state.city.id]||[]){
    if(!fixed.has(p.category)&&state.filter!=="all"&&(state.filter==="visited"?!visited.has(p.id):p.category!==state.filter))continue;
    const isHotel=p.category==="hotel";
    const icon=L.divIcon({className:"pin",html:markerSVG(p),iconSize:isHotel?[40,45]:[34,42],iconAnchor:isHotel?[20,43]:[17,40]});
    const marker=L.marker([p.lat,p.lon],{icon,title:p.name,alt:p.name,zIndexOffset:isHotel?400:fixed.has(p.category)?250:0,riseOnHover:true});
    marker.on("click",()=>openPlace(p));marker.bindTooltip(el("span","map-label",p.name),{direction:"top",offset:[0,-30]});marker.addTo(layers);
  }
}
function renderTravel(){
  const box=$("travelDetails");box.replaceChildren();if(!state.city)return;
  const points=state.points[state.city.id]||[];
  for(const [kind,id,day] of [["Varış",state.city.arrival,state.city.start],["Ayrılış",state.city.departure,state.city.end]]){
    const p=points.find(x=>x.id===id);if(!p)continue;
    const row=el("div","travel-row");const lbl=el("span","direction",kind);const btn=el("button","",p.name);
    btn.onclick=()=>{map.setView([p.lat,p.lon],Math.max(map.getMinZoom(),14));openPlace(p);};
    row.append(lbl,btn,el("small","",shortDate(day)));box.append(row);
  }
  const hotel=points.find(x=>x.category==="hotel");
  if(hotel){const row=el("div","travel-row");const b=el("button","",hotel.name);b.onclick=()=>{map.setView([hotel.lat,hotel.lon],15);openPlace(hotel);};row.append(el("span","direction","Otel"),b,el("small","","⌂"));box.append(row);}
  if(state.route){const row=el("div","travel-row");const b=el("button","",state.route.place.name);b.onclick=()=>openPlace(state.route.place);row.append(el("span","direction","Rota"),b,el("small","",minutes(state.route.itinerary.duration)));box.append(row);}
}
function toggleVisit(point,checked) {
  if(checked)visited.add(point.id);else visited.delete(point.id);
  try{localStorage.setItem(STORAGE_KEY,JSON.stringify([...visited]));}catch{toast("Tarayıcı depolaması kullanılamıyor.");}
  renderMarkers();
}
function closeDetail(){
  if(!$("detailBackdrop").hidden){$("detailBackdrop").hidden=true;state.selected=null;state.request++;if(lastFocus?.isConnected)lastFocus.focus?.();}
}
function infoRow(box,label,value){
  if(!value)return;
  const row=el("div","info-row");row.append(el("b","",label),el("span","",value));box.append(row);
}
function mapsDirection(p,mode){
  const params=new URLSearchParams({api:"1",destination:p.lat+","+p.lon,travelmode:mode});
  if(state.position)params.set("origin",state.position.lat+","+state.position.lng);
  return "https://www.google.com/maps/dir/?"+params;
}
function openPlace(p){
  lastFocus=document.activeElement;state.selected=p;state.request++;
  $("placeTitle").textContent=p.name;$("placeCategory").textContent=CATEGORIES[p.category]?.name||"Kişisel";
  const box=$("detailContent");box.replaceChildren();
  // Keep a visited control in the top-right of the place window; fixed hotels/transport cannot be hidden or marked.
  $("visitBox")?.remove();
  if(!fixed.has(p.category)){
    const lbl=el("label","visit-top","Gidildi");lbl.id="visitBox";const input=document.createElement("input");input.type="checkbox";input.checked=visited.has(p.id);input.onchange=()=>toggleVisit(p,input.checked);lbl.prepend(input);$("closeDetail").before(lbl);
  }
  if(Array.isArray(p.images)&&p.images.length){
    const photo=el("div","photos");
    for(let item of p.images){const url=safeURL(typeof item==="string"?item:item.url);if(!url)continue;const a=document.createElement("a");a.href=url;a.target="_blank";a.rel="noopener";const image=document.createElement("img");image.src=url;image.alt=p.name;image.loading="lazy";image.onerror=()=>a.remove();a.append(image);if(typeof item==="object"&&item.credit)a.append(el("small","source-note",item.credit));photo.append(a);}
    if(photo.childNodes.length)box.append(photo);
  }
  infoRow(box,"Adres",p.address);
  infoRow(box,"Saatler",p.opening_hours);
  infoRow(box,"Not",p.notes);
  if(!p.address&&!p.opening_hours&&!fixed.has(p.category))box.append(el("p","muted","Mekân ayrıntıları henüz eklenmedi."));
  const links=el("div","links");
  for(const [label,url] of [["Google Maps",p.google_maps_url],["Web sitesi",p.website],["Menü",p.menu_url],["Fotoğraflar",p.photos_url],["OpenStreetMap",p.osm_url]]){
    const a=link(label,url);if(a)links.append(a);
  }
  if(links.childNodes.length)box.append(links);
  if(p.source)box.append(el("p","source-note","Bilgi kaynağı: "+p.source));
  box.append(el("h3","section-title","Nasıl giderim?"));
  const requestBtn=el("button","route-button","Konumumdan rota oluştur");requestBtn.onclick=()=>requestRoute(p);
  const routeOutput=el("div");routeOutput.id="routeOutput";box.append(requestBtn,routeOutput);
  const ext=el("div","links");ext.append(link("Google Maps · Yürü",mapsDirection(p,"walking")),link("Google Maps · Toplu taşıma",mapsDirection(p,"transit")));box.append(ext);
  if(state.routeResult?.point.id===p.id&&Date.now()-state.routeResult.created<120000)displayResults(state.routeResult);
  $("detailBackdrop").hidden=false;$("detailBackdrop").querySelector(".detail").scrollTop=0;$("closeDetail").focus();
}
function withinCity(pos){return !!state.city&&L.latLngBounds(state.city.bounds).contains(pos);}
function renderLocation(){
  locationLayer.clearLayers();
  if(!state.position||!withinCity(state.position))return;
  const p=state.position;L.circle([p.lat,p.lng],{radius:Math.min(p.accuracy||25,1000),color:"#287ed1",weight:1,fillOpacity:.12,interactive:false}).addTo(locationLayer);
  L.circleMarker([p.lat,p.lng],{radius:8,color:"white",weight:3,fillColor:"#2179d4",fillOpacity:1,interactive:false}).addTo(locationLayer);
}
function savePosition(position){
  state.position={lat:position.coords.latitude,lng:position.coords.longitude,accuracy:position.coords.accuracy};
  $("locateBtn").classList.add("located");renderLocation();
}
function locationError(e){return e?.code===1?"Konum izni verilmedi. Telefon ayarlarından izin ver.":e?.code===3?"Konum alınamadı (zaman aşımı).":"Konum alınamadı. GPS ayarlarını kontrol et.";}
function getCurrentPosition(){
  if(!navigator.geolocation)return Promise.reject(new Error("Bu tarayıcı konum erişimini desteklemiyor."));
  return new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(p=>{savePosition(p);resolve(state.position);},e=>reject(new Error(locationError(e))),{enableHighAccuracy:true,timeout:15000,maximumAge:15000}));
}
function startWatch(){
  if(state.watch!==null||!navigator.geolocation)return;
  state.watch=navigator.geolocation.watchPosition(savePosition,()=>{}, {enableHighAccuracy:true,maximumAge:10000,timeout:20000});
}
function minutes(seconds){return Math.max(1,Math.ceil(seconds/60))+" dk";}
function duration(itinerary,requestedAt){
  return Math.max(itinerary.duration||0,Math.round((Date.parse(itinerary.endTime)-requestedAt)/1000)||0);
}
function distanceText(m){return m<1000?Math.round(m)+" m":(m/1000).toFixed(1).replace(".",",")+" km";}
function transitLeg(leg){return leg.mode!=="WALK";}
function routeLegName(leg){return leg.routeShortName||leg.routeLongName||leg.routeDisplayName||leg.mode;}
function placeName(place,p){return (place?.name==="START"?"Konumun":place?.name==="END"?p.name:place?.name)||"Durak";}
function niceMode(mode){return ({WALK:"Yürü",BUS:"Otobüs",TRAM:"Tramvay",SUBWAY:"Metro",SUBURBAN:"S-Bahn",RAIL:"Tren",REGIONAL_RAIL:"Bölgesel tren",HIGHSPEED_RAIL:"Hızlı tren",FERRY:"Vapur",COACH:"Otobüs"})[mode]||mode;}
function localTime(iso){try{return new Intl.DateTimeFormat("tr-TR",{hour:"2-digit",minute:"2-digit",timeZone:"Europe/Berlin"}).format(new Date(iso));}catch{return "";}}
async function requestRoute(p){
  const id=++state.request;const target=$("routeOutput");
  target.replaceChildren(el("p","route-loading","Konum alınıyor…"));
  try{
    const pos=await getCurrentPosition();if(id!==state.request||state.selected?.id!==p.id)return;
    if(!withinCity(pos))throw new Error("Konumun seçili şehir bölgesinde değil. Haritayı şehir dışına taşımadan Google Maps bağlantılarını kullanabilirsin.");
    startWatch();
    target.replaceChildren(el("p","route-loading","Yürüyüş ve toplu taşıma seçenekleri hesaplanıyor…"));
    const time=Date.now(), params=new URLSearchParams({fromPlace:pos.lat+","+pos.lng,toPlace:p.lat+","+p.lon,directModes:"WALK",transitModes:"TRANSIT",time:new Date(time).toISOString(),detailedTransfers:"true"});
    const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),25000);
    let response;
    try{response=await fetch("https://api.transitous.org/api/v5/plan?"+params,{signal:controller.signal});if(!response.ok)throw new Error("Rota servisi şu anda yanıt vermiyor ("+response.status+").");response=await response.json();}finally{clearTimeout(timeout);}
    if(id!==state.request||state.selected?.id!==p.id)return;
    const walk=(response.direct||[]).filter(i=>i.legs?.length&&i.legs.every(l=>l.mode==="WALK")).sort((a,b)=>a.duration-b.duration)[0];
    const transit=(response.itineraries||[]).filter(i=>i.legs?.some(transitLeg)).sort((a,b)=>duration(a,time)-duration(b,time))[0];
    const suitable=transit&&(!walk||(duration(walk,time)-duration(transit,time)>=300&&duration(transit,time)<duration(walk,time)*.85));
    state.routeResult={point:p,walk,transit:suitable?transit:null,created:time,origin:pos};
    displayResults(state.routeResult);
  }catch(e){if(id===state.request)target.replaceChildren(el("p","route-status",e.name==="AbortError"?"Rota servisi zaman aşımına uğradı.":e.message),el("p","muted","Google Maps bağlantılarından alternatif rotayı açabilirsin."));}
}
function displayResults(result){
  const target=$("routeOutput");if(!target)return;
  target.replaceChildren();
  for(const [itinerary,isTransit] of [[result.walk,false],[result.transit,true]]){
    if(!itinerary)continue;
    const card=el("div","route-card");const total=duration(itinerary,result.created);
    const walkDistance=itinerary.legs.filter(l=>l.mode==="WALK").reduce((sum,l)=>sum+(l.distance||0),0);
    card.append(el("strong","",isTransit?"Toplu taşıma · "+minutes(total):"Yürüyerek · "+minutes(itinerary.duration)));
    if(isTransit)card.append(el("p","",localTime(itinerary.startTime)+" – "+localTime(itinerary.endTime)+" · "+distanceText(walkDistance)+" yürüme"+(itinerary.transfers?" · "+itinerary.transfers+" aktarma":"")));
    else card.append(el("p","",distanceText(walkDistance)+" · Yaya güzergâhı"));
    if(isTransit){
      for(const leg of itinerary.legs){
        const row=el("div","step");const head=leg.mode==="WALK"?"Yürü · "+minutes(leg.duration):niceMode(leg.mode)+" "+routeLegName(leg)+" · "+localTime(leg.startTime)+" – "+localTime(leg.endTime);
        row.append(el("b","",head),el("span","",placeName(leg.from,result.point)+" → "+placeName(leg.to,result.point)));
        const stops=leg.intermediateStops||[];if(stops.length){const detail=document.createElement("details");detail.className="stops";detail.append(el("summary","","Ara duraklar ("+stops.length+")"));for(const stop of stops)detail.append(el("div","",stop.name||stop.stop?.name||"Durak"));row.append(detail);}
        card.append(row);
      }
    }else if(itinerary.legs[0]?.steps?.length){
      const details=el("details","stops");details.append(el("summary","","Yürüyüş adımları"));
      for(const step of itinerary.legs[0].steps.filter(s=>s.streetName)){details.append(el("div","",step.streetName+" · "+distanceText(step.distance||0)));}card.append(details);
    }
    const b=el("button","","Haritada göster");b.onclick=()=>drawRoute(result.point,itinerary,isTransit);card.append(b);target.append(card);
  }
  if(!result.walk&&!result.transit)target.append(el("p","route-status","Bu güzergâh için uygun rota bulunamadı."));
  if(result.walk&&!result.transit)target.append(el("p","muted","Yürüyüşe göre belirgin zaman kazandıran toplu taşıma seçeneği bulunamadı."));
  target.append(el("p","source-note","Kaynak: Transitous / OpenStreetMap. Tahmini süreler ve seferler değişebilir; rota güvenliği garanti edilmez."));
}
function decodePolyline(encoded,precision=5){
  if(!encoded)return [];let i=0,lat=0,lng=0;const coords=[],factor=10**precision;
  while(i<encoded.length){
    function read(){let value=0,shift=0,b;do{if(i>=encoded.length||shift>30)throw new Error("Geometri hatası");b=encoded.charCodeAt(i++)-63;value|=(b&31)<<shift;shift+=5;}while(b>=32);return value&1?~(value>>1):(value>>1);}
    lat+=read();lng+=read();coords.push([lat/factor,lng/factor]);
  }return coords;
}
function drawRoute(place,itinerary,isTransit){
  routes.clearLayers();const fits=[];
  for(const leg of itinerary.legs){
    let coordinates=[];try{coordinates=decodePolyline(leg.legGeometry?.points,leg.legGeometry?.precision??5);}catch{}
    // No fabricated straight-line route when the API does not supply geometry.
    if(coordinates.length>=2){
      const walking=leg.mode==="WALK";
      L.polyline(coordinates,{color:walking?"#226fc1":"#a55bdb",weight:walking?5:6,opacity:.9,dashArray:isTransit&&walking?"5 7":null}).addTo(routes);fits.push(...coordinates.filter(c=>withinCity(c)));
    }
    if(transitLeg(leg))for(const p of [leg.from,leg.to])if(p?.lat&&p?.lon&&withinCity([p.lat,p.lon])){
      L.circleMarker([p.lat,p.lon],{radius:5,color:"#fff",weight:2,fillColor:"#a55bdb",fillOpacity:1}).bindTooltip(el("span","",p.name||"Durak")).addTo(routes);
    }
  }
  if(!fits.length){toast("Rota geometrisi bulunamadı; adımları kullan.");return;}
  state.route={place,itinerary};$("clearRoute").hidden=false;
  closeDetail();renderTravel();map.fitBounds(L.latLngBounds(fits),{paddingTopLeft:[30,175],paddingBottomRight:[30,90],maxZoom:16});
  toast(isTransit?"Toplu taşıma ve yürüyüş rotası gösteriliyor.":"Yürüyüş rotası gösteriliyor.");
}
function clearRoute(){routes.clearLayers();state.route=null;$("clearRoute").hidden=true;renderTravel();}
$("collapseBtn").onclick=()=>{const hide=!$("filters").hidden;$("filters").hidden=hide;$("topPanel").classList.toggle("compact",hide);$("collapseBtn").textContent=hide?"⌄":"⌃";$("collapseBtn").setAttribute("aria-expanded",String(!hide));};
$("travelToggle").onclick=()=>{const open=$("travelDetails").hidden;$("travelDetails").hidden=!open;$("travelToggle").setAttribute("aria-expanded",String(open));$("travelArrow").textContent=open?"⌄":"⌃";};
$("citySelect").onchange=e=>setCity(state.cities.find(c=>c.id===e.target.value));
$("daySelect").onchange=e=>selectDay(e.target.value);
$("resetView").onclick=resetView;
$("locateBtn").onclick=async()=>{try{const p=await getCurrentPosition();startWatch();if(!withinCity(p))toast("Konumun seçili şehir dışında.");else map.setView([p.lat,p.lng],Math.max(map.getZoom(),15));}catch(e){toast(e.message);}};
$("clearRoute").onclick=clearRoute;
$("closeDetail").onclick=closeDetail;
$("detailBackdrop").onclick=e=>{if(e.target===$("detailBackdrop"))closeDetail();};
document.addEventListener("keydown",e=>{if(e.key==="Escape"){closeDetail();$("installHelp").hidden=true;}});
let installPrompt;
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installPrompt=e;$("installBtn").hidden=false;});
if(!window.matchMedia("(display-mode: standalone)").matches&&!navigator.standalone)$("installBtn").hidden=false;
$("installBtn").onclick=async()=>{if(installPrompt){await installPrompt.prompt();installPrompt=null;}else $("installHelp").hidden=false;};
$("closeInstall").onclick=()=>$("installHelp").hidden=true;
$("installHelp").onclick=e=>{if(e.target===$("installHelp"))$("installHelp").hidden=true;};
map.on("resize",()=>{if(state.city){map.setMinZoom(0);map.setMinZoom(Math.max(1,map.getBoundsZoom(L.latLngBounds(state.city.bounds),true)));}});
async function loadJSON(path){const response=await fetch(path);if(!response.ok)throw new Error(path+" yüklenemedi");return response.json();}
async function init(){
  try{
    const travel=await loadJSON("data/travel.json");state.cities=travel.cities;
    await Promise.all(state.cities.map(async c=>{state.points[c.id]=await loadJSON("data/"+c.id+".json");}));
    const days=allDays(), today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Berlin",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
    state.day=days.includes(today)?today:days[0];setCity(cityDays(state.day)[0],false);
  }catch(e){toast("Gezi verileri yüklenemedi. Uygulamayı HTTPS veya yerel sunucuda aç: "+e.message);}
}
init();
if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(console.warn));

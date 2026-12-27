"""Chaxini Travel – bağımsız yer editörü (Python 3, Tkinter)."""
import json
import re
import threading
import time
import unicodedata
import uuid
import webbrowser
from pathlib import Path
from urllib.parse import urlparse, unquote, parse_qs, urlencode, quote
from urllib.request import Request, build_opener, HTTPRedirectHandler, urlopen
from urllib.error import HTTPError
import tkinter as tk
from tkinter import ttk, filedialog, messagebox

CITIES = {
    "Berlin": ("berlin", (52.32, 13.17, 52.67, 13.72)),
    "Bremen": ("bremen", (53.015, 8.69, 53.19, 8.96)),
    "Amsterdam": ("amsterdam", (52.29, 4.73, 52.46, 5.02)),
    "Köln": ("koln", (50.80, 6.79, 51.09, 7.25)),
}
CATEGORIES = {"Kahvaltı":"breakfast", "Kafe":"cafe", "Restoran":"restaurant",
              "Tarihi yer":"historical", "Kişisel yer":"personal", "Otel":"hotel",
              "Tren istasyonu":"station", "Havalimanı":"airport"}
PAIR = r"(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)"

def google_host(url):
    p = urlparse(url)
    host = p.hostname or ""
    return p.scheme == "https" and bool(
        host in ("maps.app.goo.gl", "goo.gl") or
        re.fullmatch(r"(?:[a-z0-9-]+\.)*google\.(?:com|de|nl|com\.tr|co\.uk|be|fr)", host)
    )

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def expand_maps_link(url):
    if not google_host(url):
        raise ValueError("Geçerli bir HTTPS Google Maps bağlantısı gir.")
    # Only follow the redirect itself; do not read or scrape a Google Maps listing.
    opener = build_opener(NoRedirect())
    for _ in range(7):
        host = urlparse(url).hostname
        if host not in ("maps.app.goo.gl", "goo.gl"):
            return url
        try:
            with opener.open(Request(url, method="HEAD", headers={"User-Agent":"ChaxiniTravelPlaceEditor/1.0"}), timeout=12) as response:
                location = response.headers.get("Location")
        except HTTPError as exc:
            if exc.code not in (301, 302, 303, 307, 308):
                raise ValueError("Kısa bağlantı çözümlenemedi. Google Maps'ten uzun bağlantıyı veya koordinatı kopyala.") from exc
            location = exc.headers.get("Location")
        if not location or not google_host(location):
            raise ValueError("Google Maps uzun bağlantısı alınamadı.")
        url = location
    raise ValueError("Çok fazla yönlendirme.")

def extract_coordinates(url):
    url = unquote(url)
    # A map's @lat,lon is a viewport centre and NOT necessarily the selected POI.
    pair = re.search(r"!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)", url)
    if pair:
        return float(pair.group(1)), float(pair.group(2)), True
    q = parse_qs(urlparse(url).query)
    for key in ("query", "q", "destination", "ll"):
        for value in q.get(key, []):
            match=re.fullmatch(PAIR, value.strip())
            if match:
                return float(match.group(1)), float(match.group(2)), key != "ll"
    pair = re.search("@"+PAIR, url)
    if pair:
        return float(pair.group(1)), float(pair.group(2)), False
    raise ValueError("Bağlantıda koordinat yok. Google Maps'te noktaya sağ tıklayıp koordinatları kopyala.")

def normalize(text):
    return "".join(c for c in unicodedata.normalize("NFKD", text.casefold()) if c.isalnum())

def get_osm_tags(name, lat, lon):
    # Single user-triggered, narrow radius query. No bulk data downloads.
    escaped=json.dumps(name, ensure_ascii=False)
    query=f'[out:json][timeout:15];nwr(around:150,{lat:.7f},{lon:.7f})["name"={escaped}];out center tags;'
    req=Request("https://overpass-api.de/api/interpreter",data=urlencode({"data":query}).encode(),
                headers={"User-Agent":"ChaxiniTravelPlaceEditor/1.0","Accept":"application/json"})
    with urlopen(req, timeout=22) as response:
        results=json.load(response).get("elements", [])
    if not results:
        raise ValueError("OSM'de aynı isimde eşleşme bulunamadı. Alanları manuel doldurabilirsin.")
    def distance(item):
        center=item.get("center", item)
        return (center.get("lat",lat)-lat)**2+(center.get("lon",lon)-lon)**2
    best=min(results,key=distance)
    tags=best.get("tags",{})
    address=" ".join(x for x in (tags.get("addr:street"),tags.get("addr:housenumber")) if x)
    postal=" ".join(x for x in (tags.get("addr:postcode"),tags.get("addr:city")) if x)
    address=", ".join(x for x in (address,postal) if x)
    photos=tags.get("wikimedia_commons","")
    if photos.startswith(("File:", "Category:")):
        photos="https://commons.wikimedia.org/wiki/"+quote(photos.replace(" ","_"),safe=":")
    else:
        photos=""
    return {"address":address,"opening_hours":tags.get("opening_hours",""),
            "website":tags.get("website") or tags.get("contact:website",""),
            "menu_url":tags.get("menu") or tags.get("contact:menu",""),
            "photos_url":photos,"osm_url":f"https://www.openstreetmap.org/{best['type']}/{best['id']}",
            "source":"© OpenStreetMap contributors (ODbL)"}

def make_point(city, name, category, url, lat, lon, **extra):
    if not name.strip() or not url.strip():
        raise ValueError("İsim ve Google Maps bağlantısı gerekli.")
    if not google_host(url):
        raise ValueError("Google Maps bağlantısı geçerli değil.")
    city_id,bounds=CITIES[city]
    s,w,n,e=bounds
    if not (s<=lat<=n and w<=lon<=e):
        raise ValueError(f"Koordinat {city} harita sınırlarının dışında. Şehir veya koordinatı kontrol et.")
    d={"id":city_id+"-"+uuid.uuid4().hex[:12],"name":name.strip(),"category":CATEGORIES[category],
       "lat":lat,"lon":lon,"google_maps_url":url.strip()}
    d.update({k:v for k,v in extra.items() if v})
    return d

def append_point(folder, city, point):
    path=Path(folder)/(CITIES[city][0]+".json")
    if path.exists():
        data=json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(data,list):
            raise ValueError(f"{path.name} bir JSON listesi değil.")
    else:
        data=[]
    for existing in data:
        if normalize(existing.get("name",""))==normalize(point["name"]) and abs(existing["lat"]-point["lat"])<0.0003 and abs(existing["lon"]-point["lon"])<0.0003:
            raise ValueError("Bu mekân dosyada zaten var.")
    data.append(point)
    temp=path.with_suffix(".json.tmp")
    temp.write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    temp.replace(path)
    return path

class Editor:
    def __init__(self, root):
        self.root=root
        root.title("Chaxini Travel – Place Editor")
        root.geometry("770x800")
        root.minsize(540,560)
        icon=Path(__file__).resolve().parent.parent/"icons"/"icon-192.png"
        if icon.exists():
            root.iconphoto(True,tk.PhotoImage(file=str(icon)))
        self.vars={k:tk.StringVar() for k in ("city","name","category","url","lat","lon","address","hours","website","menu","photos","image","credit","notes","folder")}
        self.vars["city"].set("Berlin");self.vars["category"].set("Kafe")
        default_folder=Path(__file__).resolve().parent.parent/"data"
        if default_folder.is_dir():self.vars["folder"].set(str(default_folder))
        self.osm_data={};self.last_osm=0;self.point=None
        self.status=tk.StringVar(value="Bir Google Maps bağlantısı yapıştır.")
        style=ttk.Style();style.configure("TButton",padding=6);style.configure("Title.TLabel",font=("Segoe UI",18,"bold"))
        outer=ttk.Frame(root,padding=16);outer.pack(fill="both",expand=True)
        ttk.Label(outer,text="Chaxini Travel",style="Title.TLabel").pack(anchor="w",pady=(0,10))
        canvas=tk.Canvas(outer,highlightthickness=0);scroll=ttk.Scrollbar(outer,orient="vertical",command=canvas.yview)
        scroll.pack(side="right",fill="y");canvas.pack(side="left",fill="both",expand=True);canvas.configure(yscrollcommand=scroll.set)
        f=ttk.Frame(canvas,padding=(1,0,9,0));window=canvas.create_window((0,0),window=f,anchor="nw")
        f.bind("<Configure>",lambda e:canvas.configure(scrollregion=canvas.bbox("all")))
        canvas.bind("<Configure>",lambda e:canvas.itemconfigure(window,width=e.width))
        root.bind("<MouseWheel>",lambda e:canvas.yview_scroll(-int(e.delta/120),"units"))
        f.columnconfigure(1,weight=1)
        def field(row,label,key,choices=None):
            ttk.Label(f,text=label).grid(row=row,column=0,sticky="w",pady=4,padx=(0,10))
            widget=ttk.Combobox(f,textvariable=self.vars[key],values=choices,state="readonly") if choices else ttk.Entry(f,textvariable=self.vars[key])
            widget.grid(row=row,column=1,columnspan=2,sticky="ew",pady=4)
        field(0,"Şehir","city",list(CITIES))
        field(1,"Mekân adı","name")
        field(2,"Kategori","category",list(CATEGORIES))
        field(3,"Google Maps linki","url")
        buttons=ttk.Frame(f);buttons.grid(row=4,column=1,columnspan=2,sticky="w")
        self.resolve_button=ttk.Button(buttons,text="Koordinatı çöz",command=self.resolve);self.resolve_button.pack(side="left")
        ttk.Button(buttons,text="Google Maps'te aç",command=self.open_maps).pack(side="left",padx=5)
        field(5,"Enlem","lat");field(6,"Boylam","lon")
        self.osm_button=ttk.Button(f,text="OSM'de mekân bilgisi ara (isteğe bağlı)",command=self.lookup_osm)
        self.osm_button.grid(row=7,column=1,columnspan=2,sticky="w",pady=(3,8))
        for row,label,key in [(8,"Adres","address"),(9,"Açılış saatleri","hours"),(10,"Web sitesi","website"),(11,"Menü linki","menu"),(12,"Fotoğraf sayfası","photos"),(13,"Görsel URL","image"),(14,"Görsel kaynak/lisans","credit"),(15,"Not","notes")]:
            field(row,label,key)
        ttk.Label(f,text="JSON klasörü").grid(row=16,column=0,sticky="w",pady=8)
        ttk.Entry(f,textvariable=self.vars["folder"]).grid(row=16,column=1,sticky="ew")
        ttk.Button(f,text="Seç",command=self.choose_folder).grid(row=16,column=2,padx=(4,0))
        actions=ttk.Frame(f);actions.grid(row=17,column=0,columnspan=3,sticky="ew",pady=8)
        ttk.Button(actions,text="JSON oluştur",command=self.generate).pack(side="left")
        ttk.Button(actions,text="Şehir dosyasına kaydet",command=self.save).pack(side="left",padx=5)
        ttk.Button(actions,text="Kopyala",command=self.copy).pack(side="left")
        self.output=tk.Text(f,height=10,wrap="word",font=("Consolas",10))
        self.output.grid(row=18,column=0,columnspan=3,sticky="ew")
        ttk.Label(f,textvariable=self.status,wraplength=520,foreground="#305b48").grid(row=19,column=0,columnspan=3,sticky="w",pady=8)
        for k in ("city","name","category","url","lat","lon","address","hours","website","menu","photos","image","credit","notes"):
            self.vars[k].trace_add("write",lambda *args,key=k:self.invalidate(key))
    def invalidate(self,key):
        self.point=None
        if key in ("city","name","url","lat","lon"):self.osm_data={}
    def v(self,k):return self.vars[k].get().strip()
    def open_maps(self):
        if google_host(self.v("url")):webbrowser.open(self.v("url"))
        else:messagebox.showerror("Bağlantı","Geçerli Google Maps bağlantısı gir.")
    def choose_folder(self):
        folder=filedialog.askdirectory(title="Chaxini Travel data klasörünü seç")
        if folder:self.vars["folder"].set(folder)
    def task(self,button,operation,success):
        button.config(state="disabled")
        def finish(result=None,error=None):
            button.config(state="normal")
            if error:self.status.set(str(error));messagebox.showwarning("İşlem",str(error))
            else:success(result)
        def run():
            try:
                result=operation()
                self.root.after(0,lambda:finish(result=result))
            except Exception as exc:
                err=str(exc);self.root.after(0,lambda:finish(error=err))
        threading.Thread(target=run,daemon=True).start()
    def resolve(self):
        url=self.v("url")
        self.status.set("Bağlantı çözümleniyor…")
        self.task(self.resolve_button,lambda:extract_coordinates(expand_maps_link(url)),self.resolved)
    def resolved(self,result):
        lat,lon,exact=result
        self.vars["lat"].set(str(lat));self.vars["lon"].set(str(lon));self.osm_data={}
        self.status.set("Koordinat bulundu. Haritadaki konumu doğrula.")
        if not exact:messagebox.showwarning("Koordinatı kontrol et","Bağlantıda yalnızca harita merkezinin koordinatı var; gerçek mekân koordinatını Google Maps'ten doğrula veya elle gir.")
    def lookup_osm(self):
        try:
            lat,lon=float(self.v("lat")),float(self.v("lon"));name=self.v("name")
            if not name:raise ValueError("Önce mekân adını yaz.")
            if time.monotonic()-self.last_osm<10:raise ValueError("Yeni sorgu için 10 saniye bekle.")
            self.last_osm=time.monotonic()
            self.status.set("OpenStreetMap'te eşleşme aranıyor…")
            self.task(self.osm_button,lambda:get_osm_tags(name,lat,lon),self.osm_found)
        except Exception as exc:messagebox.showwarning("OSM",str(exc))
    def osm_found(self,data):
        preview="\n".join(f"{k}: {v}" for k,v in data.items() if v)
        if not messagebox.askyesno("OSM eşleşmesi",preview+"\n\nBoş alanlara eklensin mi?"):return
        self.osm_data=data
        for k,field in [("address","address"),("opening_hours","hours"),("website","website"),("menu_url","menu"),("photos_url","photos")]:
            if data.get(k) and not self.v(field):self.vars[field].set(data[k])
        self.status.set("Bulunan OSM bilgileri eklendi. Doğruluğunu kontrol et.")
    def build(self):
        if self.point:return self.point
        images=[]
        if self.v("image"):
            if not self.v("credit"):raise ValueError("Görsel için kaynak/lisans bilgisi gir. Yalnızca kullanım iznin olan görseli ekle.")
            images=[{"url":self.v("image"),"credit":self.v("credit")}]
        self.point=make_point(self.v("city"),self.v("name"),self.v("category"),self.v("url"),float(self.v("lat")),float(self.v("lon")),
            address=self.v("address"),opening_hours=self.v("hours"),website=self.v("website"),menu_url=self.v("menu"),
            photos_url=self.v("photos"),images=images,notes=self.v("notes"),osm_url=self.osm_data.get("osm_url"),source=self.osm_data.get("source"))
        return self.point
    def generate(self):
        try:
            point=self.build()
            self.output.delete("1.0","end");self.output.insert("1.0",json.dumps(point,ensure_ascii=False,indent=2))
            self.status.set(CITIES[self.v("city")][0]+".json için JSON hazır.")
            return point
        except Exception as exc:messagebox.showerror("Eksik bilgi",str(exc));return None
    def save(self):
        point=self.generate()
        if not point:return
        try:
            folder=self.v("folder")
            if not folder or not Path(folder).is_dir():raise ValueError("Önce ana uygulamanın data klasörünü seç.")
            path=append_point(folder,self.v("city"),point)
            self.status.set(f"Kaydedildi: {path.name}")
            messagebox.showinfo("Kaydedildi",f"{path}\n\nDosyayı GitHub'a yüklediğinde işaret uygulamaya yansıyacak.")
        except Exception as exc:messagebox.showerror("Kaydetme",str(exc))
    def copy(self):
        point=self.generate()
        if point:
            self.root.clipboard_clear();self.root.clipboard_append(json.dumps(point,ensure_ascii=False,indent=2))
            self.status.set("JSON kopyalandı.")

if __name__=="__main__":
    root=tk.Tk()
    Editor(root)
    root.mainloop()

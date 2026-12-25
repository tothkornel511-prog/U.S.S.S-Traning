# U.S.S.S. ELITE TRAINING & PERSONNEL MANAGEMENT SYSTEM

United States Secret Service – Training & Personnel Management (GTA V / FiveM RP)

Prémium, fekete–arany, kormányzati hangulatú, teljesen statikus webalkalmazás,
amely GitHub Pages-en fut, mögötte egy Cloudflare Workerrel (`worker/worker.js`).
Nincs build-lépés: tiszta HTML/CSS/vanilla JS ES modulok.

## Funkciók

- **Műveleti központ** — műholdas és 3D-s térkép, útvonaltervezés, konvoj, beosztás,
  időrend, tartalékterv, élő vezetés parancsokkal és nyugtázással, kivetítő nézet
- **SSO különleges egység** — készenlét, csoportok, képességek, bevetéstípusok
- **Művelettervező** — teljes képernyős tervezőtérkép: a térkép bármely pontjáról indítható
  művelet, minden terv egy képen, védett helyszínek és körzetek rétegként
- **Külön ablakok** — minden menüpont a ↗ gombbal saját ablakban nyílik, az ablakok együtt frissülnek
- **PRAETOR AI-parancsnok** — szóban és írásban is használható; műveletet, útvonalat és
  kiképzést hoz létre, értékel, figyeli az élő műveletet, átírja a saját kijelzőjét

- Kódos belépés (User ID + Access Code), 3 szerepkör: **Admin / Training / Viewer**
- **Dashboard** — állomány, jegyzőkönyvek, helyszínek gyors áttekintése
- **Állomány** — szűrhető/kereshető személyi lista, teljes profil (elméleti/gyakorlati
  vizsgák, vizsgatörténet, próbaidő-számítás, szintlépés jóváhagyás)
- **Training Matrix** — vízszintesen görgethető mátrix, minden személy × minden modul,
  színkódolt állapotokkal (🔴/🟡/🟢), cellára kattintva megnyílik a modul részlete
- **Kiképzési tervek** — jövőbeli oktatás/vizsga előzetes megtervezése (automatikus
  azonosító, pl. KT-2026-001…): cél/napirend, tervezett résztvevők, oktató, dátum,
  státusz (Tervezett/Folyamatban/Lezárva/Törölve); egy gombbal jegyzőkönyvvé
  alakítható, ha a képzés megtörtént. **Fájlmelléklet** (PDF, DOCX, XLSX, kép)
  is csatolható tervenként (max. 3 MB/fájl, legfeljebb 6 db — lásd lent)
- **Oktatási jegyzőkönyvek** — automatikus azonosító (TR-2026-001…), résztvevők,
  amelyek a személyek képzési előzményébe is bekerülnek
- **Térkép** — felülnézet teljes felbontással, 3D-ben domborzattal és 1737 háztesttel, árnyékkal, fákkal és utcafénnyel (`assets/maps/epuletek.json`). Ahol már fel van mérve, ott a játék valódi városa látszik (`assets/maps/varos/`, `js/ops/varos.js`).
- **Útvonaltervező** — megállók, akár három változat egyszerre, négy útmód, élő újratervezés húzás közben, kerülendő területek.
- **Állami szervek székhelyei** — szabadon felvehetők, húzhatók, szerkeszthetők (`js/ops/hq.js`); az útvonal és az AI is ismeri őket.
- **Műveletsablonok** — bármelyik terv elmenthető sablonnak, és új művelet indítható belőle.
  A házak alakja és magassága a műholdkép tetőiből és árnyékaiból becsült, nem pontos mérés.
  Minden pont húzható, beírható (a játékból másolt `vector3(...)` is), a jelölők nyilakkal léptethetők.
- **PRAETOR hangja** — magyar neurális férfihang (Piper „Imre”), a böngészőben fut; az első
  bekapcsoláskor kb. 90 MB-ot tölt le, utána a gépen marad.
- **Védett helyszínek** — leírás, bejáratok, nagyítható/panozható térkép-előnézet
- **Oktatók** — „Ki oktathat?” táblázat: csak az, aki a modulhoz fel van véve és az állomány aktív tagja
- **Adminisztráció** — hozzáférés-kezelés, kódgenerálás, audit log

Elméleti vizsgánál **80% alatt a modul nem számít teljesítettnek** — a
rendszer minden próbálkozást (elméleti és gyakorlati is) elment, és a
profilon/modul-részletben megszámolja a sikeres/sikertelen vizsgák számát.

## Helyi futtatás

Bármilyen statikus fájlszerver megfelel, pl.:

```bash
cd U.S.S.S-Traning
python3 -m http.server 8000
# majd nyisd meg: http://localhost:8000
```

(Common: `npx serve .` is működik.)

## Hozzáférések

A kezdeti hozzáférési kódok nincsenek a README-ben feltüntetve — ez egy
publikus repó, a kódokat a rendszergazda tartja nyilván. Az Adminisztráció →
Hozzáférések oldalon bármikor módosíthatók, új kód generálható, vagy a
hozzáférés visszavonható.

## Projektstruktúra

```
index.html
css/style.css
js/
  app.js        – belépési pont, shell, router-kötés, globális kereső
  router.js     – egyszerű hash-router
  auth.js       – bejelentkezés, szerepkör-ellenőrzés
  store.js      – adatréteg (localStorage), üzleti logika (modul-állapot,
                  készenlét %, próbaidő-számítás, szintlépés, vizsgastatisztika stb.)
  data.js       – kezdeti minta-adatok (35 modul — a H/I/J külön kóddal
                  szerepel alap- és emelt/ismételt szinten, állomány,
                  pozíciók, térképek…)
  utils.js      – UI segédfüggvények (escape, toast, modal, dátum-formázás, pecsét-SVG)
  mapview.js    – újrafelhasználható nagyítható/panozható térkép-komponens
  pages/        – oldalankénti render-modulok (a map.js a Térkép oldal)
assets/maps/    – ide kerülnek a térképképek (lásd assets/maps/README.md)
```

## Közös, élő adatok

Minden felhasználó ugyanazt látja: a módosítás WebSocketen azonnal megjelenik a
többieknél. Az adat a Cloudflare Durable Objectben van, a belépést és a jogokat a
szerver ellenőrzi. Amíg a szerver nincs aktiválva, az oldal helyi módban működik.

Aktiválás a Cloudflare felületén (Worker → Settings → Variables and Secrets → Add →
Secret). **Az értékek soha ne kerüljenek ebbe a repóba:**

1. `SETUP_CODE` — te találod ki, a Super Admin első aktiválásához kell
2. `OPENROUTER_API_KEY` — nem kötelező, ingyenes (openrouter.ai, bankkártya nem kell). Ezzel a
   PRAETOR a jóval erősebb GLM-5.3 modellel gondolkodik, napi 50 kérésig; utána a Cloudflare
   ingyenes modellje veszi át. A beszélgetés szövege ilyenkor a modellt futtató céghez kerül
3. `ANTHROPIC_API_KEY` — nem kötelező, fizetős. A két AI-kulcs nélkül a PRAETOR a Cloudflare Workers AI ingyenes
   napi keretéből gondolkodik (az `[ai]` kötés a `wrangler.toml`-ban van, kulcs nem kell);
   ha a keret elfogy, a beépített szabályok válaszolnak
4. Lépj be USSS-118-ként, add meg a `SETUP_CODE`-ot, majd az új kódot és PIN-t
5. Az Adminisztráció → Hozzáférések oldalon adj kódot a többieknek

## GitHub Pages üzembe helyezés

1. Töltsd fel ennek a mappának a **teljes tartalmát** a
   `https://github.com/tothkornel511-prog/U.S.S.S-Traning` repó gyökerébe
   (vagy `git push` — lásd lent).
2. A repó **Settings → Pages** menüjében válaszd: *Deploy from a branch*,
   branch: `main`, mappa: `/ (root)`.
3. Néhány perc múlva elérhető lesz itt:
   `https://tothkornel511-prog.github.io/U.S.S.S-Traning/`

### Git parancsok (ha helyi klónból dolgozol)

```bash
git clone https://github.com/tothkornel511-prog/U.S.S.S-Traning.git
cd U.S.S.S-Traning
# másold be ennek a csomagnak a tartalmát ide, majd:
git add .
git commit -m "U.S.S.S. Elite Training System — kezdeti verzió"
git push origin main
```

## Fontos megjegyzés a mintaadatokról

A `js/data.js`-ben szereplő nevek, pozíciók, szintek és %-os eredmények
**minta-adatok**, nem véglegesek. Az Admin felületen (Állomány → Szerkeszt,
Adminisztráció) mindegyik szabadon módosítható, és a teljes végleges
névsor/modul-adat később is beilleszthető ugyanide.

/* Térképi és műveleti alapadatok. GTA-szerepjátékhoz készült, nem az amerikai hivatal anyaga. */
/* Játékbeli méter → a műholdkép 0–1 közötti helye */
export const CAL = { x0: 1037.9, y0: 2207.9, kx: 0.2692, ky: 0.2666, w: 2400, h: 3260.4 };
export const UTV = { fo: ['Fő útvonal', '#4da3ff'], tart: ['Tartalék útvonal', '#d2ae52'], kim: ['Kimenekítési útvonal', '#ff6b5e'], korh: ['Kórházi útvonal', '#3ecf8e'] };
export const JEL = { helyszin: ['Helyszín', 'M12 3l2.6 6 6.400.5-4.900 4.200 1.500 6.300L12 16.600 6.400 20l1.500-6.300L3 9.500 9.400 9z'], erk: ['Érkezési pont', 'M12 3v13M6 11l6 6 6-6M5 21h14'], kimen: ['Kimenekítési pont', 'M4 12h14M12 6l6 6-6 6M21 4v16'], korhaz: ['Kórház', 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z'], biztos: ['Biztos ház', 'M4 11l8-7 8 7v9H4zM10 20v-6h4v6'], ellen: ['Ellenőrzőpont', 'M12 3l9 9-9 9-9-9zM9 12l2.200 2.200L15.500 10'], lovesz: ['Mesterlövész', 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM12 2v7M12 15v7M2 12h7M15 12h7'], figy: ['Megfigyelő', 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'], heli: ['Leszállóhely', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 8v8M15 8v8M9 12h6'], utzar: ['Útzár', 'M3 8h18v7H3zM8 8l-3 7M13 8l-3 7M18 8l-3 7M6 15v5M18 15v5'], gyul: ['Gyülekező', 'M12 21s-7-6.200-7-11a7 7 0 0 1 14 0c0 4.800-7 11-7 11zM12 8v4'], veszely: ['Veszélyforrás', 'M12 3l10 17.500H2zM12 9.500v5M12 17.500v.1'], sajto: ['Sajtó', 'M4 7h11v10H4zM15 11l6-4v10l-6-4z'], poszt: ['Őrhely', 'M12 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM6 21v-4a6 6 0 0 1 12 0v4'] };
const U4 = ['Sofőr', 'Csapatvezető', 'Bal hátsó', 'Jobb hátsó'];
export const AUTO = {
  motor: ['Motoros rendőr', ['Motoros'], 2.4, '#dfe5ee', 'Megnyitja az utat, lezárja a kereszteződéseket.'],
  route: ['Útvonalautó', ['Sofőr', 'Megfigyelő'], 5, '#8b97aa', 'Néhány perccel előrébb jár, jelenti az akadályokat.'],
  lead: ['Vezetőautó', U4, 5.2, '#2a3448', 'Vezeti a konvojt, tartja az útvonalat és a sebességet.'],
  limo: ['Limuzin', ['Sofőr', 'Védelmi vezető', 'Védett személy', 'Kísérő ügynök', 'Vendég'], 5.8, '#0c0f16', 'Ebben utazik a védett személy.'],
  spare: ['Csali limuzin', ['Sofőr', 'Ügynök', 'Bal hátsó', 'Jobb hátsó'], 5.8, '#0c0f16', 'Ugyanolyan, mint a limuzin: megtéveszt, és tartalék is.'],
  half: ['Halfback', ['Sofőr', 'Műszakvezető', 'Bal ajtó', 'Jobb ajtó', 'Bal hátsó', 'Jobb hátsó'], 5.6, '#1c2537', 'Közvetlenül a limuzin mögött: az ügynökök innen szállnak ki elsőként.'],
  cat: ['CAT', ['Sofőr', 'Csapatvezető', 'Lövész', 'Lövész', 'Lövész'], 5.6, '#303a2c', 'Ellentámadás: leköti a támadót, amíg a limuzin elhagyja a helyszínt.'],
  id: ['Hírszerző autó', ['Sofőr', 'Elemző', 'Megfigyelő'], 5.2, '#3a4356', 'Figyeli a fenyegetéseket, tartja a kapcsolatot a posztokkal.'],
  ecm: ['Zavaróautó', ['Sofőr', 'Technikus'], 5.6, '#4b5365', 'Zavarja a távirányítású szerkezeteket.'],
  comm: ['Kommunikáció', ['Sofőr', 'Híradós'], 6, '#56607a', 'Biztosítja a rádiót és a kapcsolatot a központtal.'],
  staff: ['Kíséret', ['Sofőr', 'Vendég', 'Vendég', 'Vendég'], 5.2, '#6a5f4a', 'A munkatársak és a vendégek autója.'],
  press: ['Sajtóbusz', ['Sofőr', 'Kísérő ügynök', 'Sajtó', 'Sajtó'], 6, '#7a6c50', 'A sajtó, mindig a védelmi autók mögött.'],
  mento: ['Mentő', ['Sofőr', 'Mentőtiszt'], 6.4, '#e9ecef', 'Azonnali ellátás, a kórházi útvonalat ismeri.'],
  rear: ['Hátvéd', ['Sofőr', 'Járőr'], 5, '#23304a', 'Lezárja a konvoj végét, senkit nem enged felzárkózni.'],
};
export const KSAB = { Teljes: ['motor', 'motor', 'route', 'lead', 'limo', 'spare', 'half', 'cat', 'id', 'ecm', 'comm', 'staff', 'press', 'mento', 'rear', 'motor'], Közepes: ['motor', 'lead', 'limo', 'spare', 'half', 'cat', 'mento', 'rear'], Könnyű: ['lead', 'limo', 'half', 'rear'] };
export const BEO = ['Műveletvezető', 'Védelmi vezető', 'Műszakvezető', 'Személyi védő', 'Sofőr', 'CAT-ügynök', 'Mesterlövész', 'Megfigyelő', 'Előkészítő ügynök', 'Hírszerző', 'Híradós', 'Mentőtiszt', 'Rendőrségi összekötő', 'Őrhely'];
export const FEGY = ['Glock 17', 'Glock 18C', 'AR-15', 'HK 416', 'Sokkoló', 'Fegyvertelen'];
export const HELY = [['Mission Row rendőrség', 441, -982], ['Városháza', -545, -204], ['Pillbox Hill kórház', 300, -585], ['Központi kórház (Strawberry)', 338, -1395], ['Mount Zonah kórház', -449, -340], ['Los Santos repülőtér', -1037, -2737], ['Pacific Standard Bank', 235, 216], ['Legion Square', 195, -934], ['Vinewood Bowl', 686, 577], ['Maze Bank Arena', -250, -2030], ['Maze Bank torony', -75, -818], ['FIB-épület', 105, -745], ['Kaszinó', 925, 46], ['Csillagvizsgáló', -430, 1115], ['Kortz Center', -2240, 265], ['Golfklub', -1370, 56], ['Egyetem (ULSA)', -1650, 200], ['Del Perro móló', -1650, -1100], ['Vespucci rendőrség', -1095, -835], ['Davis rendőrség', 360, -1585], ['Kikötő', 1000, -3000], ['Mirror Park', 1120, -640], ['Bolingbroke börtön', 1850, 2600], ['Sandy Shores rendőrség', 1853, 3686], ['Sandy Shores repülőtér', 1740, 3270], ['Fort Zancudo', -2050, 3130], ['Humane Labs', 3620, 3740], ['Grapeseed', 1690, 4790], ['Chiliad-hegy', 500, 5590], ['Paleto Bay rendőrség', -440, 6020], ['Paleto Bay kórház', -247, 6331]];

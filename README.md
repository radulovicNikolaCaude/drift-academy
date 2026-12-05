# DRIFT ACADEMY

Arcade booth igra za JetBrains hakaton (BoothBait). Pixel formula drifta po neon stazi, a **AI vozač uči od studenata** koji voze ceo dan (imitation learning, TF.js u browseru). Bar **AI SKILL 0–100%** pokazuje koliko AI već vozi sam.

## Pokretanje
```bash
npm i
npm run dev        # http://localhost:5173 (sa --host radi i na hotspot mreži)
npm run build      # proverava tipove + pravi dist/
npm run sim        # headless test: bot vozi, AI trenira, ispis skill-a (bez browsera)
```
Admin: `http://localhost:5173/#admin` (statistika, retrain, export podataka, reset).

## Modovi
- **TRAIN FORMULA**: 2 kruga. Vožnja se snima (30x/s: senzori → komande). Posle vožnje AI trenira i meri se novi AI SKILL.
- **RUSH FORMULA**: 3 kruga protiv shadow AI auta, rang lista najboljih krugova (3 slova).

Kontrole: strelice/WASD, SPACE = ručna (drift), ESC = izlaz.

## Kako AI uči (ukratko)
1. **Senzori (10 brojeva):** 7 zraka do ivice staze + brzina napred + bočno klizanje + rotacija (`src/physics/sensors.ts`).
2. **Snimanje:** par (senzori, komande čoveka) 30x u sekundi (`src/ml/recorder.ts`).
3. **Filtriranje:** baca se sve van staze i ~1 s pre izletanja; koriste se samo najbolje vožnje; podaci se dupliraju ogledalom levo/desno (`src/ml/dataset.ts`).
4. **Trening:** MLP 10→64→64→4, MSE, Adam, TF.js (WebGL). Nastavlja od prethodnih težina (`src/ml/model.ts`, `src/ml/brain.ts`).
5. **AI SKILL:** AI vozi sam 2 kruga u simulaciji. Do 60% = deo pređen bez izletanja, +40% = brzina letećeg kruga u odnosu na najbolji ljudski krug (`src/ml/evaluate.ts`). Čuva se samo model koji nije gori od prethodnog.
6. **Shadow AI:** isti model (u čistom JS-u, bez TF.js, `src/ml/mlp.ts`) uživo vozi cyan auto.

## Spoljne zavisnosti
| Šta | Zašto |
|---|---|
| Vite | dev server i build |
| TypeScript | tipovi, ugovori između modula |
| @tensorflow/tfjs | trening mreže u browseru (WebGL) |
| tsx (dev) | pokreće `scripts/sim.ts` u Node-u |
| Press Start 2P (OFL) | pixel font, lokalno u `src/ui/fonts` |

Sve radi **offline**. Nema slika sa interneta: auto, staza i efekti su nacrtani u kodu.

## Struktura i podela posla (4 člana)
```
src/
  shared/types.ts   UGOVOR između modula (menja se samo uz dogovor svih)
  physics/          👤 1: FIZIKA     auto, drift, staza, senzori
  ml/               👤 2: ML         snimanje, dataset, model, trening, AI vozač, skill
  net/              👤 3: SERVER     GameBackend (sad IndexedDB), kasnije Node+Socket.IO+SQLite, telefoni
  ui/ + game/       👤 4: UI/IGRA    meni, crtanje, HUD, modovi, admin
  main.ts           spaja sve
scripts/sim.ts      headless test fizike + ML-a
```

### 1. Fizika (`src/physics`)
Sve konstante su u `CAR` u `car.ts`. Ideje: bolji osećaj drifta, više staza (`DEFAULT_TRACK_POINTS`), sudari sa ivicom, boost za dobar drift.
Pazi: promena senzora menja ulaz za AI → stari model više ne važi (javi ML-u, uradi reset u adminu).

### 2. ML (`src/ml`)
`Brain` je jedina fasada koju igra koristi. Ideje: trening u Web Workeru, bolji filter podataka, DAgger (igrač vozi dok AI predlaže), grafik skill-a kroz dan, vizuelizacija senzora.

### 3. Server / telefon (`src/net`)
Napraviti `ServerBackend implements GameBackend` (Socket.IO → Node + SQLite) da svi laptopovi dele vožnje i model; telefon kao volan (žiroskop) preko Socket.IO; pravi `/admin` na serveru. U `main.ts` zameniti `new LocalBackend()`.

### 4. UI / igra (`src/ui`, `src/game`)
Ideje: veliki ekran za publiku (live skill bar + shadow AI), finale na kraju dana (najbolji čovek vs AI), zvuk motora, efekti za drift poene, unos imena, QR kod.

## Rad u JetBrains Air
Svaki član daje svom Air agentu zadatak samo u svom folderu. Pravila za agente su u `AGENTS.md`.

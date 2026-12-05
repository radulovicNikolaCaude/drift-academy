# Uputstvo za AI agente (JetBrains Air)

Projekat: DRIFT ACADEMY, browser igra (Vite + TypeScript, bez frameworka). Mora da radi **offline**.

## Pravila
- Radi samo u modulu iz zadatka:
  - `src/physics/`: fizika, staza, senzori
  - `src/ml/`: snimanje, dataset, model, trening, AI vozač
  - `src/net/`: čuvanje podataka, server, telefoni
  - `src/ui/` i `src/game/`: crtanje, meni, HUD, modovi
- `src/shared/types.ts` je ugovor između modula. Ne menjaj ga bez eksplicitnog zahteva.
- Moduli se međusobno uvoze samo preko `index.ts` (npr. `import { Brain } from "../ml"`).
- Ne dodaj CDN linkove, fontove i slike sa interneta. Sve mora biti lokalno.
- Grafika je pixel art nacrtan u kodu (canvas 480x270, skalira se CSS-om).
- Senzori (`readSensors`) i izlazi mreže (steer, throttle, brake, handbrake) su ugovor fizika ↔ ML.
- Posle izmene pokreni `npm run build` (tipovi) i, za physics/ml, `npm run sim`.
- Tekst u igri je na engleskom, VELIKIM SLOVIMA (font ima samo osnovnu latinicu). Komentari u kodu mogu na srpskom.

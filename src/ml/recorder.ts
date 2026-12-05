import type { Controls, RunRecord, Sample } from "../shared/types";

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Skuplja parove (senzori -> komande) tokom jedne vožnje. */
export class Recorder {
  private samples: Sample[] = [];
  //dakle niz Samplova, u pocetku prazan
  //jedan zempl daje podatke o jednom trenutku

  //znaci prima 10 senzora, niz brojeva, prima c to je tip Controls, i prima da li je na traci

  push(sensors: number[], c: Controls, onTrack: boolean): void {
    //znaci ovo {ovde je klasa} i onda sad ovo map u stvari primeni na sve senzore funkciju r3
    this.samples.push({ s: sensors.map(r3), c: [r3(c.steer), r3(c.throttle), r3(c.brake), r3(c.handbrake)], on: onTrack });
  }

  get count() { return this.samples.length; }

  finish(meta: Omit<RunRecord, "samples" | "id" | "createdAt">): RunRecord {
    return { id: Math.random().toString(36).slice(2), createdAt: Date.now(), samples: this.samples, ...meta };
  }
}

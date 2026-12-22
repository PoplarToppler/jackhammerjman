import { JACKHAMMERS } from '../config/jackhammers';
import { MECHANICS } from '../config/mechanics';
import type { HeirloomChoice, JackhammerId, MechanicId, MetaSave, RunStats } from '../config/types';

const STORAGE_KEY = 'jackhammerjman_meta_v1';

function createDefaultMeta(): MetaSave {
  return {
    version: 1,
    heirloom: null,
    bestLevel: 1,
    totalRuns: 0,
    totalCarsRescued: 0,
    totalCx5Rescued: 0,
    totalGoblinsDefeated: 0,
    totalPeopleRescued: 0,
  };
}

export class MetaProgression {
  private data: MetaSave;

  constructor() {
    this.data = this.load();
  }

  private load(): MetaSave {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultMeta();
      const parsed = JSON.parse(raw) as Partial<MetaSave>;
      if (parsed.version !== 1) return createDefaultMeta();
      return {
        ...createDefaultMeta(),
        ...parsed,
        heirloom: this.validateHeirloom(parsed.heirloom ?? null),
      };
    } catch {
      return createDefaultMeta();
    }
  }

  private validateHeirloom(candidate: HeirloomChoice | null): HeirloomChoice | null {
    if (!candidate) return null;
    if (candidate.kind === 'jackhammer' && candidate.id in JACKHAMMERS) {
      const spec = JACKHAMMERS[candidate.id as JackhammerId];
      return {
        kind: 'jackhammer',
        id: spec.id,
        name: spec.name,
        description: spec.description,
        hexColor: spec.hexColor,
      };
    }
    if (candidate.kind === 'mechanic' && candidate.id in MECHANICS) {
      const spec = MECHANICS[candidate.id as MechanicId];
      return {
        kind: 'mechanic',
        id: spec.id,
        name: spec.name,
        description: spec.description,
        hexColor: spec.hexColor,
      };
    }
    return null;
  }

  private persist(): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Ignore quota / private browsing failures gracefully
    }
  }

  getData(): MetaSave {
    return {
      ...this.data,
      heirloom: this.data.heirloom ? { ...this.data.heirloom } : null,
    };
  }

  getHeirloom(): HeirloomChoice | null {
    return this.data.heirloom ? { ...this.data.heirloom } : null;
  }

  setHeirloom(choice: HeirloomChoice): void {
    this.data.heirloom = this.validateHeirloom(choice);
    this.persist();
  }

  recordRunEnd(stats: RunStats): void {
    this.data.totalRuns += 1;
    this.data.bestLevel = Math.max(this.data.bestLevel, stats.level);
    this.data.totalCarsRescued += stats.carsRescued;
    this.data.totalCx5Rescued += stats.cx5Rescued;
    this.data.totalGoblinsDefeated += stats.goblinsDefeated;
    this.data.totalPeopleRescued += stats.peopleRescued;
    this.persist();
  }
}

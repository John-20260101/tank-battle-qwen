import { SoundFX } from "./audio";
import { buildCells, eagleRingCells, CELL, GRID, LEVELS } from "./levels";
import {
  drawBullet,
  drawFlagIcon,
  drawPowerupBox,
  drawShieldRing,
  drawSpawnFlash,
  drawSpeakerIcon,
  drawTile,
  getEagle,
  getExplosion,
  getTank,
  scaleSprite,
  type PowerType,
  type TankKind,
} from "./sprites";

/* ------------------------------ constants ------------------------------ */

const FX = 8; // field x offset
const FY = 16; // field y offset
const FIELD = 416; // 26 * 16
const VIEW_W = 512;
const VIEW_H = 448;
const PANEL_X = 432;
const VIEW_SCALE = 2;

const BLOCK_CELLS = new Set([1, 2, 3, 6]); // brick, steel, water, eagle

type GameState = "title" | "stage" | "play" | "pause" | "clear" | "over";
type Dir = 0 | 1 | 2 | 3; // up right down left
const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];

interface EnemyDef {
  speed: number;
  hp: number;
  score: number;
  power: number;
  fire: [number, number];
}
const ENEMY_DEFS: Record<Exclude<TankKind, "player">, EnemyDef> = {
  basic: { speed: 52, hp: 1, score: 100, power: 1, fire: [1.1, 2.4] },
  fast: { speed: 96, hp: 1, score: 200, power: 1, fire: [1.0, 2.0] },
  power: { speed: 62, hp: 1, score: 300, power: 3, fire: [0.8, 1.6] },
  armor: { speed: 44, hp: 4, score: 400, power: 1, fire: [0.9, 1.8] },
};

type EnemyKind = Exclude<TankKind, "player">;
const enemyDef = (kind: TankKind): EnemyDef => ENEMY_DEFS[kind as EnemyKind];

interface Tank {
  x: number;
  y: number;
  dir: Dir;
  kind: TankKind;
  hp: number;
  speed: number;
  power: number;
  moveT: number;
  moving: boolean;
  turnT: number;
  fireT: number;
  fireRange: [number, number];
  flash: boolean;
  hitT: number;
  shieldT: number;
  level: number;
  cooldown: number;
  muzzleT: number;
  pvx: number;
  pvy: number;
  bullets: number;
}

interface Bullet {
  x: number;
  y: number;
  dir: Dir;
  speed: number;
  owner: "player" | "enemy";
  power: number;
  dead: boolean;
  shooter: Tank | null;
}

interface QueueEntry {
  kind: Exclude<TankKind, "player">;
  flash: boolean;
}

export interface GameStats {
  score: number;
  hiscore: number;
  lives: number;
  stage: number;
  enemiesLeft: number;
  kills: number;
  state: GameState;
  muted: boolean;
  level: number;
}

/* -------------------------------- engine ------------------------------- */

export class BattleCityGame {
  private ctx: CanvasRenderingContext2D;
  private onStats: (s: GameStats) => void;
  private sfx = new SoundFX();
  private raf = 0;
  private last = 0;
  private destroyed = false;

  state: GameState = "title";
  private time = 0;
  private stage = 1;
  private stageSel = 1;
  private menuIdx = 0;

  private cells: Uint8Array = new Uint8Array(GRID * GRID);
  private eagleAlive = true;
  private eagleRing: number[] = [];
  private fortifyT = 0;
  private fortifyOn = false;
  private freezeT = 0;

  private player: Tank | null = null;
  private enemies: Tank[] = [];
  private bullets: Bullet[] = [];
  private queue: QueueEntry[] = [];
  private pending: Array<{ x: number; y: number; t: number; kind: Exclude<TankKind, "player">; flash: boolean }> = [];
  private spawnT = 0;
  private spawnCycle = 0;
  private respawnT = 0;
  private pendingOver = 0;
  private overReason = "";

  private explosions: Array<{ x: number; y: number; big: boolean; t: number; dur: number }> = [];
  private sparks: Array<{ x: number; y: number; t: number }> = [];
  private popups: Array<{ x: number; y: number; text: string; t: number; color: string }> = [];
  private powerup: { type: PowerType; x: number; y: number; t: number } | null = null;

  private score = 0;
  private hiscore = 0;
  private lives = 3;
  private kills = 0;
  private shake = 0;

  private curtainT = 0;
  private jinglePlayed = false;
  private clearT = 0;
  private overT = 0;
  private lastEmit = "";

  private keys = new Set<string>();
  private dirStack: Dir[] = [];
  private fireDown = false;
  private virtualDir: Dir | null = null;
  private virtualFire = false;

  private miniEnemy: HTMLCanvasElement;
  private miniPlayer: HTMLCanvasElement;
  private titleFlanks: HTMLCanvasElement[];

  constructor(canvas: HTMLCanvasElement, onStats: (s: GameStats) => void) {
    this.onStats = onStats;
    canvas.width = VIEW_W * VIEW_SCALE;
    canvas.height = VIEW_H * VIEW_SCALE;
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(VIEW_SCALE, 0, 0, VIEW_SCALE, 0, 0);
    ctx.imageSmoothingEnabled = false;
    this.ctx = ctx;

    this.hiscore = Number(localStorage.getItem("bc-hiscore") || 0) || 0;
    this.sfx.muted = localStorage.getItem("bc-muted") === "1";

    this.miniEnemy = scaleSprite(getTank("basic", 0, 0), 12);
    this.miniPlayer = scaleSprite(getTank("player", 0, 0), 14);
    this.titleFlanks = [
      scaleSprite(getTank("basic", 1, 0), 20),
      scaleSprite(getTank("fast", 1, 0), 20),
      scaleSprite(getTank("fast", 3, 0), 20),
      scaleSprite(getTank("basic", 3, 0), 20),
    ];

    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    document.addEventListener("visibilitychange", this.onVis);

    this.last = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    document.removeEventListener("visibilitychange", this.onVis);
  }

  /* ------------------------------ input ------------------------------ */

  private onKeyDown = (e: KeyboardEvent) => {
    const k = e.key;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(k)) e.preventDefault();
    this.sfx.ensure();
    const dir = this.dirFromKey(k);
    if (dir !== null && !this.keys.has(k)) {
      this.dirStack.push(dir);
      if (this.dirStack.length > 4) this.dirStack.shift();
    }
    this.keys.add(k);
    if (k === " " || k === "j" || k === "J") this.fireDown = true;

    if (k === "m" || k === "M") this.toggleMute();

    if (this.state === "title") {
      if (k === "ArrowUp" || k === "w" || k === "W") this.moveMenu(-1);
      if (k === "ArrowDown" || k === "s" || k === "S") this.moveMenu(1);
      if (k === "ArrowLeft" || k === "a" || k === "A") this.changeSel(-1);
      if (k === "ArrowRight" || k === "d" || k === "D") this.changeSel(1);
      if (k === "Enter") this.activateMenu();
    } else if (this.state === "play") {
      if (k === "p" || k === "P" || k === "Escape") this.pauseGame(true);
    } else if (this.state === "pause") {
      if (k === "p" || k === "P" || k === "Escape" || k === "Enter") this.pauseGame(false);
    } else if (this.state === "over") {
      if (k === "Enter" && this.overT > 2.2) this.toTitle();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    const k = e.key;
    this.keys.delete(k);
    if (k === " " || k === "j" || k === "J") this.fireDown = false;
    const dir = this.dirFromKey(k);
    if (dir !== null) {
      const i = this.dirStack.lastIndexOf(dir);
      if (i >= 0) this.dirStack.splice(i, 1);
    }
  };

  private onBlur = () => {
    this.keys.clear();
    this.dirStack = [];
    this.fireDown = false;
    if (this.state === "play") this.pauseGame(true);
  };

  private onVis = () => {
    if (document.hidden && this.state === "play") this.pauseGame(true);
  };

  private dirFromKey(k: string): Dir | null {
    if (k === "ArrowUp" || k === "w" || k === "W") return 0;
    if (k === "ArrowRight" || k === "d" || k === "D") return 1;
    if (k === "ArrowDown" || k === "s" || k === "S") return 2;
    if (k === "ArrowLeft" || k === "a" || k === "A") return 3;
    return null;
  }

  setVirtualKey(key: "up" | "right" | "down" | "left" | "fire", down: boolean) {
    this.sfx.ensure();
    if (key === "fire") {
      this.virtualFire = down;
      return;
    }
    const map: Record<string, Dir> = { up: 0, right: 1, down: 2, left: 3 };
    if (down) this.virtualDir = map[key];
    else if (this.virtualDir === map[key]) this.virtualDir = null;
  }

  /* ---------------------------- public api ---------------------------- */

  primaryAction() {
    this.sfx.ensure();
    if (this.state === "title") this.newGame(this.stageSel);
    else if (this.state === "play") this.pauseGame(true);
    else if (this.state === "pause") this.pauseGame(false);
    else if (this.state === "over" && this.overT > 2.2) this.toTitle();
  }

  restart() {
    this.sfx.ensure();
    this.newGame(this.state === "title" ? this.stageSel : this.stage);
  }

  toggleMute(): boolean {
    this.sfx.ensure();
    this.sfx.setMuted(!this.sfx.muted);
    localStorage.setItem("bc-muted", this.sfx.muted ? "1" : "0");
    this.emit(true);
    return this.sfx.muted;
  }

  private moveMenu(d: number) {
    this.menuIdx = (this.menuIdx + d + 2) % 2;
    this.sfx.menuMove();
  }

  private changeSel(d: number) {
    const n = LEVELS.length;
    this.stageSel = ((this.stageSel - 1 + d + n) % n) + 1;
    this.sfx.menuMove();
  }

  private activateMenu() {
    if (this.menuIdx === 0) this.newGame(this.stageSel);
    else this.toggleMute();
  }

  private pauseGame(on: boolean) {
    if (on && this.state === "play") {
      this.state = "pause";
      this.sfx.pause();
    } else if (!on && this.state === "pause") {
      this.state = "play";
      this.sfx.pause();
    }
    this.emit(true);
  }

  private toTitle() {
    this.state = "title";
    this.stageSel = Math.min(this.stage, LEVELS.length);
    this.emit(true);
  }

  /* ----------------------------- stage flow --------------------------- */

  private newGame(stage: number) {
    this.score = 0;
    this.kills = 0;
    this.lives = 3;
    this.stage = stage;
    this.beginStage();
  }

  private beginStage() {
    this.cells = buildCells(this.stage);
    this.eagleAlive = true;
    this.eagleRing = eagleRingCells();
    this.fortifyT = 0;
    this.fortifyOn = false;
    this.freezeT = 0;
    this.enemies = [];
    this.bullets = [];
    this.pending = [];
    this.explosions = [];
    this.sparks = [];
    this.popups = [];
    this.powerup = null;
    this.pendingOver = 0;
    this.shake = 0;
    this.queue = this.buildQueue(this.stage);
    this.spawnT = 0.8;
    this.spawnCycle = 0;
    this.respawnT = 0;
    this.player = this.makeTank("player", FX + 128, FY + 384);
    this.player.shieldT = 3;
    this.state = "stage";
    this.curtainT = 0;
    this.jinglePlayed = false;
    this.dirStack = [];
    this.emit(true);
  }

  private buildQueue(stage: number): QueueEntry[] {
    const d = stage - 1;
    const weights: Array<[Exclude<TankKind, "player">, number]> = [
      ["basic", Math.max(30, 60 - d * 6)],
      ["fast", Math.min(40, 16 + d * 5)],
      ["power", Math.min(24, 8 + d * 4)],
      ["armor", Math.min(30, 4 + d * 5)],
    ];
    const total = weights.reduce((s, [, w]) => s + w, 0);
    const q: QueueEntry[] = [];
    for (let i = 0; i < 20; i++) {
      let r = Math.random() * total;
      let kind: Exclude<TankKind, "player"> = "basic";
      for (const [k, w] of weights) {
        r -= w;
        if (r <= 0) {
          kind = k;
          break;
        }
      }
      q.push({ kind, flash: i === 3 || i === 10 || i === 17 });
    }
    return q;
  }

  private makeTank(kind: TankKind, x: number, y: number, flash = false): Tank {
    const def = kind === "player" ? null : ENEMY_DEFS[kind];
    return {
      x,
      y,
      dir: kind === "player" ? 0 : 2,
      kind,
      hp: def?.hp ?? 1,
      speed: def?.speed ?? 92,
      power: def?.power ?? 1,
      moveT: 0,
      moving: false,
      turnT: 0.6 + Math.random() * 1.4,
      fireT: 0.8 + Math.random() * 1.2,
      fireRange: def?.fire ?? [0.5, 1],
      flash,
      hitT: 0,
      shieldT: 0,
      level: 0,
      cooldown: 0,
      muzzleT: 0,
      pvx: 0,
      pvy: 0,
      bullets: 0,
    };
  }

  private gameOver(reason: string) {
    this.state = "over";
    this.overT = 0;
    this.overReason = reason;
    if (this.score > this.hiscore) {
      this.hiscore = this.score;
      localStorage.setItem("bc-hiscore", String(this.hiscore));
    }
    this.sfx.gameOver();
    this.emit(true);
  }

  /* ------------------------------ update ------------------------------ */

  private loop = (t: number) => {
    if (this.destroyed) return;
    const dt = Math.min((t - this.last) / 1000, 0.05);
    this.last = t;
    this.update(dt);
    this.render();
    this.emit(false);
    this.raf = requestAnimationFrame(this.loop);
  };

  private update(dt: number) {
    switch (this.state) {
      case "title":
        this.time += dt;
        break;
      case "stage":
        this.time += dt;
        this.curtainT += dt;
        if (!this.jinglePlayed && this.curtainT > 0.35) {
          this.jinglePlayed = true;
          this.sfx.stageStart();
        }
        if (this.curtainT > 2.4) this.state = "play";
        break;
      case "play":
        this.time += dt;
        this.simPlay(dt);
        break;
      case "pause":
        break;
      case "clear":
        this.time += dt;
        this.clearT += dt;
        this.updateEffects(dt);
        if (this.clearT > 2.6) {
          this.stage++;
          this.beginStage();
        }
        break;
      case "over":
        this.time += dt;
        this.overT += dt;
        this.updateEffects(dt);
        break;
    }
  }

  private simPlay(dt: number) {
    if (this.freezeT > 0) this.freezeT -= dt;

    // fortify lifecycle
    if (this.fortifyT > 0 || this.fortifyOn) {
      this.fortifyT -= dt;
      if (this.fortifyT <= 4 && this.fortifyT > 0) {
        const brick = Math.floor(this.time * 6) % 2 === 0;
        this.setRing(brick ? 1 : 2);
      } else if (this.fortifyT <= 0) {
        this.fortifyT = 0;
        this.fortifyOn = false;
        this.setRing(1);
      }
    }

    this.updatePlayer(dt);
    this.updateSpawning(dt);
    this.updateEnemies(dt);
    this.updateBullets(dt);

    // powerup pickup / expiry
    if (this.powerup) {
      this.powerup.t += dt;
      if (this.powerup.t > 15) this.powerup = null;
      else if (this.player && this.rectsOverlap(this.player.x, this.player.y, 32, 32, this.powerup.x, this.powerup.y, 32, 32)) {
        this.applyPowerup(this.powerup.type);
        this.powerup = null;
      }
    }

    // pending game over
    if (this.pendingOver > 0) {
      this.pendingOver -= dt;
      if (this.pendingOver <= 0) {
        this.pendingOver = 0;
        this.gameOver(this.overReason);
        return;
      }
    }

    this.updateEffects(dt);
    this.shake = Math.max(0, this.shake - this.shake * 5 * dt - 2 * dt);

    // stage clear?
    if (
      this.eagleAlive &&
      this.pendingOver <= 0 &&
      this.queue.length === 0 &&
      this.pending.length === 0 &&
      this.enemies.length === 0
    ) {
      this.state = "clear";
      this.clearT = 0;
      this.sfx.stageClear();
      this.emit(true);
    }
  }

  private updateEffects(dt: number) {
    for (const e of this.explosions) e.t += dt;
    this.explosions = this.explosions.filter((e) => e.t < e.dur);
    for (const s of this.sparks) s.t += dt;
    this.sparks = this.sparks.filter((s) => s.t < 0.14);
    for (const p of this.popups) p.t += dt;
    this.popups = this.popups.filter((p) => p.t < 1.1);
  }

  private setRing(type: number) {
    for (const idx of this.eagleRing) this.cells[idx] = type;
  }

  /* ------------------------------ player ------------------------------ */

  private updatePlayer(dt: number) {
    if (!this.player) {
      if (this.respawnT > 0) {
        this.respawnT -= dt;
        if (this.respawnT <= 0) {
          this.player = this.makeTank("player", FX + 128, FY + 384);
          this.player.shieldT = 3;
        }
      }
      return;
    }
    const p = this.player;
    p.shieldT = Math.max(0, p.shieldT - dt);
    p.cooldown -= dt;
    p.muzzleT -= dt;
    p.hitT -= dt;

    const dir = this.getPlayerDir();
    const wantFire = this.fireDown || this.virtualFire;

    if (dir !== null) {
      if (dir !== p.dir) {
        p.dir = dir;
        // turning assist: align cross axis to half-cell grid
        if (dir === 0 || dir === 2) p.x = Math.round(p.x / 8) * 8;
        else p.y = Math.round(p.y / 8) * 8;
      }
      const speed = 92 + p.level * 10;
      const tx = DX[dir] * speed;
      const ty = DY[dir] * speed;
      const onIce = this.cellAt(p.x + 16, p.y + 16) === 5;
      const rate = onIce ? 2.4 : 24;
      p.pvx += (tx - p.pvx) * Math.min(1, rate * dt);
      p.pvy += (ty - p.pvy) * Math.min(1, rate * dt);
    } else {
      const onIce = this.cellAt(p.x + 16, p.y + 16) === 5;
      const rate = onIce ? 1.2 : 30;
      p.pvx += (0 - p.pvx) * Math.min(1, rate * dt);
      p.pvy += (0 - p.pvy) * Math.min(1, rate * dt);
    }

    p.moving = Math.abs(p.pvx) + Math.abs(p.pvy) > 4;
    if (p.moving) p.moveT += dt;
    this.moveTankAxis(p, p.pvx * dt, p.pvy * dt);

    if (wantFire && p.cooldown <= 0) {
      const maxBullets = p.level >= 2 ? 2 : 1;
      if (p.bullets < maxBullets) {
        this.fire(p, "player");
        p.cooldown = p.level >= 1 ? 0.22 : 0.36;
      }
    }
  }

  private getPlayerDir(): Dir | null {
    if (this.dirStack.length) return this.dirStack[this.dirStack.length - 1];
    return this.virtualDir;
  }

  /* ------------------------------ enemies ----------------------------- */

  private updateSpawning(dt: number) {
    this.spawnT -= dt;
    const active = this.enemies.length + this.pending.length;
    if (this.queue.length && active < 4 && this.spawnT <= 0) {
      const pts = [FX, FX + 192, FX + 384];
      for (let i = 0; i < 3; i++) {
        const x = pts[(this.spawnCycle + i) % 3];
        if (!this.areaOccupied(x, FY)) {
          this.spawnCycle = (this.spawnCycle + i + 1) % 3;
          const entry = this.queue.shift()!;
          this.pending.push({ x, y: FY, t: 0, kind: entry.kind, flash: entry.flash });
          this.spawnT = Math.max(1.3, 2.6 - this.stage * 0.15);
          break;
        }
      }
      if (this.spawnT <= 0) this.spawnT = 0.5; // all blocked, retry soon
    }
    for (const s of this.pending) s.t += dt;
    const ready = this.pending.filter((s) => s.t >= 0.9);
    if (ready.length) {
      this.pending = this.pending.filter((s) => s.t < 0.9);
      for (const s of ready) {
        if (!this.areaOccupied(s.x, s.y)) {
          this.enemies.push(this.makeTank(s.kind, s.x, s.y, s.flash));
          this.sfx.spawn();
        } else {
          this.queue.unshift({ kind: s.kind, flash: s.flash });
        }
      }
    }
  }

  private updateEnemies(dt: number) {
    const stageFireScale = Math.max(0.55, 1 - this.stage * 0.05);
    for (const e of this.enemies) {
      e.hitT -= dt;
      e.muzzleT -= dt;
      if (this.freezeT > 0) {
        e.moving = false;
        continue;
      }
      e.turnT -= dt;
      e.fireT -= dt;

      const step = e.speed * dt;
      const nx = e.x + DX[e.dir] * step;
      const ny = e.y + DY[e.dir] * step;
      const blocked = this.collidesTank(nx, ny, e);
      if (blocked || e.turnT <= 0) {
        e.moving = false;
        e.dir = this.pickEnemyDir(e);
        if (e.dir === 0 || e.dir === 2) e.x = Math.round(e.x / 8) * 8;
        else e.y = Math.round(e.y / 8) * 8;
        e.turnT = 0.8 + Math.random() * 1.8;
      } else {
        e.x = nx;
        e.y = ny;
        e.moving = true;
        e.moveT += dt;
      }

      if (e.fireT <= 0 && e.bullets < 1) {
        let prob = 0.28;
        if (this.player) prob = this.aligned(e, this.player) ? 0.85 : prob;
        if (this.eagleAlive && this.alignedWithEagle(e)) prob = Math.max(prob, 0.55);
        if (Math.random() < prob) {
          this.fire(e, "enemy");
          e.fireT = (e.fireRange[0] + Math.random() * (e.fireRange[1] - e.fireRange[0])) * stageFireScale;
        } else {
          e.fireT = 0.25;
        }
      }
    }
  }

  private pickEnemyDir(e: Tank): Dir {
    const dirs: Dir[] = [0, 1, 2, 3];
    // shuffle
    for (let i = dirs.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [dirs[i], dirs[j]] = [dirs[j], dirs[i]];
    }
    // down bias (toward the base)
    if (Math.random() < 0.35) dirs.unshift(2);
    for (const d of dirs) {
      const nx = e.x + DX[d] * 4;
      const ny = e.y + DY[d] * 4;
      if (!this.collidesTank(nx, ny, e)) return d;
    }
    return e.dir;
  }

  private aligned(e: Tank, target: Tank): boolean {
    if (e.dir === 0 || e.dir === 2) {
      if (Math.abs(e.x - target.x) > 20) return false;
      return e.dir === 0 ? target.y < e.y : target.y > e.y;
    }
    if (Math.abs(e.y - target.y) > 20) return false;
    return e.dir === 3 ? target.x < e.x : target.x > e.x;
  }

  private alignedWithEagle(e: Tank): boolean {
    if (e.dir !== 2) return false;
    const ex = FX + 192;
    return Math.abs(e.x - ex) < 24 && e.y < FY + 384;
  }

  /* ------------------------------ physics ----------------------------- */

  private cellAt(px: number, py: number): number {
    const c = Math.floor((px - FX) / CELL);
    const r = Math.floor((py - FY) / CELL);
    if (c < 0 || r < 0 || c >= GRID || r >= GRID) return 0;
    return this.cells[r * GRID + c];
  }

  private collidesTank(x: number, y: number, self: Tank): boolean {
    if (x < FX || y < FY || x + 32 > FX + FIELD || y + 32 > FY + FIELD) return true;
    const c0 = Math.floor((x - FX) / CELL);
    const c1 = Math.floor((x + 31 - FX) / CELL);
    const r0 = Math.floor((y - FY) / CELL);
    const r1 = Math.floor((y + 31 - FY) / CELL);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (BLOCK_CELLS.has(this.cells[r * GRID + c])) return true;
      }
    }
    if (this.player && this.player !== self && this.rectsOverlap(x, y, 32, 32, this.player.x, this.player.y, 32, 32)) return true;
    for (const e of this.enemies) {
      if (e !== self && this.rectsOverlap(x, y, 32, 32, e.x, e.y, 32, 32)) return true;
    }
    return false;
  }

  private areaOccupied(x: number, y: number): boolean {
    if (this.player && this.rectsOverlap(x, y, 32, 32, this.player.x, this.player.y, 32, 32)) return true;
    for (const e of this.enemies) {
      if (this.rectsOverlap(x, y, 32, 32, e.x, e.y, 32, 32)) return true;
    }
    for (const p of this.pending) {
      if (this.rectsOverlap(x, y, 32, 32, p.x, p.y, 32, 32)) return true;
    }
    return false;
  }

  private moveTankAxis(t: Tank, dx: number, dy: number) {
    // step in small increments so tanks slide flush against walls
    let rx = dx;
    while (Math.abs(rx) > 0) {
      const step = Math.sign(rx) * Math.min(2, Math.abs(rx));
      if (this.collidesTank(t.x + step, t.y, t)) {
        if (t.kind === "player") {
          t.pvx = 0;
        }
        break;
      }
      t.x += step;
      rx -= step;
    }
    let ry = dy;
    while (Math.abs(ry) > 0) {
      const step = Math.sign(ry) * Math.min(2, Math.abs(ry));
      if (this.collidesTank(t.x, t.y + step, t)) {
        if (t.kind === "player") {
          t.pvy = 0;
        }
        break;
      }
      t.y += step;
      ry -= step;
    }
  }

  private rectsOverlap(x1: number, y1: number, w1: number, h1: number, x2: number, y2: number, w2: number, h2: number) {
    return x1 < x2 + w2 && x1 + w1 > x2 && y1 < y2 + h2 && y1 + h1 > y2;
  }

  /* ------------------------------ bullets ----------------------------- */

  private fire(t: Tank, owner: "player" | "enemy") {
    const cx = t.x + 16 + DX[t.dir] * 18;
    const cy = t.y + 16 + DY[t.dir] * 18;
    let speed = 190;
    let power = t.power;
    if (owner === "player") {
      speed = t.level >= 1 ? 340 : 280;
      power = t.level >= 3 ? 3 : 1;
    }
    this.bullets.push({ x: cx, y: cy, dir: t.dir, speed, owner, power, dead: false, shooter: t });
    t.muzzleT = 0.06;
    t.bullets++;
    if (owner === "player") this.sfx.shoot();
    else this.sfx.enemyShoot();
  }

  private updateBullets(dt: number) {
    // bullet vs bullet
    for (const a of this.bullets) {
      if (a.owner !== "player" || a.dead) continue;
      for (const b of this.bullets) {
        if (b.owner !== "enemy" || b.dead) continue;
        if (this.rectsOverlap(a.x - 3, a.y - 3, 6, 6, b.x - 3, b.y - 3, 6, 6)) {
          this.killBullet(a);
          this.killBullet(b);
          this.sparks.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, t: 0 });
          this.sfx.bulletClash();
          break;
        }
      }
    }

    for (const b of this.bullets) {
      if (b.dead) continue;
      b.x += DX[b.dir] * b.speed * dt;
      b.y += DY[b.dir] * b.speed * dt;

      // bounds
      if (b.x < FX || b.y < FY || b.x > FX + FIELD || b.y > FY + FIELD) {
        this.boom(Math.max(FX, Math.min(FX + FIELD, b.x)), Math.max(FY, Math.min(FY + FIELD, b.y)), false);
        this.sfx.hitBrick();
        this.killBullet(b);
        continue;
      }

      // cells
      const c0 = Math.floor((b.x - 3 - FX) / CELL);
      const c1 = Math.floor((b.x + 3 - FX) / CELL);
      const r0 = Math.floor((b.y - 3 - FY) / CELL);
      const r1 = Math.floor((b.y + 3 - FY) / CELL);
      let hitSomething = false;
      for (let r = r0; r <= r1 && !hitSomething; r++) {
        for (let c = c0; c <= c1; c++) {
          const idx = r * GRID + c;
          const t = this.cells[idx];
          if (t === 1) {
            hitSomething = true;
          } else if (t === 2) {
            hitSomething = true;
          } else if (t === 6) {
            hitSomething = true;
          }
        }
      }
      if (hitSomething) {
        let didWork = false;
        for (let r = r0; r <= r1; r++) {
          for (let c = c0; c <= c1; c++) {
            const idx = r * GRID + c;
            const t = this.cells[idx];
            if (t === 1) {
              this.cells[idx] = 0;
              didWork = true;
            } else if (t === 2) {
              if (b.power >= 3) {
                this.cells[idx] = 0;
                didWork = true;
              }
            } else if (t === 6 && this.eagleAlive) {
              this.eagleAlive = false;
              this.boom(FX + 208, FY + 400, true);
              this.shake = 12;
              this.sfx.eagleDown();
              this.overReason = "基地被摧毁";
              this.pendingOver = 1.2;
            }
          }
        }
        if (didWork) {
          this.boom(b.x, b.y, false);
          this.sfx.hitBrick();
        } else {
          this.sparks.push({ x: b.x, y: b.y, t: 0 });
          this.sfx.hitSteel();
        }
        this.killBullet(b);
        continue;
      }

      // tanks
      if (b.owner === "player") {
        for (const e of this.enemies) {
          if (this.rectsOverlap(b.x - 3, b.y - 3, 6, 6, e.x, e.y, 32, 32)) {
            this.killBullet(b);
            this.damageEnemy(e);
            break;
          }
        }
      } else if (this.player) {
        const p = this.player;
        if (this.rectsOverlap(b.x - 3, b.y - 3, 6, 6, p.x, p.y, 32, 32)) {
          this.killBullet(b);
          if (p.shieldT <= 0) this.killPlayer();
        }
      }
    }
    this.bullets = this.bullets.filter((b) => !b.dead);
  }

  private killBullet(b: Bullet) {
    if (!b.dead) {
      b.dead = true;
      if (b.shooter) b.shooter.bullets = Math.max(0, b.shooter.bullets - 1);
    }
  }

  private damageEnemy(e: Tank) {
    e.hp--;
    e.hitT = 0.12;
    if (e.hp <= 0) {
      const def = enemyDef(e.kind);
      this.enemies = this.enemies.filter((x) => x !== e);
      this.boom(e.x + 16, e.y + 16, true);
      this.shake = Math.max(this.shake, 5);
      this.score += def.score;
      this.kills++;
      this.popup(e.x + 16, e.y, `+${def.score}`, "#ffd94a");
      this.sfx.explodeBig();
      if (e.flash) this.spawnPowerup();
    } else {
      this.sparks.push({ x: e.x + 16, y: e.y + 16, t: 0 });
      this.sfx.hitSteel();
    }
  }

  private killPlayer() {
    const p = this.player!;
    this.boom(p.x + 16, p.y + 16, true);
    this.shake = Math.max(this.shake, 8);
    this.sfx.explodeBig();
    this.player = null;
    this.lives--;
    if (this.lives > 0) {
      this.respawnT = 1.2;
    } else {
      this.overReason = "全军覆没";
      this.pendingOver = 1.4;
    }
    this.emit(true);
  }

  /* ----------------------------- powerups ----------------------------- */

  private spawnPowerup() {
    const types: PowerType[] = ["star", "tank", "shovel", "grenade", "timer", "shield"];
    const type = types[Math.floor(Math.random() * types.length)];
    for (let i = 0; i < 50; i++) {
      const x = FX + Math.floor(Math.random() * 12) * 32 + 8;
      const y = FY + Math.floor(Math.random() * 12) * 32 + 8;
      const c = this.cellAt(x + 16, y + 16);
      if (c !== 1 && c !== 2 && c !== 3 && c !== 6) {
        this.powerup = { type, x, y, t: 0 };
        this.sfx.powerup();
        return;
      }
    }
  }

  private applyPowerup(type: PowerType) {
    const p = this.player!;
    this.sfx.powerup();
    switch (type) {
      case "star":
        if (p.level < 3) {
          p.level++;
          this.popup(p.x + 16, p.y, p.level >= 3 ? "火力全开!" : "火力强化!", "#ffd94a");
        } else {
          this.score += 500;
          this.popup(p.x + 16, p.y, "+500", "#ffd94a");
        }
        break;
      case "shield":
        p.shieldT = 15;
        this.popup(p.x + 16, p.y, "无敌护盾!", "#39c5cf");
        break;
      case "shovel":
        this.fortifyT = 20;
        this.fortifyOn = true;
        this.setRing(2);
        this.sfx.shovel();
        this.popup(FX + 208, FY + 360, "基地堡垒化!", "#f7b52c");
        break;
      case "grenade":
        for (const e of this.enemies) {
          this.boom(e.x + 16, e.y + 16, true);
          this.score += enemyDef(e.kind).score;
          this.kills++;
        }
        this.enemies = [];
        this.shake = 10;
        this.sfx.explodeBig();
        this.popup(p.x + 16, p.y, "全屏歼灭!", "#e23b2e");
        break;
      case "timer":
        this.freezeT = 12;
        this.sfx.freeze();
        this.popup(p.x + 16, p.y, "敌军冻结!", "#39c5cf");
        break;
      case "tank":
        this.lives++;
        this.sfx.extraLife();
        this.popup(p.x + 16, p.y, "+1 UP", "#43b047");
        break;
    }
    this.emit(true);
  }

  private boom(x: number, y: number, big: boolean) {
    this.explosions.push({ x, y, big, t: 0, dur: big ? 0.42 : 0.24 });
  }

  private popup(x: number, y: number, text: string, color: string) {
    this.popups.push({ x, y, text, t: 0, color });
  }

  /* ------------------------------ render ------------------------------ */

  private render() {
    const g = this.ctx;
    g.fillStyle = "#000000";
    g.fillRect(0, 0, VIEW_W, VIEW_H);

    if (this.state === "title") {
      this.drawTitle(g);
      return;
    }

    // field with screen shake
    const sx = this.shake > 0.2 ? (Math.random() - 0.5) * this.shake : 0;
    const sy = this.shake > 0.2 ? (Math.random() - 0.5) * this.shake : 0;
    g.save();
    g.translate(Math.round(sx), Math.round(sy));

    this.drawField(g);
    this.drawTanks(g);
    this.drawFx(g);
    // forest pass (tanks & bullets hide underneath, classic style)
    for (let r = 0; r < GRID; r++) {
      for (let c = 0; c < GRID; c++) {
        if (this.cells[r * GRID + c] === 4) drawTile(g, 4, FX + c * CELL, FY + r * CELL, this.time);
      }
    }
    this.drawPopups(g);
    g.restore();

    this.drawPanel(g);

    if (this.state === "stage") this.drawCurtain(g);
    if (this.state === "pause") this.drawPause(g);
    if (this.state === "clear") this.drawClear(g);
    if (this.state === "over") this.drawOver(g);
  }

  private drawField(g: CanvasRenderingContext2D) {
    g.fillStyle = "#050505";
    g.fillRect(FX, FY, FIELD, FIELD);
    // ground pass: ice & water
    for (let r = 0; r < GRID; r++) {
      for (let c = 0; c < GRID; c++) {
        const t = this.cells[r * GRID + c];
        if (t === 5 || t === 3) drawTile(g, t, FX + c * CELL, FY + r * CELL, this.time);
      }
    }
    // walls pass
    for (let r = 0; r < GRID; r++) {
      for (let c = 0; c < GRID; c++) {
        const t = this.cells[r * GRID + c];
        if (t === 1 || t === 2) drawTile(g, t, FX + c * CELL, FY + r * CELL, this.time);
      }
    }
    // eagle
    g.drawImage(getEagle(!this.eagleAlive), FX + 192, FY + 384);
    if (this.eagleAlive && Math.floor(this.time * 3) % 7 === 0) {
      g.fillStyle = "rgba(255,233,168,0.25)";
      g.fillRect(FX + 192, FY + 384, 32, 32);
    }
    // powerup
    if (this.powerup) drawPowerupBox(g, this.powerup.x, this.powerup.y, this.powerup.type, this.time + this.powerup.t);
  }

  private drawTanks(g: CanvasRenderingContext2D) {
    const drawTank = (t: Tank) => {
      const frame = t.moving ? Math.floor(t.moveT * 10) % 2 : 0;
      const opts: { armor?: number; flashOn?: boolean; white?: boolean } = {};
      if (t.kind === "armor") opts.armor = Math.max(0, Math.min(3, 4 - t.hp));
      if (t.flash) opts.flashOn = Math.floor(this.time * 6) % 2 === 0;
      if (t.hitT > 0) opts.white = true;
      g.drawImage(getTank(t.kind, t.dir, frame, opts), t.x, t.y);
      if (t.muzzleT > 0) {
        const mx = t.x + 16 + DX[t.dir] * 17;
        const my = t.y + 16 + DY[t.dir] * 17;
        g.fillStyle = "#ffd94a";
        g.fillRect(mx - 3, my - 3, 6, 6);
        g.fillStyle = "#ffffff";
        g.fillRect(mx - 1, my - 1, 2, 2);
      }
      if (t.kind === "player" && t.shieldT > 0) {
        if (t.shieldT > 3 || Math.floor(this.time * 8) % 2 === 0) drawShieldRing(g, t.x + 16, t.y + 16, this.time);
      }
      if (t.kind !== "player" && this.freezeT > 0) {
        g.fillStyle = "rgba(57,197,207,0.28)";
        g.fillRect(t.x, t.y, 32, 32);
        g.fillStyle = "#9ff3ff";
        g.fillRect(t.x + 2, t.y + 2, 4, 2);
        g.fillRect(t.x + 26, t.y + 28, 4, 2);
      }
    };
    for (const e of this.enemies) drawTank(e);
    if (this.player) drawTank(this.player);
    for (const s of this.pending) drawSpawnFlash(g, s.x + 16, s.y + 16, s.t);
  }

  private drawFx(g: CanvasRenderingContext2D) {
    for (const b of this.bullets) drawBullet(g, Math.round(b.x), Math.round(b.y), b.dir);
    for (const e of this.explosions) {
      const frame = Math.min(2, Math.floor((e.t / e.dur) * 3));
      const img = getExplosion(e.big, frame);
      g.drawImage(img, e.x - img.width / 2, e.y - img.height / 2);
    }
    for (const s of this.sparks) {
      const on = Math.floor(s.t * 30) % 2 === 0;
      g.fillStyle = on ? "#ffffff" : "#ffd94a";
      g.fillRect(s.x - 2, s.y - 6, 4, 12);
      g.fillRect(s.x - 6, s.y - 2, 12, 4);
    }
  }

  private drawPopups(g: CanvasRenderingContext2D) {
    g.textAlign = "center";
    for (const p of this.popups) {
      const cjk = /[\u4e00-\u9fff]/.test(p.text);
      g.font = cjk ? '13px "ZCOOL KuaiLe", sans-serif' : '8px "Press Start 2P", monospace';
      const alpha = Math.max(0, 1 - p.t / 1.1);
      const y = p.y - p.t * 22;
      g.globalAlpha = alpha;
      g.fillStyle = "#000000";
      for (const [ox, oy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        g.fillText(p.text, p.x + ox, y + oy);
      }
      g.fillStyle = p.color;
      g.fillText(p.text, p.x, y);
      g.globalAlpha = 1;
    }
  }

  private drawPanel(g: CanvasRenderingContext2D) {
    g.fillStyle = "#0a0a0a";
    g.fillRect(PANEL_X, 0, VIEW_W - PANEL_X, VIEW_H);
    g.fillStyle = "#2a3350";
    g.fillRect(PANEL_X, 0, 2, VIEW_H);

    const cx = PANEL_X + (VIEW_W - PANEL_X) / 2;

    // remaining enemies
    g.fillStyle = "#8a94b8";
    g.font = '7px "Press Start 2P", monospace';
    g.textAlign = "center";
    g.fillText("ENEMY", cx, 18);
    const left = this.queue.length + this.pending.length;
    for (let i = 0; i < left; i++) {
      const col = i % 2;
      const row = Math.floor(i / 2);
      g.drawImage(this.miniEnemy, PANEL_X + 18 + col * 26, 26 + row * 15);
    }

    // player lives
    g.fillStyle = "#2a3350";
    g.fillRect(PANEL_X + 12, 196, VIEW_W - PANEL_X - 24, 2);
    g.fillStyle = "#8a94b8";
    g.fillText("1P", cx, 214);
    g.drawImage(this.miniPlayer, cx - 7, 222);
    g.fillStyle = "#f7c53c";
    g.font = '12px "Press Start 2P", monospace';
    g.fillText(String(Math.max(0, this.lives)), cx, 252);

    // stage flag
    g.fillStyle = "#2a3350";
    g.fillRect(PANEL_X + 12, 268, VIEW_W - PANEL_X - 24, 2);
    drawFlagIcon(g, cx - 8, 280);
    g.fillStyle = "#8a94b8";
    g.font = '7px "Press Start 2P", monospace';
    g.fillText("STAGE", cx, 308);
    g.fillStyle = "#f7b52c";
    g.font = '12px "Press Start 2P", monospace';
    g.fillText(String(this.stage), cx, 324);

    // hi score + sound
    g.fillStyle = "#8a94b8";
    g.font = '7px "Press Start 2P", monospace';
    g.fillText("HI", cx, 350);
    g.fillStyle = "#cfcfcf";
    g.fillText(String(this.hiscore).padStart(6, "0"), cx, 362);
    drawSpeakerIcon(g, cx - 8, 378, this.sfx.muted);

    // status flags
    let statusY = 410;
    if (this.freezeT > 0 && Math.floor(this.time * 4) % 2 === 0) {
      g.fillStyle = "#39c5cf";
      g.fillText("FREEZE", cx, statusY);
      statusY += 12;
    }
    if (this.fortifyT > 0 && Math.floor(this.time * 4) % 2 === 0) {
      g.fillStyle = "#f7b52c";
      g.fillText("FORT", cx, statusY);
    }
  }

  private drawCurtain(g: CanvasRenderingContext2D) {
    const t = this.curtainT;
    let cover: number; // 0..1 how closed
    if (t < 0.35) cover = t / 0.35;
    else if (t < 1.9) cover = 1;
    else cover = Math.max(0, 1 - (t - 1.9) / 0.5);

    const half = (FIELD / 2) * cover;
    g.fillStyle = "#8a8a8a";
    g.fillRect(FX, FY, half, FIELD);
    g.fillRect(FX + FIELD - half, FY, half, FIELD);
    g.fillStyle = "#5f5f5f";
    g.fillRect(FX + half - 4, FY, 4, FIELD);
    g.fillRect(FX + FIELD - half, FY, 4, FIELD);

    if (cover >= 1) {
      g.fillStyle = "#1a1a1a";
      g.font = '18px "Press Start 2P", monospace';
      g.textAlign = "center";
      g.fillText(`STAGE ${this.stage}`, FX + FIELD / 2, FY + FIELD / 2 - 6);
      g.drawImage(getEagle(false), FX + FIELD / 2 - 16, FY + FIELD / 2 + 16);
      g.drawImage(getTank("player", 1, Math.floor(this.time * 6) % 2), FX + FIELD / 2 - 64, FY + FIELD / 2 + 8);
      g.drawImage(getTank("basic", 3, Math.floor(this.time * 6) % 2), FX + FIELD / 2 + 32, FY + FIELD / 2 + 8);
    }
  }

  private drawPause(g: CanvasRenderingContext2D) {
    // time is frozen while paused — blink with the wall clock instead
    if (Math.floor(performance.now() / 500) % 2 === 0) return;
    g.fillStyle = "#f4f4f4";
    g.font = '16px "Press Start 2P", monospace';
    g.textAlign = "center";
    g.fillText("PAUSE", FX + FIELD / 2, FY + FIELD / 2);
    g.font = '9px "ZCOOL KuaiLe", sans-serif';
    g.fillStyle = "#8a94b8";
    g.fillText("按 P 继续战斗", FX + FIELD / 2, FY + FIELD / 2 + 20);
  }

  private drawClear(g: CanvasRenderingContext2D) {
    g.fillStyle = "rgba(0,0,0,0.55)";
    g.fillRect(FX, FY, FIELD, FIELD);
    const cx = FX + FIELD / 2;
    g.textAlign = "center";
    g.fillStyle = "#f7b52c";
    g.font = '16px "Press Start 2P", monospace';
    g.fillText("STAGE CLEAR", cx, FY + FIELD / 2 - 24);
    g.fillStyle = "#f4f4f4";
    g.font = '10px "Press Start 2P", monospace';
    g.fillText(`SCORE ${this.score}`, cx, FY + FIELD / 2 + 8);
    g.fillStyle = "#43b047";
    g.font = '14px "ZCOOL KuaiLe", sans-serif';
    g.fillText(`击破 ${this.kills} 辆 · 进入第 ${this.stage + 1} 关`, cx, FY + FIELD / 2 + 34);
  }

  private drawOver(g: CanvasRenderingContext2D) {
    const t = this.overT;
    const progress = Math.min(1, t / 1.5);
    const y = FY + FIELD - (FIELD / 2) * progress;
    g.fillStyle = "rgba(0,0,0,0.5)";
    g.fillRect(FX, FY, FIELD, FIELD);
    g.textAlign = "center";
    g.fillStyle = "#e23b2e";
    g.font = '20px "Press Start 2P", monospace';
    g.fillText("GAME", FX + FIELD / 2, y - 12);
    g.fillText("OVER", FX + FIELD / 2, y + 14);

    if (t > 2.2) {
      const px = FX + FIELD / 2 - 110;
      const py = FY + FIELD / 2 - 78;
      g.fillStyle = "#131826";
      g.fillRect(px, py, 220, 156);
      g.strokeStyle = "#f7b52c";
      g.lineWidth = 2;
      g.strokeRect(px + 3, py + 3, 214, 150);
      g.fillStyle = "#f7b52c";
      g.font = '22px "ZCOOL KuaiLe", sans-serif';
      g.fillText("战 斗 结 束", FX + FIELD / 2, py + 34);
      g.fillStyle = "#e8ecf8";
      g.font = '15px "ZCOOL KuaiLe", sans-serif';
      g.fillText(this.overReason, FX + FIELD / 2, py + 58);
      g.fillStyle = "#cfcfcf";
      g.font = '9px "Press Start 2P", monospace';
      g.fillText(`SCORE ${this.score}`, FX + FIELD / 2, py + 82);
      g.fillText(`KILLS ${this.kills}`, FX + FIELD / 2, py + 100);
      g.fillStyle = "#f7b52c";
      g.fillText(`HI    ${this.hiscore}`, FX + FIELD / 2, py + 118);
      if (Math.floor(this.time * 2) % 2 === 0) {
        g.fillStyle = "#39c5cf";
        g.font = '11px "ZCOOL KuaiLe", sans-serif';
        g.fillText("按 ENTER 返回标题", FX + FIELD / 2, py + 142);
      }
    }
  }

  private drawTitle(g: CanvasRenderingContext2D) {
    const t = this.time;
    // ambient pixel grid + glow
    g.strokeStyle = "rgba(42,51,80,0.35)";
    g.lineWidth = 1;
    for (let x = 0; x <= VIEW_W; x += 32) {
      g.beginPath();
      g.moveTo(x + 0.5, 0);
      g.lineTo(x + 0.5, VIEW_H);
      g.stroke();
    }
    for (let y = 0; y <= VIEW_H; y += 32) {
      g.beginPath();
      g.moveTo(0, y + 0.5);
      g.lineTo(VIEW_W, y + 0.5);
      g.stroke();
    }
    const grad = g.createRadialGradient(VIEW_W / 2, 90, 20, VIEW_W / 2, 90, 320);
    grad.addColorStop(0, "rgba(226,59,46,0.16)");
    grad.addColorStop(1, "rgba(226,59,46,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, VIEW_W, VIEW_H);

    // frame
    g.strokeStyle = "#2a3350";
    g.lineWidth = 4;
    g.strokeRect(6, 6, VIEW_W - 12, VIEW_H - 12);
    g.fillStyle = "#f7b52c";
    for (const [cx2, cy2] of [
      [6, 6],
      [VIEW_W - 10, 6],
      [6, VIEW_H - 10],
      [VIEW_W - 10, VIEW_H - 10],
    ]) {
      g.fillRect(cx2, cy2, 4, 4);
    }

    g.textAlign = "center";
    // logo
    g.font = '26px "Press Start 2P", monospace';
    g.fillStyle = "#8c1a12";
    g.fillText("BATTLE CITY", VIEW_W / 2 + 4, 92);
    g.fillStyle = "#f7b52c";
    g.fillText("BATTLE CITY", VIEW_W / 2, 88);

    g.font = '38px "ZCOOL KuaiLe", sans-serif';
    g.fillStyle = "#3a0d08";
    g.fillText("坦 克 大 战", VIEW_W / 2 + 3, 141);
    g.fillStyle = "#e23b2e";
    g.fillText("坦 克 大 战", VIEW_W / 2, 138);

    // flanking tanks
    const iconY = 118;
    g.drawImage(this.titleFlanks[0], VIEW_W / 2 - 190, iconY);
    g.drawImage(this.titleFlanks[1], VIEW_W / 2 - 160, iconY);
    g.drawImage(this.titleFlanks[2], VIEW_W / 2 + 140, iconY);
    g.drawImage(this.titleFlanks[3], VIEW_W / 2 + 170, iconY);

    // menu
    const items = ["开 始 战 斗", `音效 : ${this.sfx.muted ? "关" : "开"}`];
    items.forEach((label, i) => {
      const y = 208 + i * 34;
      const sel = i === this.menuIdx;
      if (sel) {
        g.fillStyle = "rgba(226,59,46,0.12)";
        g.fillRect(VIEW_W / 2 - 120, y - 20, 240, 30);
        g.drawImage(getTank("player", 1, Math.floor(t * 8) % 2), VIEW_W / 2 - 116, y - 18);
      }
      g.font = '20px "ZCOOL KuaiLe", sans-serif';
      g.fillStyle = sel ? "#ffe9a8" : "#8a94b8";
      g.fillText(label, VIEW_W / 2 + 8, y);
    });

    // stage select
    g.font = '11px "Press Start 2P", monospace';
    g.fillStyle = "#f7b52c";
    g.fillText(`STAGE ${this.stageSel}`, VIEW_W / 2, 292);
    const blink = Math.floor(t * 3) % 2 === 0;
    g.fillStyle = blink ? "#e23b2e" : "#8a94b8";
    g.fillText("<", VIEW_W / 2 - 84, 292);
    g.fillText(">", VIEW_W / 2 + 84, 292);
    g.font = '11px "ZCOOL KuaiLe", sans-serif';
    g.fillStyle = "#8a94b8";
    g.fillText("← → 选择关卡", VIEW_W / 2, 310);

    // tank parade
    const px = ((t * 46) % (VIEW_W + 120)) - 60;
    g.drawImage(getTank("player", 1, Math.floor(t * 10) % 2), px, 336);
    g.drawImage(getTank("basic", 1, Math.floor(t * 10 + 0.5) % 2), px - 56, 336);
    g.drawImage(getTank("fast", 1, Math.floor(t * 12) % 2), px - 104, 336);

    // blinking prompt
    if (Math.floor(t * 1.6) % 2 === 0) {
      g.font = '10px "Press Start 2P", monospace';
      g.fillStyle = "#f4f4f4";
      g.fillText("PRESS ENTER TO START", VIEW_W / 2, 396);
    }
    g.font = '11px "ZCOOL KuaiLe", sans-serif';
    g.fillStyle = "#5d6788";
    g.fillText("方向键 / WASD 移动 · 空格 开火 · M 静音", VIEW_W / 2, 420);
    g.font = '8px "Press Start 2P", monospace';
    g.fillStyle = "#f7b52c";
    g.textAlign = "right";
    g.fillText(`HI ${String(this.hiscore).padStart(6, "0")}`, VIEW_W - 18, 28);
    g.textAlign = "center";
  }

  /* ------------------------------- emit ------------------------------- */

  private emit(force: boolean) {
    const s: GameStats = {
      score: this.score,
      hiscore: this.hiscore,
      lives: this.lives,
      stage: this.stage,
      enemiesLeft: this.queue.length + this.pending.length,
      kills: this.kills,
      state: this.state,
      muted: this.sfx.muted,
      level: this.player?.level ?? 0,
    };
    const key = JSON.stringify(s);
    if (force || key !== this.lastEmit) {
      this.lastEmit = key;
      this.onStats(s);
    }
  }
}

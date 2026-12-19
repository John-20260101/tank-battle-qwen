import { useEffect, useRef, useState, type MutableRefObject, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { BattleCityGame, type GameStats } from "./game/engine";
import { paintLegendPower, paintLegendTank, type PowerType, type TankKind } from "./game/sprites";

/* ------------------------- tiny sprite canvas ------------------------- */

function PixelSprite({ paint, size }: { paint: () => HTMLCanvasElement; size: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    cv.width = size;
    cv.height = size;
    const g = cv.getContext("2d")!;
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, size, size);
    const src = paint();
    g.drawImage(src, 0, 0, src.width, src.height, 0, 0, size, size);
  }, [paint, size]);
  return <canvas ref={ref} className="pixelated" style={{ width: size, height: size }} />;
}

/* ------------------------------ data bits ----------------------------- */

const ENEMY_INFO: Array<{ kind: TankKind; name: string; pts: number; note: string; color: string }> = [
  { kind: "basic", name: "普通坦克", pts: 100, note: "标准巡逻单位", color: "#cfcfcf" },
  { kind: "fast", name: "高速坦克", pts: 200, note: "移动速度极快", color: "#4fc4d8" },
  { kind: "power", name: "强力坦克", pts: 300, note: "炮弹可击碎钢墙", color: "#f06a52" },
  { kind: "armor", name: "装甲坦克", pts: 400, note: "需命中 4 发 · 会变色", color: "#3fae4c" },
];

const POWER_INFO: Array<{ type: PowerType; name: string; note: string }> = [
  { type: "star", name: "火力强化", note: "三连升级 · 满级碎钢" },
  { type: "shield", name: "无敌护盾", note: "15 秒免疫伤害" },
  { type: "shovel", name: "基地堡垒", note: "钢墙护卫基地 20 秒" },
  { type: "grenade", name: "全灭炸弹", note: "瞬间消灭全场敌军" },
  { type: "timer", name: "时间冻结", note: "冻结敌军 12 秒" },
  { type: "tank", name: "增援坦克", note: "生命 +1" },
];

const STATE_LABEL: Record<GameStats["state"], { text: string; color: string }> = {
  title: { text: "待命", color: "#8a94b8" },
  stage: { text: "出击", color: "#39c5cf" },
  play: { text: "战斗中", color: "#43b047" },
  pause: { text: "已暂停", color: "#f7b52c" },
  clear: { text: "关卡完成", color: "#f7b52c" },
  over: { text: "战斗结束", color: "#e23b2e" },
};

const DEFAULT_STATS: GameStats = {
  score: 0,
  hiscore: 0,
  lives: 3,
  stage: 1,
  enemiesLeft: 20,
  kills: 0,
  state: "title",
  muted: false,
  level: 0,
};

/* ------------------------------ sections ------------------------------ */

function PanelTitle({ children, color }: { children: ReactNode; color: string }) {
  return (
    <div
      className="pixel-panel-header -mx-4 -mt-4 mb-3 flex items-center gap-2 border-b-2 border-black px-4 py-2"
      style={{ background: color }}
    >
      <span className="inline-block h-2.5 w-2.5 bg-black" />
      <span className="font-display text-lg leading-none tracking-widest text-black">{children}</span>
    </div>
  );
}

function StatRow({ label, value, color = "#e8ecf8" }: { label: string; value: string | number; color?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-xs text-ink-dim">{label}</span>
      <span key={String(value)} className="stat-pop font-pixel text-[11px]" style={{ color }}>
        {value}
      </span>
    </div>
  );
}

/* ------------------------------ touch pad ----------------------------- */

function TouchPad({ game }: { game: MutableRefObject<BattleCityGame | null> }) {
  const bind = (key: "up" | "down" | "left" | "right" | "fire") => ({
    onPointerDown: (e: RPointerEvent) => {
      e.preventDefault();
      game.current?.setVirtualKey(key, true);
    },
    onPointerUp: () => game.current?.setVirtualKey(key, false),
    onPointerLeave: () => game.current?.setVirtualKey(key, false),
    onPointerCancel: () => game.current?.setVirtualKey(key, false),
  });
  const cls =
    "pixel-btn flex h-14 w-14 items-center justify-center bg-panel text-lg text-fc-gold-light select-none touch-none";
  return (
    <div className="mt-4 flex items-center justify-between gap-6 md:hidden">
      <div className="grid grid-cols-3 gap-1.5">
        <div />
        <button className={cls} {...bind("up")} aria-label="上">▲</button>
        <div />
        <button className={cls} {...bind("left")} aria-label="左">◀</button>
        <div />
        <button className={cls} {...bind("right")} aria-label="右">▶</button>
        <div />
        <button className={cls} {...bind("down")} aria-label="下">▼</button>
        <div />
      </div>
      <button
        className="pixel-btn h-20 w-20 rounded-full bg-fc-red font-pixel text-xs text-white"
        {...bind("fire")}
      >
        FIRE
      </button>
    </div>
  );
}

/* -------------------------------- app -------------------------------- */

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<BattleCityGame | null>(null);
  const [stats, setStats] = useState<GameStats>(DEFAULT_STATS);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const game = new BattleCityGame(cv, setStats);
    gameRef.current = game;
    return () => {
      game.destroy();
      gameRef.current = null;
    };
  }, []);

  const st = STATE_LABEL[stats.state];
  const startLabel =
    stats.state === "play" ? "PAUSE" : stats.state === "pause" ? "RESUME" : "START";

  return (
    <div className="page-grid relative min-h-screen overflow-hidden bg-night font-body text-ink">
      {/* ambient glows */}
      <div className="glow-drift pointer-events-none absolute -top-32 left-1/4 h-96 w-96 rounded-full bg-fc-red/10 blur-3xl" />
      <div
        className="glow-drift pointer-events-none absolute -bottom-40 right-1/5 h-96 w-96 rounded-full bg-fc-cyan/10 blur-3xl"
        style={{ animationDelay: "2.5s" }}
      />

      <div className="relative mx-auto max-w-6xl px-4 pb-10 pt-6">
        {/* ----------------------------- header ----------------------------- */}
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="pixel-panel flex h-14 w-14 items-center justify-center bg-fc-red">
              <PixelSprite paint={() => paintLegendTank("player")} size={44} />
            </div>
            <div>
              <h1 className="font-pixel logo-shadow text-xl leading-none text-fc-gold sm:text-2xl">
                BATTLE CITY
              </h1>
              <p className="font-display cn-shadow mt-2 text-xl leading-none tracking-[0.3em] text-fc-red">
                坦克大战
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="pixel-panel px-4 py-2.5 text-right">
              <div className="text-[10px] tracking-widest text-ink-dim">最高分 HI-SCORE</div>
              <div key={stats.hiscore} className="stat-pop font-pixel text-sm text-fc-gold">
                {String(stats.hiscore).padStart(6, "0")}
              </div>
            </div>
            <button
              onClick={() => gameRef.current?.toggleMute()}
              className="pixel-btn bg-panel px-4 py-3 text-[10px] text-fc-cyan"
              title="快捷键 M"
            >
              {stats.muted ? "SOUND OFF" : "SOUND ON"}
            </button>
          </div>
        </header>

        {/* ------------------------------ main ------------------------------ */}
        <main className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          {/* console */}
          <section>
            <div className="pixel-panel bg-gradient-to-b from-[#1d2434] to-[#10141f] p-4 sm:p-5">
              {/* screen */}
              <div className="relative border-4 border-black bg-black shadow-[inset_0_0_40px_rgba(0,0,0,0.9)]">
                <canvas
                  ref={canvasRef}
                  className="pixelated block h-auto w-full"
                  style={{ aspectRatio: "512 / 448" }}
                />
                <div className="crt-scanlines pointer-events-none absolute inset-0 opacity-60" />
                <div className="crt-vignette pointer-events-none absolute inset-0" />
                <div className="crt-glare pointer-events-none absolute inset-0" />
                <div className="pointer-events-none absolute inset-0 overflow-hidden">
                  <div className="scan-sweep absolute inset-x-0 h-24 bg-gradient-to-b from-transparent via-white/[0.04] to-transparent" />
                </div>
              </div>

              {/* console control bar */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <span className="led-pulse inline-block h-2.5 w-2.5 rounded-full bg-fc-red" />
                  <span className="font-pixel text-[8px] text-ink-dim">
                    POWER ·{" "}
                    <span style={{ color: st.color }} className="blink-hard">
                      {st.text}
                    </span>
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => gameRef.current?.restart()}
                    className="pixel-btn bg-[#3a4258] px-4 py-2 text-[9px] text-ink"
                  >
                    SELECT·重开
                  </button>
                  <button
                    onClick={() => gameRef.current?.primaryAction()}
                    className="pixel-btn bg-[#3a4258] px-4 py-2 text-[9px] text-fc-gold-light"
                  >
                    {startLabel}
                  </button>
                  <button
                    onClick={() => gameRef.current?.toggleMute()}
                    className="pixel-btn h-11 w-11 rounded-full bg-fc-red text-[9px] text-white"
                    aria-label="静音"
                  >
                    A
                  </button>
                  <button
                    onClick={() => gameRef.current?.restart()}
                    className="pixel-btn h-11 w-11 rounded-full bg-fc-red text-[9px] text-white"
                    aria-label="重新开始"
                  >
                    B
                  </button>
                </div>
              </div>
            </div>

            <TouchPad game={gameRef} />

            {/* quick tips under console */}
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-ink-dim">
              <span className="flex items-center gap-1.5">
                <span className="keycap">↑↓←→</span>/<span className="keycap">WASD</span> 移动
              </span>
              <span className="flex items-center gap-1.5">
                <span className="keycap">SPACE</span> 开火
              </span>
              <span className="flex items-center gap-1.5">
                <span className="keycap">ENTER</span> 开始
              </span>
              <span className="flex items-center gap-1.5">
                <span className="keycap">P</span> 暂停
              </span>
              <span className="flex items-center gap-1.5">
                <span className="keycap">M</span> 静音
              </span>
            </div>
          </section>

          {/* --------------------------- side panels --------------------------- */}
          <aside className="flex flex-col gap-5">
            {/* battle status */}
            <div className="pixel-panel p-4">
              <PanelTitle color="#f7b52c">作战情报</PanelTitle>
              <div className="grid grid-cols-2 gap-x-6 gap-y-2.5">
                <StatRow label="得分" value={stats.score} color="#f7b52c" />
                <StatRow label="关卡" value={String(stats.stage).padStart(2, "0")} color="#39c5cf" />
                <StatRow label="生命" value={stats.lives} color="#43b047" />
                <StatRow label="火力" value={"★".repeat(Math.max(1, stats.level)) || "★"} color="#e23b2e" />
                <StatRow label="残余敌军" value={stats.enemiesLeft} color="#cfcfcf" />
                <StatRow label="击破" value={stats.kills} color="#e8ecf8" />
              </div>
            </div>

            {/* enemy roster */}
            <div className="pixel-panel p-4">
              <PanelTitle color="#e23b2e">敌军档案</PanelTitle>
              <ul className="flex flex-col gap-2.5">
                {ENEMY_INFO.map((e) => (
                  <li
                    key={e.kind}
                    className="group flex items-center gap-3 border-2 border-transparent bg-panel2 px-2 py-1.5 transition-colors duration-150 hover:border-line"
                  >
                    <PixelSprite paint={() => paintLegendTank(e.kind)} size={36} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-display text-base tracking-wider" style={{ color: e.color }}>
                          {e.name}
                        </span>
                        <span className="font-pixel text-[9px] text-fc-gold">{e.pts} PTS</span>
                      </div>
                      <div className="truncate text-[11px] text-ink-dim">{e.note}</div>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="mt-2.5 flex items-center gap-1.5 border-t-2 border-line pt-2.5">
                <span className="text-[11px] text-ink-dim">装甲受损变色：</span>
                {[0, 1, 2, 3].map((s) => (
                  <PixelSprite key={s} paint={() => paintLegendTank("armor", s)} size={22} />
                ))}
              </div>
            </div>

            {/* powerups */}
            <div className="pixel-panel p-4">
              <PanelTitle color="#39c5cf">战场补给</PanelTitle>
              <div className="grid grid-cols-2 gap-2.5">
                {POWER_INFO.map((p) => (
                  <div
                    key={p.type}
                    className="flex items-center gap-2.5 bg-panel2 px-2 py-1.5 transition-transform duration-150 hover:-translate-y-0.5"
                  >
                    <PixelSprite paint={() => paintLegendPower(p.type)} size={34} />
                    <div className="min-w-0">
                      <div className="font-display text-sm leading-tight tracking-wider text-ink">{p.name}</div>
                      <div className="text-[10px] leading-tight text-ink-dim">{p.note}</div>
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-2.5 border-t-2 border-line pt-2 text-[11px] leading-relaxed text-ink-dim">
                红色闪烁的敌军坦克携带补给 —— 击破它，驶过掉落物即可拾取。
              </p>
            </div>
          </aside>
        </main>

        {/* ----------------------------- footer ----------------------------- */}
        <footer className="mt-8 overflow-hidden border-y-2 border-line py-2">
          <div className="marquee-x flex w-max gap-10 whitespace-nowrap font-pixel text-[8px] text-ink-dim">
            {Array.from({ length: 2 }).map((_, i) => (
              <span key={i} className="flex gap-10">
                <span>BATTLE CITY</span>
                <span className="text-fc-red">▲</span>
                <span>坦克大战</span>
                <span className="text-fc-gold">▲</span>
                <span>PIXEL TRIBUTE 1985</span>
                <span className="text-fc-cyan">▲</span>
                <span>PROTECT THE EAGLE</span>
                <span className="text-fc-green">▲</span>
                <span>守护基地 全灭敌军</span>
                <span className="text-fc-red">▲</span>
              </span>
            ))}
          </div>
        </footer>
      </div>
    </div>
  );
}

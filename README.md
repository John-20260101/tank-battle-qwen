# 坦克大战 · BATTLE CITY

一个用 React 19 + TypeScript + Vite + Tailwind CSS 编写的像素风坦克大战网页游戏，Canvas 绘制，程序化音效，无外部图片素材。

## 运行

需要 Node.js 18+。

```bash
npm install
npm run dev
```

浏览器打开终端提示的本地地址（默认 `http://localhost:5173/`）。

## 构建

```bash
npm run build
```

产物为单文件 `dist/index.html`（由 `vite-plugin-singlefile` 内联），可直接用浏览器打开。

## 操作

| 按键 | 功能 |
|---|---|
| 方向键 / WASD | 移动坦克 |
| 空格 / J | 开火 |
| Enter | 开始游戏 |
| P / Esc | 暂停 |
| M | 静音 |

移动设备可使用屏幕上的虚拟方向键与 FIRE 按钮。

## 玩法

保护基地（ Eagle ）不被摧毁，消灭关卡内全部敌方坦克即可过关。击毁带有道具标记敌方坦克会掉落强化道具，包括火力升级、护盾、基地壁垒、全灭炸弹、时间冻结与增援坦克。

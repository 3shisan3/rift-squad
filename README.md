# 裂隙小队（rift-squad）

**一句话卖点：敌人下一步全画在网格上——炸墙改地形、架掩体卡位，5 回合内把 3 人小队带出裂隙矿区。**

回合制小队战术：3 名队员进入 6×6 裂隙矿区，敌人的移动、冲撞、炮击、自爆意图全部可见；玩家靠定向爆破拆墙开线、部署掩体截断通路、击退撞墙与推入深渊来化解，而不是拼数值。任意队员阵亡或回合耗尽即失败。

- **线上试玩**：https://3shisan3.github.io/rift-squad/
- **当前版本**：`v1.0.0`
- **技术栈**：原生 ES Modules + Canvas 2D，无构建链、无 npm 依赖、运行时零外链
- **运行时体量**：约 1.13 MB（素材 72 个文件、约 1.01 MB；源码 16 个文件、约 150 KB），按 8 个素材包随矿区层懒加载

## 宣传素材

| 文件 | 内容 |
| --- | --- |
| `docs/promo/battle-desktop.png` | 桌面端 1280×900 激战：3 队员、9 条敌人意图、技能瞄准同时在场 |
| `docs/promo/battle-mobile.png` | 390×844 竖屏对局，验证手机端完整可玩 |
| `docs/promo/victory-desktop.png` | 清场结算页（星级、本局得分、历史最高与得分拆解） |
| `docs/promo/victory-mobile.png` | 竖屏结算页，可直接用于移动端投放 |

宣传图与 QA 脚本同放 `docs/`，不进入运行时资源目录，也不参与页面加载。

## 玩法

- **3 人小队，各一近战 / 一远程 / 一地形改造**
  - **先锋 · 铁壁**：`盾击突刺`（2 伤 + 击退 1 格，撞墙或互撞额外 1 伤，推入深渊直接击落）；`铁壁固守`（+2 护盾并卡位）
  - **狙击 · 鹰眼**：`穿甲磁轨`（直线 5 格 3 伤 + 击退）；`磁钩牵引`（越墙 1 伤并把目标拉近 1 格）
  - **爆破 · 火药**：`定向爆破`（抛射拆墙，中心 2 伤 + 十字震退）；`部署掩体`（空地建 2 HP 掩体，截断冲撞路线与炮线）
- **两层资源**：每名队员每回合 1 次移动 + 1 次技能，全队共享 6 点行动；「结束回合」后敌人严格按预告意图行动。
- **地形即战术**：不可破坏岩壁、可爆破矿壁、战术掩体、高爆矿桶（链爆）、裂隙深渊五种地形；炸开一条线往往比多打一下更值。
- **三档矿区**：浅层矿区（5 回合，3 敌）、断层矿道（5 回合，敌种与地形升级）、裂隙核心（6 回合，重甲/工兵压场）。逐层解锁，记录每层最高分与星级。
- **失败条件**：任一队员阵亡，或回合耗尽仍未清场。结算页可直接重开本层或进入下一层。

## 操作

### 键鼠

| 操作 | 方式 |
| --- | --- |
| 选队员 | 点左侧队员卡片，或按 `1` / `2` / `3` |
| 移动 | 默认移动模式，点青色高亮格；或按 `M` 回到移动模式 |
| 选技能 | 点技能按钮，或按 `Q`（技能一）/ `E`（技能二） |
| 施放 | 点橙色目标格 |
| 结束回合 | 点「结束回合 · 敌方执行意图」，或按 `Space` / `Enter` |
| 部署期 | 点队员再点蓝色部署格；`Space` / `Enter` 一键快速部署 |
| 暂停 | 点右上暂停按钮，或按 `P` / `Esc`（切后台自动暂停） |
| 静音 | 点右上喇叭按钮，或暂停面板里的「静音」 |
| 重开本层 | 点右上重开按钮，或按 `R` |

### 触屏（390×844 竖屏与 844×390 横屏）

- 点队员卡片切换单位，点高亮格移动，点技能按钮后点目标格施放；按钮最小 44×44，HUD 在窄屏自动收起次要字段。
- **拖开即取消**：按住后移动超过 10px 视为拖动，取消当前瞄准，避免滑屏误施放。
- **双点同一格取消**：连续点同一格会取消瞄准而不是重复施放（240ms 内的第二次点按用于判定）。
- 单指操作，无长按 / 多指手势要求；旋转屏幕会重算棋盘尺寸并清除未完成的点按。

## 构建与发布

零构建：不需要 npm / node / 打包器，仓库根目录本身就是可发布的静态站点（GitHub Pages 直接指向 main 根目录）。
- 本地验证：`python -m http.server 8080` 后访问 `http://localhost:8080/`
- 发布：`git push` 到 main，GitHub Pages 自动构建
- 资源：全部相对路径、零外链 CDN；素材按 `assets/packs/manifest.json` 分包懒加载

## 本地运行

ES Modules 在 `file://` 下会被 CORS 拦截，**必须用 HTTP 打开**（任意静态服务器均可，无需安装依赖）：

```bash
cd rift-squad
python -m http.server 8000
# 浏览器打开 http://127.0.0.1:8000/
```

`Node.js` 不是运行依赖；只有可选的离屏 QA 脚本才需要。

## 静态发布

产物就是仓库根目录本身，没有任何构建步骤：

1. 把整个目录（`index.html`、`styles.css`、`src/`、`assets/`）上传到任意静态托管；
2. GitHub Pages：Settings → Pages → Source 选 `Deploy from a branch`，分支 `main`、目录 `/ (root)`，保存后访问 `https://<用户名>.github.io/rift-squad/`。

注意：`assets/` 里的 `.ogg` / `.wav` / `.png` 需按原 MIME 返回；GitHub Pages、Cloudflare Pages、nginx 默认配置均可用。项目不使用任何绝对路径，放在子目录（如 `/games/rift-squad/`）也能直接跑。

## 项目结构

```text
rift-squad/
├── index.html          # 唯一入口：开始 / 部署 / 对局 / 结算 / 暂停 / 引导六层 DOM
├── styles.css          # 布局与主题（含窄屏与横屏断点）
├── src/
│   ├── main.js         # 状态机、输入协调（指针手势 / 键盘）、分包加载与主循环
│   ├── renderer.js     # Canvas 2D 棋盘、真实贴图、意图预告与粒子特效
│   ├── ui.js           # HUD、界面切换、暂停 / 静音 / 首次引导
│   ├── grid.js         # 6×6 网格、BFS 寻路与射线检测
│   ├── units.js        # 3 名队员、技能目标计算与执行
│   ├── ai.js           # 6 种敌人：冲撞 / 远程 / 自爆 / 重炮 / 重甲 / 工兵
│   ├── intent.js       # 敌人意图规划、动态重算与预告数据
│   ├── terrain.js      # 爆破拆墙、掩体部署、矿桶链爆、击退与坠落
│   ├── levels.js       # 3 个矿区层的布局、部署区与敌群配置
│   ├── assets.js       # 分包懒加载资源管理器（core / sector1..3 / audio）
│   ├── audio.js        # 真实音效播放、静音与切后台暂停
│   └── storage.js      # 最高分 / 星级 / 解锁进度（localStorage，读写均 try/catch）
├── assets/packs/       # 72 个真实素材，8 个 CC0 包，按层懒加载
│   ├── core/  sector1/  sector2/  sector3/  audio/
│   └── manifest.json   # 包名 → 文件路径映射
├── docs/
│   ├── promo/          # 3 张宣传截图（不参与运行时加载）
│   └── qa/             # Playwright 验收与 Node 离屏回归脚本
├── LICENSES.md         # 第三方素材逐文件来源与许可
├── PLAN.md             # 分阶段开发与验收记录
└── status.json         # 当前阶段 / 线上状态 / 下一步
```

## 素材与许可

- 全部贴图、UI、图标与 18 个音效均为 **CC0 1.0**，来自 Kenney（fantasy-ui-borders、game-icons、interface-sounds、rpg-audio、sci-fi-rts、sokoban、ui-pack）与 OpenGameArt 的 *512 Sound Effects (8-bit style)*（作者 SubspaceAudio）。
- 逐文件对应关系、作者与原始来源见 [LICENSES.md](./LICENSES.md)；素材为原字节拷贝，未做降质重采样。
- 游戏逻辑代码全部原创，未引用第三方运行库；运行时不加载任何 CDN、远程字体或统计脚本。

## 验收脚本（可选）

```bash
# 完整浏览器回归：桌面 1280×900、竖屏 390×844、横屏 844×390 各打通一关，并检查 0 console error / 0 外链请求
python -m http.server 8271 &
python docs/qa/acceptance.py --release

# 生成宣传截图（同上，另存 docs/promo/）
python docs/qa/acceptance.py --release --screenshots docs/promo
```

`docs/qa/acceptance.py` 需要 Python Playwright（`pip install playwright && playwright install chromium`）。`docs/qa/offscreen.mjs` 是可选的 Node 离屏回归，需要 Node 24 + `happy-dom` + `@napi-rs/canvas`，与运行时无关。

## 维护

- 本版为 `v1.0.0`（P3 发布完成）。30 天维护窗口内最多 1 次内容迭代，且需在 `PLAN.md` 写明动机（外部反馈 / 数据 / 明确玩法缺口）。

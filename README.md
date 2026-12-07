# 国风甜品店 · 像素版（Cocos Creator 3.8 + TypeScript）

竖屏时间管理小游戏：玩家做「投料 + 放容器 + 把做好的甜品点回传送带」三件事，四角的工作台负责组合与火候，成品转到出餐口自动交付。

> **这一版是像素风重制**：玩法逻辑与原版（`D:\games\teacooking_project`）逐条一致 —— 14 格传送带、四台工作台的火候两圈、三张订单、容器绑定甜品、两种失败原因、复活与道具，全部原样保留；**表现层整体重写**，所有美术改为程序化生成的像素图（无外部 PNG），视觉基调取自《赛博朋克酒保行动》《红弦俱乐部》的深夜霓虹吧台与《NOITA》的硬边像素。

**定位**：玩法框架复用 `D:\games\teacooking` 的解包研究资料（传送带 14 格、订单耐心与价钱、`foods.csv` 的 cook/chop 工序与时长、两种失败原因），题材改为国风中式甜品 —— 盘子 → 碗 / 碟、菜品 → 甜品、食材 → 小料（Stove → 灶台、Fryer → 炸炉、Boiler → 蒸笼）。传送带转速比原作的 0.09 圈/秒主动放缓到 **0.07 圈/秒**，留出喂料的时间。代码与资源全部自研，不包含原作内容。

## 玩法

环形传送带一圈 **14 个玩法槽位**（带面按图 1 画 28 条分隔线），约 **14.3 秒**转一圈，只有两个口：

| 位置 | 相位 | 作用 |
| --- | --- | --- |
| 下边中点 | 0 | 投料口：小料与容器都从这里上带 |
| 上边中点 | 0.5 | 出餐口：做好的甜品转到就自动交付对应订单 |

四个工作台贴着带子的四段接触区：炸炉与备料台坐进带子环内（示意图的层次，台脚被带子前栏挡住），灶台与蒸笼在环外。**每张台只跟挨着自己的那 2 格带子打交道**（「存取区」）：
容器和小料要转进这一段才会被收上台，玩家点回的成品也只落回这一段（界面上铺一层暖色底）：

| 工作台 | 做哪些甜品（`dishes.csv` 的 `station` 列） | 工作区 | 位置 / 接触相位 | 到出餐口 |
| --- | --- | --- | --- | --- |
| 炸炉 | 脆炸芋圆、芝麻球、芋头糕、芋泥奶盏 | 1 格 | 洞内右侧 / 0.125 | 5.25 格 |
| 蒸笼 | 杏仁茶、银耳莲子羹、仙草冻、芒果西米糕 | 1 格 | 环外右上 / 0.375 | 1.75 格 |
| 灶台 | 红豆沙、双皮奶、桂花豆浆冻、芋圆西米露 | 2 格 | 环外左上 / 0.625 | 12.25 格 |
| 备料台 | 杨枝甘露、西瓜冰、荔枝碟、雪梨冰 | 2 格 | 洞内左侧 / 0.875 | 8.75 格 |

**一道甜品固定在一张台从头做到尾**，不再在台之间搬家。

核心循环：

1. **出餐卡上先看清要什么**：每张卡画出容器（碗 / 碟）+ 按顺序的几味小料，已备好或已下锅的那一味会亮成绿色。
   同一时间只挂 **3 张**待出餐的单，超时或被交付就消失、立刻推下一张。
2. **先放容器**：点底部容器（碗 / 碟，**数量不限**）→ 系统**读取当前待提交的餐品**，按耐心最急优先把这道甜品绑在这只容器上 → 容器上带，走到**自己那张台**才进工作区（别的台不碰）。
3. **再投料**：点底部小料 → 上带 → 转到那张台的**存取区**（台子旁边那 2 格带子）才被收下；
   有槽正等这一味就直接下锅，否则先备进料槽（台面下方那排小格子看得见）。
4. **两圈火候**：第一圈绿→橙，料齐且走到中线（50）就是做好了，圆心显示 **√**；
   第二圈橙→红，是「做好了没人领」的倒计时，走满（100）就焦掉，圆心显示 **焦**。
5. **点一下做好的甜品**，它被放回**这张台存取区**的带子上（不是直接交付）→ 转到上方出餐口才结算。
6. 焦掉的必须**点一下清掉**才能继续用那一格；转不出去的东西（订单已错过的成品、多投的料）用右下角垃圾桶丢掉。

规则要点：

- **容器不限量**，没有清洗环节；只有「同一道甜品在途最多 2 份」这一个防刷屏上限。
- 容器类型必须与甜品一致（`dishes.csv` 的 `container` 列），投错类型会被拒绝。
- 每台工作台 1~2 格：**成品不点走就一直占着那一格**，新的容器进不来；焦掉的也占着。
- 每张台只管带子上挨着自己的那 2 格（存取区）：容器、小料要转进这一段才被收，成品也只落回这一段。
- 小料不会被「没这张单的台」白吞：只有容器在路上、或有订单等着这张台的这道甜品时才备料。
- 同一种小料在带上最多 2 份；每台料槽最多 4 份，同一道菜的同一味不重复备。
- 第一味料下锅之前不计火候，空碗可以在台上等任意久。
- 本关菜单用不到的工序，对应工作台在界面上画成「本关不用」，用不到的小料在台面上置灰。
- 失败只有两种：**目标未达成**（菜单卖完还没赚够）与**传送带堵死**（带满且 3 秒毫无进展硬判负，或 32 秒无进展软判负）。复活会找回错过的订单并清场。

## 目录

```
assets/scripts/
  domain/       纯逻辑（配置、订单、配方、传送带、工作台、关卡规则），不依赖引擎
    conveyor/   传送带相位模型与占格判定
    station/    四个工作台（工作区 / 火候条 / 料槽）
    level/      一局游戏（投料、出餐、死锁判定、复活）
    recipe/     配方组装状态（按序加料）
    config/     CSV → 强类型配置 + 引用校验
  presentation/ 表现层（世界、HUD、弹窗、美术、音效）
  app/          装配与关卡推进
  core/         基础设施（i18n、存档、事件总线、时钟）
assets/resources/configs/
  raw/          策划表：ingredients / dishes / levels / art_map / i18n_zh_cn
  generated/    由导出脚本生成的 game-config.json
test/unit/      纯逻辑测试（node:test）
tools/          CSV 校验 / 导出 / 数值模拟
docs/           架构说明与玩法现状
```

## 命令

```bash
npm run check          # 全量校验：数据 + 两套 tsc + 全部单测（改完代码必跑）
npm run validate:data  # 只校验 CSV 引用关系
npm run export:data    # CSV → generated/game-config.json
npm run sim            # 用机器人跑一遍所有关卡，看数值松紧
npm test               # 只跑测试
```

预览：用 Cocos Creator 3.8 打开本仓库 → 双击场景 → 预览。

## 在编辑器里继续制作（MCP）

工程自带 `extensions/cocos-mcp-server`（v1.5.4，注册 50 个工具）。编辑器打开后会在 `http://127.0.0.1:3000/mcp` 起服务，
可以用命令行直接驱动编辑器（改节点、读场景树、刷资源、看控制台）：

```bash
node .mcp-probe.mjs                            # 握手 + 工具清单 + 一次真实调用
node .mcp-call.mjs --list                      # 列出全部工具
node .mcp-call.mjs --schema scene_scene_management   # 看某个工具的入参
node .mcp-call.mjs scene_scene_management '{"action":"open","scenePath":"db://assets/scenes/MainFormal.scene"}'
node .mcp-call.mjs scene_scene_hierarchy '{"includeComponents":true}'
node .mcp-call.mjs scene_scene_query_system '{"action":"check_script","className":"WorldView"}'
node .mcp-call.mjs debug_debug_console '{"action":"get_logs","filter":"error"}'
```

启动编辑器（Git Bash 下必须先摘掉 `ELECTRON_RUN_AS_NODE` / `NODE_OPTIONS`，否则会被当成 Node 进程）：

```bash
env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS "D:/ai project/Engines/CocosCreator/3.8.8/CocosCreator.exe" --project "D:\games\teacooking_pixel"
```

如果从带作业对象约束的终端启动，会看到 `GPU process exited unexpectedly (exit_code=5)` 后直接退出
（GPU / network service 子进程被拒绝创建），改成让 WMI 派生进程即可：

```powershell
$c = '"D:\ai project\Engines\CocosCreator\3.8.8\CocosCreator.exe" --project "D:\games\teacooking_pixel"'
([wmiclass]'Win32_Process').Create($c)
```

> 扩展的 `node_modules` 不入库：新克隆的仓库需要先 `cd extensions/cocos-mcp-server && npm i`，
> 否则编辑器会报 `Cannot find module 'uuid'`，MCP 起不来。


## 两个场景

| 场景 | 用途 | 表现 |
| --- | --- | --- |
| `assets/scenes/Main.scene` | **原型**：改逻辑后先在这里验 | 像素版，CRT 覆盖层较淡 |
| `assets/scenes/MainFormal.scene` | **正式**：带招牌与更浓的 CRT | 像素版，霓虹招牌 / 雨夜窗 / 扫描线全开 |

两个场景挂同一个 `WorldView` 组件，差别只有一个布尔开关 `formalArt`
（原型 `false` / 正式 `true`）。玩法逻辑、命中判定、配置读取、像素素材全部共用一份代码，
所以**任何功能改动只要在原型里验过，正式场景自动同步**。
像素版不再区分正交 / 等距：`layout.ts` 里保留的 `setLayoutMode` / `worldScaleValue` 只是让场景上的旧字段继续有效，
空间几何固定按 1080 宽的像素网格排版（刻意不做等比缩放 —— 非整数倍缩放会毁掉像素感）。

## 像素美术（全部程序化生成）

没有任何外部图片素材，所有贴图都是运行时用 RGBA 缓冲画出来再上传成 `SpriteFrame`：

| 文件 | 作用 |
| --- | --- |
| `presentation/pixel/px.ts` | 网格常量：`PX = 6`（1 美术像素 = 6 设计像素），逻辑画布 180×320 |
| `presentation/pixel/palette.ts` | 色板：深底 + 霓虹（粉 / 青 / 琥珀 / 柠檬 / 紫）+ 瓷器 / 木 / 钢，另带 `mix/shade` |
| `presentation/pixel/theme.ts` | **视觉层级规范**：五级景深、面板亮度阶梯、描边四档、语义色、字号与字色 |
| `presentation/pixel/raster.ts` | 纯 TS 光栅器（**不 import `cc`**）：矩形、线、像素圆 / 环 / 椭圆、4×4 Bayer 抖动、1px 描边、扫描线 |
| `presentation/pixel/artBuilders.ts` | 纯 TS 素材构造：23 味小料、16 道甜品、两种容器、四台机器、11 个图标、顾客表情、霓虹条 |
| `presentation/pixel/sceneBuilders.ts` | 纯 TS 场景图：后墙 / 雨夜窗 / 酒架 / 吊灯 / 招牌带 / 地砖 / 木吧台 / HUD 条 / CRT 覆盖层 |
| `presentation/pixel/canvas.ts` | 上传层：缓冲 → `ImageAsset` → `Texture2D`（**NEAREST + 无 mipmap + CLAMP**）→ `SpriteFrame`，按 key 缓存 |
| `presentation/pixel/font.ts` | 3×5 点阵字体（数字 + 大写 + 少量符号），HUD 数值与倒计时都用它，中文仍走 `Label` 但字号吸到网格 |
| `presentation/pixel/sprites.ts` | 薄包装：`ingredientFrame(id)` / `dishFrame(id)` / `stationFrame(role, lit, frame)` … |

绘制层与上传层是刻意拆开的：`raster.ts` / `artBuilders.ts` / `sceneBuilders.ts` 都能在 node 里跑，
所以像素布局与素材有 25 条单测，出图也不必开引擎：

```bash
npx tsx tools/dev/preview-pixel.ts    # 输出 temp/pixel-preview/{sprites,background,screen}.png
```

## UI 视觉层级

界面按「离玩家的远近」分五层，每层有自己的亮度、描边与透明度档；颜色从「按模块分配」改成「按语义分配」，
一个颜色只干一件事。完整规范（含诊断、亮度表、代码地图、评审清单）见
**[`docs/ui-visual-hierarchy.md`](docs/ui-visual-hierarchy.md)**，唯一实现来源是 `presentation/pixel/theme.ts`。

| 层 | 装什么 | 压暗 |
| --- | --- | --- |
| L0 环境 | 后墙、窗外城市、酒架、吊灯、吧台立面、地砖 | 混夜色 52% 后再压 32% |
| L1 结构 | 传送带、机器机身、槽底盘、分格线 | 38% / 14% |
| L2 交互 | 小料槽、容器槽、页签、道具、垃圾桶 | 16% / 4% |
| L3 信息 | 出餐票、HUD、台名铭牌 | 基本原色，靠描边抬起 |
| L4 模态 | 结算、暂停、确认弹窗 | 原色 + 最亮描边 + 遮罩 |

强调色只有五种，各有唯一职责：**青 = 焦点 / 柠 = 完成 / 琥珀 = 关注 / 红 = 危险 / 金 = 收益**；
洋红被划为纯装饰，只准出现在招牌与背景灯管上。`test/unit/pixel-theme.test.ts` 用 19 条数值用例锁住这套阶梯。

## 美术（旧版资源通道仍保留）

`assets/resources/art/` 下按 `art_map.csv` 的路径放图（本仓库已清空，缺图不阻断运行）；
`ArtLibrary.artFrame(key)` 现在一律转给像素贴图，`ing_/dish_/ctn_` 前缀的 key 自动路由。

## 当前进度

- [x] 配置表与校验（24 食材 / 16 甜品 / 3 关）
- [x] 传送带相位模型、两个端口、死锁判定
- [x] 四个工作台：1~2 个工作区、料槽备料、逐味下锅、两圈火候条（做好的显示 √，焦了显示「焦」）
- [x] 成品留在台上等玩家点击放回传送带；不领会焦，焦了要点击清理才腾出槽位
- [x] 容器：碗 / 碟两种，数量不限；**投出时读取待提交订单并绑定甜品**
- [x] 出餐卡：容器 + 按顺序的几味小料，已备好 / 已下锅的那一味亮绿
- [x] 底部台面：两只容器 + 分类页签（底料 / 小料 / 果料 / 浇头）
- [x] 订单、耐心、超时、复活、道具（加时 / 加速）、倍率转盘
- [x] 像素表现层全部重写：霓虹招牌 / 雨夜窗 / 分段火候环 / 电子出餐票 / 3×5 点阵 HUD / CRT 扫描线
- [x] UI 视觉层级与配色规范落地：五级景深、亮度阶梯、五种语义强调色、文字字号阶梯
- [x] **147 条单测**（含 25 条像素布局、19 条视觉层级 token 不变量）+ 数据校验 + 数值模拟
- [x] 编辑器内验证：Cocos 3.8.8 打开工程，MCP 连接 50 工具可用，`MainFormal` 场景可打开、脚本已注册、控制台无报错
- [ ] 火灾（`FireModel` 未注入）—— 单份甜品「过火 / 焦掉」已由火候条承担
- [ ] 垃圾桶三档付费（`GarbageBin` 已实现，未接入界面）
- [ ] 教程与引导（目前只有第一关的三句提示）
- [ ] 音效


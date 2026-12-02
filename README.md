# 原神祈愿模拟器

从 [JoshZ-zzx/ToolBox](https://github.com/JoshZ-zzx/ToolBox) 的图片预览版独立，保留单抽、十连、大小保底、捕获明光、自定义卡池与统计。

## 新增能力

- 当期限定池可在兹白和莉奈娅之间快捷切换，两池共用叶洛亚、爱诺、凝光三位四星 UP。新存档默认使用兹白池。已有存档保留原卡池配置，点击按钮可切换至当期卡池并继承保底、捕获明光进度与累计统计。
- 新增米提亚、瓦列里头像（Enka），并加入角色候选列表。
- v2 JSON 存档含四池配置、保底、累计统计、获得记录和返还。导入兼容旧版角色池存档，并自动保留覆盖前的本地存档（键名后缀 `-before-import`）。
- 内置 123 张角色图、133 张武器图及 7 张元素图，均为独立 WebP。图片与页面同站加载，按需请求并异步解码。
- 页面背景使用 `genshinPullBg.mp4` 第 25.5 秒的 WebP 静帧。主界面固定使用蓝色，角色卡和元素标识按角色元素着色。
- 样式、界面逻辑、卡池数据、图片映射和概率引擎分文件维护，无需安装前端依赖。

顶部菜单的“资源规划与出金预测”会在新标签页打开外部工具。 [资源规划与出金预测](https://ys.gicalculator.top/)

7.2 下半预设集中记录国服开放时间、角色与武器 UP、各池实际掉落以及「炎天铸名」的展示配对。主菜单可切换角色、武器、集录和常驻祈愿。武器可选定轨，集录先选定轨再抽取。没有当期集录时，可在设置中启用自定义集录。 [7.2 下半官方公告](https://genshin.hoyoverse.com/zh-tw/news/detail/167370) [集录祈愿官方掉落名单](https://ys.mihoyo.com/main/m/news/detail/167388)

## 设置分类

右上角齿轮内依序提供限定五星角色祈愿、武器祈愿、集录祈愿、常驻卡池和角色与武器库。每个卡池页依序提供卡池配置、本池数据重置和起始状态自定义。分类切换保留未保存的输入，点击“保存全部配置”后生效。导入导出位于设置底部的“存档与迁移”。

## 从旧版迁移

1. 在以前使用模拟器的相同浏览器、相同域名打开 [ToolBox 存档迁移页](https://joshzhangzzx.top/GenshinMigration.html)。
2. 按旧版类型导出普通 v2 或图片版 JSON。两种存档相互独立，请分别保留。
3. 打开本项目站点，在右上角设置底部的“存档与迁移”导入。导入会替换当前站点存档，建议先备份。

旧档的角色池配置、保底和累计统计迁入新版角色池。新版使用独立的本地存储键，兼容读取原有角色池存档。逐件获得记录和返还从新版首抽开始。跨域名使用时，可用 JSON 文件迁移。

## 本地运行与测试

```sh
python3 -m http.server 8080
# 浏览器打开 http://localhost:8080
node --test tests/*.test.cjs
```

无需构建即可发布。本地通过 HTTP 访问可在固定的浏览器来源中测试存档。

## GitHub Pages 与域名

可先通过 `https://joshz-zzx.github.io/GenshinWishSimulator/` 访问。所有站内资源均使用相对路径，兼容仓库子目录和未来的子域名根目录。

若要绑定 `ys.joshzhangzzx.top`：

1. 到本仓库 Settings → Pages，把 Custom domain 设为 `ys.joshzhangzzx.top`。
2. 域名服务商添加 CNAME：主机记录 `ys`，值 `joshz-zzx.github.io`（不加协议和仓库名）。
3. 等待 DNS 与证书准备好，开启 Enforce HTTPS。

本项目初次发布不预置 CNAME，以免 DNS 尚未配置时影响默认地址访问。域名配置不会修改 ToolBox 主域名。官方说明：https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site

## 概率模型与素材

- 角色池使用 5.0 概率表的保守明光计数模型。计数 0–2 时小保底有 50% 概率命中 UP，歪后计数加 1，直接命中后减 1，大保底命中时计数保持原值。计数为 3 时下次小保底必触发明光，随后计数回到 1。旧档中的明光进度作为新模型的起始计数。 [5.0 概率表](https://www.bilibili.com/opus/1013639335863386147)
- 武器池的五星拟合曲线从第 63 抽提高，第 77 抽达到 100%。当期 UP 保底与定轨命定值分开记录。取消定轨会清空命定值，并保留当期 UP 保底。旧档中超过 76 的五星水位会归到 76，下一抽必出五星。 [武器池曲线](https://github.com/OneBST/GGanalysis/blob/main/GGanalysis/games/genshin_impact/gacha_model.py#L61-L65) [武器定轨说明](https://genshin.hoyoverse.com/m/en/news/detail/125274)
- 集录与常驻池采用第 74 抽起提升、第 90 抽必出五星的曲线。集录五星按定轨类别抽取，依靠命定值保底。常驻在常驻角色和武器中抽取，有独立水位。 [集录祈愿说明](https://genshin.hoyoverse.com/en/news/detail/122695)

统计右侧的“获得记录”按卡池展示物品、星尘、星辉和无主的命星。命座和武器可精炼等级按四池总持有量计算。单池重置会清除该池的保底、统计、获得记录和返还，并更新总持有量。

图片位于 `assets/`。角色与武器图最高为 192×192，元素图最高为 64×64。原有 156 张图片从 SVG 中无损提取 WebP 字节，追加图保留源图的透明通道。安娜丝塔夏与达妮卡使用 GenshinPull 仓库中的角色头像。 [头像来源](https://github.com/FylzX/genshinpull/tree/22fbdf33597bfb87f2f9225cef8bb99466af0fac/public/AvatarIcon)

`data/image-sources.json` 记录候选来源，`assets/manifest.json` 记录每张 WebP 的来源、尺寸和 SHA-256。缺图或图片加载失败时显示名称与占位符。游戏角色、名称与素材相关权利属于其权利人，本项目为非官方工具。

### 在 GitHub 网页更新图片（推荐）

1. 修改并提交 `data/image-sources.json` 中的角色名称、分类和候选图片地址。
2. 打开仓库 **Actions → 更新角色与物品图片 → Run workflow**，选择 **main** 分支。
3. 通常保持“重新下载全部已有图片”不勾选，点击绿色 **Run workflow**。
4. 等待运行变成绿色；有变化时，机器人会自动提交图片和路径并发布到 GitHub Pages。没有变化时不会制造新提交。

默认复用清单和校验值均未变化的已有图片，只下载新增、来源有变化或本地损坏的图片。需要替换同一地址上的图片时，勾选“重新下载全部已有图片”。任意下载失败都会停止，不提交部分结果；失败详情可在运行日志中查看，修改来源后重新运行即可。

这个按钮只维护图片；角色目录与元素在 `data/catalog.js` 中维护，当期 UP 和掉落名单在 `data/banners.js` 中维护。自动更新会同时刷新图片缓存标识。流程使用仓库自带的临时令牌，不需要额外设置密码或个人访问令牌。

### 在电脑终端更新图片

安装 Pillow 后执行 `python3 scripts/sync-assets.py`；可加 `--refresh` 重新下载全部图片，或加 `--check` 只检查、不写入。然后将更新后的 `assets/`、`data/images.js` 和 `index.html` 一起提交。平时运行网站不需要 Python 或图片库。

源码沿用原仓库 GPL-3.0 许可，见 LICENSE。

## 文件结构

- `index.html`：页面结构
- `css/style.css`：响应式样式
- `data/catalog.js`：角色与武器标识、星级、元素和旧档名称映射
- `data/banners.js`：当期角色、武器、集录与常驻预设
- `data/images.js`：站内图片路径映射
- `assets/`：角色、武器与元素图片及来源清单
- `scripts/sync-assets.py`：维护素材下载与压缩
- `js/engine.js`：四池掉落和保底判定，支持注入随机函数
- `js/session.js`：分池存档、逐抽统计与返还、跨池持有量和旧档迁移
- `js/app.js`：页面交互、祈愿结果渲染和浏览器存储
- `tests/engine.test.cjs`：固定随机序列与祈愿概率边界测试

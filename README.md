# 今日食签

一个根据 CSV 签文资料生成的完整手机端美食抽签 App，包含抽签、摇签动画、掷圣杯、签文详情、集签簿与管理后台。

## 在线手机小程序网站

GitHub Pages 会通过 `.github/workflows/pages.yml` 自动发布 `public/`：

- 手机端：`https://sssyee28-create.github.io/food-fortune-app/`
- 本地后台：`https://sssyee28-create.github.io/food-fortune-app/admin.html`

静态网站的签文编辑和集签记录保存在当前浏览器；Node 服务器版本则使用 SQLite 持久化数据库。

## 启动

需要 Node.js 24 或以上版本：

```bash
npm start
```

- 手机端：<http://localhost:4173>
- 管理后台：<http://localhost:4173/admin.html>

首次启动会读取 `data/fortunes.csv`，建立 `data/fortune.db` 并导入签文。

更新 CSV 后执行：

```bash
npm run build
```

这会同步生成 GitHub Pages 使用的 `public/data/fortunes.json`。

## 核心规则

- 按 `weight` 字段执行加权随机抽签。
- 只抽取 `is_active = 1` 的签文。
- 每次签缘最多掷杯 3 次。
- 连续两次圣筊才确认成功；任一非圣筊会将连续次数归零。
- 抽取结果与掷杯状态会写入 `collections` 表。

## 数据库

完整建表语句位于 `schema.sql`。

- `fortunes`：签文内容、权重、隐藏状态、上下架状态和图片。
- `collections`：匿名设备的集签记录、掷杯次数、连续圣筊次数和确认状态。

管理后台通过 `/api/fortunes` 对数据库执行新增、查询、编辑和删除，不在前端写死签文。

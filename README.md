# 私人云剪贴板（Private Cloud Clipboard）

单人私有自托管的跨端云剪贴板服务。支持**文本、图片、最大 1GB 大文件**的粘贴上传、实时同步、在线编辑、分类管理、可控外链分享与开放 API。

## 核心特性
- **双视图设计**：默认**流式视图**（全局 `Ctrl+V` 粘贴与全屏拖拽上传）+ **分类管理列表**（按全部/文件/图片/文本/已分享筛选、搜索、排序与批量删除）。
- **大文件稳定传输**：支持最高 **1GB** 文件自动分片上传（每片 5MB、进度与速率显示、随时取消）与 HTTP `Range` 断点续传下载。
- **在线编辑与预览**：文本支持二次在线编辑与一键复制；图片自动生成 WebP 缩略图、灯箱预览原图与一键复制图片。
- **可控公开分享链接**：支持为单条内容生成免登录外链，可选有效期、提取码、访问次数限制（如 1 次即焚），随时撤销。
- **多端实时同步**：基于 SSE，PC 与手机端同时在线自动刷新。
- **开放 API（Personal API Key）**：在设置页生成 Bearer Token，支持 `curl`、iOS 快捷指令或桌面脚本读写剪贴板。
- **单容器轻量化部署**：内置 SQLite（WAL 模式）+ 本地磁盘存储，所有数据集中在 `/data`。

---

## Docker 一键部署

### 方式一：直接使用预构建镜像（Docker Hub / GHCR）
```bash
docker run -d \
  --name cloud-clipboard \
  --restart unless-stopped \
  -p 127.0.0.1:8080:8080 \
  -e TZ=Asia/Shanghai \
  -e ADMIN_USER=admin \
  -e ADMIN_PASS=change_me_strong_password \
  -e PUBLIC_BASE_URL=https://clip.example.com \
  -e MAX_FILE_SIZE_MB=1024 \
  -v $(pwd)/data:/data \
  ghcr.io/lgpay/private-cloud-clipboard:latest
```
> 若已推送至 Docker Hub，可将镜像地址替换为 `<your-dockerhub-user>/private-cloud-clipboard:latest`。

### 方式二：源码 Docker Compose 构建部署

1. 复制环境变量配置并修改密码：
```bash
cp .env.example .env
# 编辑 .env，修改 ADMIN_PASS 和 PUBLIC_BASE_URL
```

2. 构建并启动服务：
```bash
docker compose up -d --build
```

3. 配置 HTTPS 反向代理（推荐使用 Caddy 或 Nginx）：
   - Caddy 示例见 `deploy/Caddyfile.example`（自动申请 HTTPS 证书）。
   - Nginx 示例见 `deploy/nginx.conf.example`（已配置 1GB 上传与 SSE 禁缓冲）。

---

## 本地开发与运行（Node.js 24+）

```bash
# 安装依赖
npm --prefix server install
npm --prefix web install

# 构建前后端
npm run build

# 启动单体服务（默认端口 8080，初始账号 admin / admin123）
npm start
```

---

## 开放 API 速查

在 Web 界面右上角「设置 → API Key 与接口」中生成密钥后，可通过 `Authorization: Bearer <API_KEY>` 调用：

- `GET /api/v1/items/latest` — 获取最新一条剪贴板记录
- `GET /api/v1/items?type=all&q=` — 查询列表
- `POST /api/v1/items/text` — 推送文本（JSON: `{"content":"...","ttlHours":168}`）
- `POST /api/v1/items/upload` — 上传图片/文件（`multipart/form-data`，字段 `file`）
- `PATCH /api/v1/items/:id` — 编辑文本/文件名/备注/置顶/过期时间
- `GET /api/v1/files/:id` — 下载原文件
- `POST /api/v1/items/:id/share` — 生成公开分享链接

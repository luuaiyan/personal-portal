# Personal Portal

**最基础的个人导航（访客可用）🔓 + 私人服务导航（登录后显示）🔒**。

**basic personal navigation (guest-accessible) 🔓 + private service navigation (shown after login) 🔒**.

# 特别说明

缘由： 很多现成的导航类项目越做越大，功能越做越多，实际对我来说根本用不到，单纯就想要一个常用网站的导航以及家庭服务器上部署的一些项目访问。就让AI做了一个。

基础的功能对我来说已经齐全了，**不足的地方：**

- 本来是白天/夜晚自适应主题，后来发现自定义壁纸之后很难做到都好看，仅保留了夜晚主题
- 小组件只有GitHub追踪，没有其他的适配
- 仅限单管理员用户

我觉得**比较好的地方：**

- 后台登录页地址自定义
- 前端无登录入口（仅登录后回到前端界面，左下角会自动追加显示一个透明度非常高的图标用于访问后台）

**本次仅发布这一版本，暂无后续更新计划，如果后续更新，也是根据我自己的需求定制增加相应功能。**

**这不是一个长期维护的项目，如果喜欢这个项目，可自行喂给AI让AI进行添加。**

## 截图/ScreenShots

| 序号 | 图片 |
| ---- | ---- |
| 01   | ![](screenshots/01.png)   |
| 02   | ![](screenshots/02.png)    |
| 03   | ![](screenshots/03.png)    |
| 04   | ![](screenshots/04.png)    |
| 05   | ![](screenshots/05.png)    |
| 06   | ![](screenshots/06.png)    |

## 中文

**Personal Portal** 🌙 是一款自托管的极简暗夜玻璃风个人导航主页（基于 Node.js + Express + SQLite）。

### ✨ 功能

1. 👥 普通访客与管理员双视图隔离
    
2. 🔑 自定义后台登录页
    
3. 🗂️ 后台可视化目录管理
    
4. 🖼️ 自定义背景图与透明度调节
    
5. ⭐ GitHub Star 仓库更新追踪
    

### 🛡️ 安全与隐私

1. **公开/私有数据隔离**：未登录访客仅能获取公开书签，空目录或私有目录/标签自动隐藏，私有链接与管理接口均受 JWT 鉴权保护
    
2. **密码与会话安全**：管理员密码采用 scrypt 哈希存储并使用 timingSafeEqual 防时序比对，登录凭证通过 JWT_SECRET 签发令牌
    
3. **本地化静态与上传防护**：前后端静态资源与上传图片本地托管，上传文件按目录隔离并校验扩展名与 MIME 类型，避免依赖外部 CDN
    

### 🚀 快速部署（Docker + Nginx）


```
git clone https://github.com/luuaiyan/personal_portal.git
cd personal-portal
cp .env.example .env
# 编辑 .env，设置 USERNAME、PASSWORD、JWT_SECRET（建议 32 位以上随机串）及可选 LOGIN / GITHUB_TOKEN
nano .env
docker compose up -d --build
```

> `LOGIN`：后台登录地址  
> `USERNAME`、`PASSWORD`：管理员用户密码  
> `GITHUB_TOKEN`：在 GitHub Settings → Developer Settings → Personal access tokens 创建

---

## English

**Personal Portal** 🌙 is a self-hosted, minimalist dark glassmorphism personal navigation homepage (built with Node.js + Express + SQLite).

### ✨ Features

1. 👥 Isolated dual views for guests and admin
    
2. 🔑 Custom admin login page
    
3. 🗂️ Visual directory management in the admin panel
    
4. 🖼️ Custom background image and transparency control
    
5. ⭐ GitHub Star repo update tracking
    

### 🛡️ Security & Privacy

1. **Public/private data isolation**: unauthenticated guests can only fetch public bookmarks; empty or private directories/tags are auto-hidden; private links and admin APIs are protected by JWT auth
    
2. **Password & session security**: admin passwords are stored with scrypt hashing and compared via timingSafeEqual to prevent timing attacks; login credentials are signed as tokens with JWT_SECRET
    
3. **Localized static assets & upload protection**: frontend/backend static assets and uploaded images are hosted locally; uploads are isolated per directory and validated by extension and MIME type, avoiding external CDN dependencies
    

### 🚀 Quick Deploy (Docker + Nginx)

```
git clone https://github.com/luuaiyan/personal_portal.git
cd personal-portal
cp .env.example .env
# Edit .env: set USERNAME, PASSWORD, JWT_SECRET (32+ random chars recommended) and optional LOGIN / GITHUB_TOKEN
nano .env
docker compose up -d --build
```

> `LOGIN`: admin login path  
> `USERNAME`, `PASSWORD`: admin credentials  
> `GITHUB_TOKEN`: create at GitHub Settings → Developer Settings → Personal access tokens

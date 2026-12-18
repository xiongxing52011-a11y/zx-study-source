# 给接手这个项目的 AI 的说明（必读）

## 这是什么

这是「正贤学习平台」的**增强版源码工程**（Electron + Vue 3 + TypeScript）。
用户本人不会写代码，后续功能由接手的 AI 直接在这个目录里修改。

- 源码根目录：`D:\dkguozq\_src\zx-study`（就是这个 AGENTS.md 所在的目录）
- 程序版本：以 `package.json` 里的 `"version"` 为准
- 这是 git 仓库，分支 `main`；改动历史用 `git log` 查看

## 改哪里（代码结构）

| 目录 | 作用 | 什么时候改 |
|---|---|---|
| `src/` | 界面（Vue 组件、页面、路由） | 加功能界面、改按钮、改样式 |
| `electron/` | 主进程（数据库、IPC、打印、题库逻辑） | 改数据处理、加后端能力 |
| `shared/` | 前后端共用代码（校验、工具） | 两边都要用的逻辑 |
| `scripts/` | 构建/测试/数据脚本 | 打包、题库处理 |
| `package.json` | 依赖和版本号 | 加依赖、发新版时改 version |

**不要改的：**
- `build/bank.db`（题库数据，96MB，别动）
- `build/asr/`、`build/audio/`（语音模型/音频资源）
- `out/`（编译产物，改完代码靠构建重新生成，不要手改）
- `node_modules/`（依赖）

## 怎么改（标准流程）

1. 在 `src/` / `electron/` / `shared/` 里改代码。
2. 构建验证（在 PowerShell 里）：
   ```
   cd D:\dkguozq\_src\zx-study
   node node_modules\electron-vite\bin\electron-vite.js build
   ```
   必须看到 `✓ built`，退出码 0。
3. 类型检查（可选）：`npx vue-tsc --noEmit -p tsconfig.web.json`
4. 改完用 git 提交到本地：
   ```
   git add -A
   git commit -m "feat: 简述本次改动"
   ```

## 怎么上传 / 发布（关键，别搞错仓库）

**这个项目的 origin 指向原作者 `132465798a/zx-study`，你没有写权限，不要 `git push origin`。**

代码托管和分发分工：
- 源码备份仓库（你自己的）：`xiongxing52011-a11y/zx-study-source`
- 更新包仓库（你自己的）：`xiongxing52011-a11y/zx-study-update`
  —— 另一台电脑从这个仓库的 Releases 自动拉取更新。

### 发布一个用户能收到的新版（加功能后必做）

改完代码、构建通过、git 提交后，运行发布脚本（它会构建→打包→上传 GitHub Release）：

```
powershell -File D:\dkguozq\zx-enhance\update-tools\发布更新.ps1 -Build -Changelog "本次改了什么功能"
```

发布前**必须先在 `package.json` 把 `version` 加大**（如 `0.2.0` → `0.2.1`），否则另一台电脑检测不到新版本。

脚本会自动读取系统代理、调用 gh（已登录账号 `xiongxing52011-a11y`）上传。
上传成功后输出 `https://github.com/xiongxing52011-a11y/zx-study-update/releases/tag/...`。

### 备份源码到源码仓库（可选，建议每次发布都做）

**不要用 `git push source main`**（本地历史含原作者的大对象，会被远端拒绝）。
改用一键脚本（导出干净快照推送，已实测可用）：

```
powershell -File D:\dkguozq\zx-enhance\update-tools\备份源码到GitHub.ps1
```

成功后源码备份到 `https://github.com/xiongxing52011-a11y/zx-study-source`。
（`source` 远端虽已配置，但仅作参考；实际备份走上面的脚本。）

## 更新机制背景（别踩坑）

- 用户实际运行的是 `E:\xx\zx-study\`，结构是「原版 exe + 替换过的 `resources\app` 代码目录」。
- 另一台电脑的更新器从 `zx-study-update` 的 Releases 拉 `update-manifest.json` 和 zip，
  校验 SHA256 后替换 `resources\app\out` 和 `package.json`，不动 `node_modules`、`bank.db` 和用户数据。
- 更新包里**只有 `out/` 和 `package.json`**，所以改代码后一定要重新构建，否则用户拿到的还是旧代码。
- 版本号在 `package.json` 的 `version`，更新器靠它判断是否有新版，务必每次发布都加大。

## 验证

构建通过后，可以用发布脚本生成包，或让用户双击另一台电脑的 `更新程序.bat` 验证。
本地模拟测试：临时把某个目录的 `package.json` 版本设成旧版，运行
`D:\dkguozq\zx-enhance\update-tools\更新程序.ps1`（需把 config.ps1 的 `APP_DIR` 指向该测试目录），
看是否能从 GitHub 拉取并更新成功。

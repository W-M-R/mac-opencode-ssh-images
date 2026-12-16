<div align="center">

# Mac → SSH → OpenCode Images

**把 Mac 剪贴板里的图片，传给 SSH 远端的 OpenCode。**

[![Tests](https://github.com/W-M-R/mac-opencode-ssh-images/actions/workflows/test.yml/badge.svg)](https://github.com/W-M-R/mac-opencode-ssh-images/actions/workflows/test.yml)
![Platform](https://img.shields.io/badge/platform-macOS-black)
![OpenCode](https://img.shields.io/badge/OpenCode-V2-blue)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)

[快速开始](#快速开始) · [一键修复](#一键修复本机配置) · [直接粘贴](#直接-cmdv实验功能) · [常见问题](#常见问题)

</div>

---

## 这是干什么的？

你在 Mac 上截了一张图，但 OpenCode 跑在 SSH 远端，**远端读不到 Mac 的图片剪贴板**。
这个项目负责把图片通过 SSH 上传，再让 OpenCode 将它作为真正的图片附件接收，而不是只收到文件名。

```text
Mac 截图 / 复制图片
        ↓  SSH 上传
远端 PNG 文件
        ↓  OpenCode 插件
图片附件 + 你的问题 → 支持图片输入的模型
```

不需要 VS Code 扩展，不修改 OpenCode 核心。**第三方工具，非 OpenCode 官方插件。**

### 当前能做到什么

| 功能 | 使用方式 | 状态 |
| :--- | :--- | :--- |
| 图片传给远端 OpenCode | 本机上传 → 自动复制标记 → 粘贴并发送 | 已实现；实际模型识别待验证 |
| 自动安装 | 一个命令安装远端插件、备份并合并配置、设置本机短命令 | 已实现 |
| 修复本机粘贴配置 | 修正 Kitty 映射，移除本工具添加的 VS Code 错误规则 | 已实现 |
| 在远端输入栏直接 **Cmd+V** | Mac 后台桥接自动上传，再粘贴远端路径 | VS Code Remote SSH 用户实测可用；其他客户端仍属实验功能 |

> **VS Code 用户：**推荐下面的一键安装。需要手动授权辅助功能，并让终端标签包含 `OpenCode`。其他客户端的直贴仍未验证；上传标记流程可作为备用。

## 快速开始

### 1. 准备环境

| Mac 本机 | SSH 远端 |
| :--- | :--- |
| Node.js 22+、Swift / Xcode Command Line Tools、OpenSSH | OpenCode V2、Git、Python 3.8+ |

- SSH 已能使用密钥或 agent 登录，主机指纹已确认；工具不弹出密码输入。
- 使用支持图片输入的模型。OpenCode V1 不支持；插件按 V2.4.1 SDK 校验。

### 2. 在 Mac 安装

**以下命令在 Mac 本机终端执行，不是在远端 SSH shell 中执行。**

```bash
git clone https://github.com/W-M-R/mac-opencode-ssh-images.git
cd mac-opencode-ssh-images
bash setup.sh YOUR_SSH_ALIAS
```

将 `YOUR_SSH_ALIAS` 换成你平时使用的 SSH 别名。自定义端口、跳板机、IPv6 和身份文件都通过 SSH config 配置。

一键脚本自动完成：
- 检查 Mac 本机依赖，拒绝在 SSH 远端运行。
- 检查远端 OpenCode V2，并在远端没有插件目录时 clone 仓库。
- 备份并合并远端 JSON / JSONC 配置，保留原有设置。
- 创建本机短命令，记住默认 SSH 主机。
- 构建、验证签名、关闭旧桥接并替换安装本机应用。
- 备份并追加 SSH 托管配置：连接指定主机时自动启动桥接，覆盖手动 SSH 和 VS Code Remote SSH。
- 不设置登录启动，并移除本工具旧版安装的 LaunchAgent；日志保存在 `~/.config/mac-opencode-ssh-images/bridge.log`。
- 打开辅助功能设置，打印剩余手动步骤。**不会自动批准系统权限。**

也可以运行 `bash setup.sh`，复用已保存的主机；首次运行会询问 SSH 别名。
安装后，在 **系统设置 → 隐私与安全性 → 辅助功能** 中添加并启用
`~/Applications/Mac OpenCode Images.app`。如果更新后旧条目失效，移除旧条目并用“＋”重新添加该路径。
授权后执行：

```bash
bash setup.sh --start
```

在 VS Code Remote SSH 中启动 OpenCode；若终端标签没有 `OpenCode`，右键标签 → 重命名为 `OpenCode`。
桥接必须同时确认终端、OpenCode 和所配置的 SSH 别名，否则不接管图片。

不会自动更新已有远端 clone、重启 OpenCode 会话或修改 shell/VS Code 快捷键；有配置冲突会停止，而不是覆盖。
OpenCode 通常自动加载配置，必要时执行 `/reload`。正常使用无需 `npm install`。

以后连接指定 SSH 主机时自动启动；所有该主机的 SSH 连接断开后，桥接在约 5 分钟内退出（每 30 秒检查）。
**跟随的是 SSH 连接，不是远端 OpenCode 进程。** VS Code 保持连接时桥接可能仍运行，但只接管确认属于 OpenCode 的图片粘贴。
已有 VS Code 连接需重连一次才能触发。不会在系统登录时启动。
只安装上传标记流程、不需要后台桥接时，仍可使用 `node bin/install.mjs YOUR_SSH_ALIAS`。

### 3. 发一张图片

**① 截图到剪贴板**：按 `Ctrl + Shift + Cmd + 4`，选取截图区域。

**② 点击 VS Code 远端 OpenCode 输入栏，Cmd+V**，等待图片附件出现，补充问题后手动发送。

若直贴失败，可以使用备用的上传标记流程。在 Mac 本机运行：

```bash
~/.local/bin/mac-opencode-ssh-images
```

图片上传成功后，标记会自动进入剪贴板。如果 `~/.local/bin` 已在 PATH 中，可以直接运行 `mac-opencode-ssh-images`。

**③ 回到远端 OpenCode，Cmd+V，补充问题后发送**：

```text
[[ssh-image:工具生成的编号]] 帮我分析这个报错。
```

发送时，插件把标记转成真实的 PNG 附件。**发送前不显示图片预览，也不会自动发送消息。**
这条流程不依赖具体终端；终端只需要能粘贴文字。

<details>
<summary><strong>更多上传选项</strong></summary>

```bash
# 指定另一台 SSH 主机
node bin/upload.mjs YOUR_SSH_ALIAS

# 上传已经保存的 PNG
node bin/upload.mjs YOUR_SSH_ALIAS --file /path/to/image.png

# 只输出标记，不替换当前剪贴板
node bin/upload.mjs YOUR_SSH_ALIAS --no-copy

# 输出实际远端路径，供原生文件粘贴使用
node bin/upload.mjs YOUR_SSH_ALIAS --path --no-copy

# 远端已经手动配置过，只安装本机短命令
node bin/install.mjs YOUR_SSH_ALIAS --local-only
```

每张图片不超过 **10 MiB**，一条消息最多四个图片标记。同一张图的重复标记只添加一个附件。
默认复制标记会替换剪贴板中的原图片；使用 `--no-copy` 可保持剪贴板不变。
`--file` 上传模式也可在安装了 Node.js 的 Linux 上运行。

</details>

## 一键修复本机配置

遇到 Kitty 的 **Invalid key mapping**，或之前配置了错误的 VS Code Ctrl+V 转发规则？

```bash
node bin/repair.mjs
```

| 会做 | 不会做 |
| :--- | :--- |
| 修正本项目的 Kitty 匹配表达式，并热加载 | 修改 SSH 远端或发送图片 |
| 移除本项目添加的 VS Code `sendSequence` 错误映射 | 启动实验桥接 |
| 设置本机 OpenCode 原生粘贴和图片预览 | 保证远端 Cmd+V 已修好 |
| 修改前备份，保留无关设置，重复执行不重复追加 | 覆盖用户自定义快捷键 |

只检查、不修改：

```bash
node bin/repair.mjs --check
```

备份保存在原文件旁，工具会打印路径。恢复前先检查此后是否有其他修改：

```bash
cp "EXACT_BACKUP_PATH" "ORIGINAL_PATH"
```

缺失的 Kitty / VS Code 配置会跳过；VS Code JSONC 会保守拒绝改写。
Kitty 的 Cmd+V → Ctrl+V 映射**只解决本机 OpenCode 的原生读取，不是 SSH 图片传输方案**。

## 直接 Cmd+V（实验功能）

目标是省掉上传命令：**复制图片 → 远端 OpenCode 输入栏 Cmd+V → 自动出现附件**。

```text
Cmd+V → Mac 桥接读取图片 → SSH 上传 → 自动粘贴远端 PNG 路径
                                              ↓
                                  OpenCode 原生图片附件处理
```

已有默认 SSH 主机配置后，在 Mac 执行：

```bash
node bin/install-bridge.mjs
```

它会构建并安装 `~/Applications/Mac OpenCode Images.app` 并请求启动，不设置登录启动。
你需要在 **系统设置 → 隐私与安全性 → 辅助功能** 中手动授权，然后运行 `bash setup.sh --start`。
`bash setup.sh YOUR_SSH_ALIAS` 已包含这些安装步骤，不需要重复运行。

```bash
bash setup.sh --status  # 查看运行状态与日志位置
bash setup.sh --start   # 授权后启动 / 重启
bash setup.sh --stop    # 停止当前桥接，下次 SSH 连接仍会自动启动
```

自动启动使用 `~/.ssh/config` 中带 `mac-opencode-ssh-images: begin/end` 标记的托管块，
只对指定 Host 设置 `PermitLocalCommand yes` 和 `LocalCommand`。已有冲突会停止安装，保留原配置。
如果想取消 SSH 自动启动，移除这段托管块，再运行 `bash setup.sh --stop`；不要删除其他 SSH 配置。
上传器内部 SSH 禁用 LocalCommand，避免上传时递归启动桥接。
若本机已有可用 Apple Development 签名身份，构建器优先尝试使用；否则回退到 ad-hoc。
更新后是否需要重新授权仍由 macOS 决定，不保证授权自动保留。

> **实验限制：**VS Code Remote SSH 已有用户实际确认直贴成功；Orca、Kitty 仍未端到端验证。
> 合成 Cmd+V、终端身份识别和剪贴板恢复仍有时序风险，请勿把此模式视为稳定交付。

<details>
<summary><strong>桥接的安全边界与限制</strong></summary>

- 只在能确认“终端 + OpenCode + 指定 SSH 别名”时接管图片 Cmd+V，否则不操作。
- 只支持一个已配置 SSH 别名；不支持右键粘贴，不自动猜测主机或会话。
- VS Code 终端标签需要包含 `OpenCode`；普通 shell 标签不会被接管。重命名仅用于确认用途，不要把非 OpenCode 终端命名成 OpenCode。
- 上传期间窗口、焦点或剪贴板变化时取消插入；无法完全识别未反映在辅助功能信息中的页签变化。
- 普通文字粘贴不接管，不自动发送消息。
- 临时把剪贴板替换成远端路径，一秒后尝试恢复；用户修改剪贴板后不覆盖它。
- 不记录按键，不后台轮询图片。为识别 Cmd+V，后台程序会接收键盘事件。
- 取消插入后，已经上传的文件仍可能留在远端缓存中。
- 本机 OpenCode 2.4.1 原生 Ctrl+V 已实测出现 `[Image 1]`；这不等于 SSH 直贴验证通过。

</details>

## 常见问题

| 现象 | 原因 / 处理 |
| :--- | :--- |
| `Clipboard read is not supported on this system` | 远端不能读取 Mac 剪贴板；不要把 Cmd+V 强制转成远端 Ctrl+V。使用上传流程。 |
| Kitty 弹出 `Invalid key mapping` | 旧 `title:(?i)opencode` 表达式无效，运行一键修复。 |
| `No image in clipboard` | 用截图到剪贴板的快捷键，或用 `--file` 上传 PNG。 |
| SSH 上传失败 | 检查 SSH 别名、密钥/agent、主机指纹和远端 Python。 |
| 标记仍被当作普通文字 | 检查远端 OpenCode V2 和插件加载状态。 |
| 找不到图片 | 确认上传和 OpenCode 使用同一远端主机、同一用户。 |
| VS Code Cmd+V 没反应 | 查看 `node bin/bridge-service.mjs status`；确认辅助功能授权、终端标签包含 `OpenCode`，且 SSH 主机与安装时一致。 |
| 模型拒绝图片 | 选择支持图片输入的模型；工具不能给纯文本模型增加视觉能力。 |
| 没有 Swift | 安装 Xcode Command Line Tools，或改用 `--file`。 |

## 隐私与数据

- 无遥测，不保存密码或密钥。SSH 使用现有配置和主机校验。
- 默认 SSH 别名保存在本机 `~/.config/mac-opencode-ssh-images/`，**不要提交此目录**。
- 远端图片保存在 `~/.cache/opencode-ssh-image/`，新文件和目录使用私有权限。
- 缓存图片不会自动删除，以支持重试；可按需删除单张图片。删除后不能再提交对应标记。
- 图片发送后会进入 OpenCode 历史，并传给所选模型供应商；删除缓存不会清除已发送附件。
- 保留旧缓存目录名与 `[[ssh-image:...]]` 标记，以兼容已有使用方式。

<details>
<summary><strong>手动配置远端插件</strong></summary>

在远端执行：

```bash
git clone https://github.com/W-M-R/mac-opencode-ssh-images.git ~/mac-opencode-ssh-images
```

在远端 `~/.config/opencode/opencode.json` 或已有 `.jsonc` 的 `plugins` 数组中追加实际绝对路径，
不要替换其他设置：

```json
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["/home/YOUR_USER/mac-opencode-ssh-images"]
}
```

OpenCode 在运行时解析 `@opencode/plugin`，正常使用无需安装开发依赖。

</details>

<details>
<summary><strong>开发与验证</strong></summary>

```bash
npm ci --ignore-scripts
npm test
npm run typecheck
swiftc -typecheck bin/clipboard.swift
swiftc -swift-version 5 -typecheck native/PasteBridge.swift
```

测试覆盖附件字节、原有附件/提及保留、重复标记、路径与大小限制、上传冲突、失败处理和配置修复。
自动测试不访问真实远端主机或模型，不代表三个客户端的界面验收通过。

运行代码使用 Node 内置模块、AppKit 和 Python 标准库。开发用 OpenCode SDK 有较大的传递依赖树，
请运行 `npm audit` 检查已知风险。详细验证记录见 [CHANGELOG.md](CHANGELOG.md)。

</details>

---

[MIT License](LICENSE) · [问题与反馈](https://github.com/W-M-R/mac-opencode-ssh-images/issues)

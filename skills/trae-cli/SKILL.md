---
name: trae-cli
description: |
  Trae CLI（也称 Coco）是一款用于 AI 辅助编程任务的 Codebase Copilot CLI 工具。

  在以下场景中使用此技能：
  - 通过命令行界面执行代码代理任务
  - 运行自动化代码审查、重构或代码生成
  - 将 AI 编程能力集成到 CI/CD 流水线中
  - 使用自然语言提示对代码库执行批量操作
  - 执行预定义的提示模板或斜杠命令

  该 CLI 支持交互式和非交互式两种模式，适用于手动开发工作流和自动化脚本场景。
---

# Trae CLI (Coco) 技能

Trae CLI（也称 **Coco** 或 **Codebase Copilot**）是一款通过自然语言交互实现 AI 辅助编程的命令行界面工具。

## 概述

- **二进制名称**: `coco`（别名: `traecli`, `trae-agent`, `ta`）
- **用途**: 用于开发任务的 AI 驱动的代码代理
- **模式**: 交互式 REPL 和非交互式批处理模式

## 核心命令

### 主入口

```bash
# 启动交互式会话
coco

# 执行单个提示并退出
coco -p "你的提示内容"

# 执行斜杠命令
coco -p "/builtin:review <mr_url>"
```

### 可用子命令

| 命令 | 描述 |
|---------|-------------|
| `coco acp` | Agent Client Protocol 命令 |
| `coco completion` | 生成 shell 自动补全脚本 |
| `coco config` | 管理配置（编辑、查看、重置） |
| `coco mcp` | 配置和管理 MCP 服务器 |
| `coco plugin` | 管理 Coco 插件 |
| `coco update` | 将 Coco 更新到最新版本 |
| `coco web` | 在浏览器中打开 coco（本地/云端模式） |
| `coco help` | 显示任意命令的帮助信息 |

### 全局标志

#### 执行控制

| 标志 | 简写 | 描述 | 示例 |
|------|------|-------------|---------|
| `--print` | `-p` | 执行提示并退出（非交互式） | `coco -p "修复 bug"` |
| `--yolo` | `-y` | 启用 YOLO 模式 - 绕过权限检查 | `coco -y` |
| `--json` | | 输出 JSON 格式（与 `--print` 一起使用） | `coco -p "任务" --json` |

#### 会话管理

| 标志 | 描述 | 示例 |
|------|-------------|---------|
| `--session-id <id>` | 使用指定的会话 ID | `coco --session-id abc123` |
| `--resume [id]` | 恢复会话（无 ID 则自动恢复） | `coco --resume` |

#### 工具控制

| 标志 | 描述 | 示例 |
|------|-------------|---------|
| `--allowed-tool <tools>` | 自动批准特定工具 | `--allowed-tool Bash,Edit,Write` |
| `--disallowed-tool <tools>` | 自动拒绝特定工具 | `--disallowed-tool Bash(rm -rf)` |

#### 配置

| 标志 | 简写 | 描述 | 示例 |
|------|------|-------------|---------|
| `--config` | `-c` | 覆盖配置（"k=v" 格式） | `-c model.name=kimi-k2` |
| `--bash-tool-timeout` | | Bash 命令超时 | `--bash-tool-timeout 5m` |
| `--query-timeout` | | 查询超时 | `--query-timeout 10m` |
| `--version` | `-v` | 显示版本信息 | `coco -v` |
| `--help` | `-h` | 显示帮助信息 | `coco -h` |

## 内置斜杠命令

在交互模式下，使用 `/` 前缀执行特殊命令：

| 命令 | 描述 |
|---------|-------------|
| `/builtin:review <mr_url>` | 审查合并请求但不发布评论 |
| `/builtin:init` | 为当前项目生成 AGENTS.md |
| `/model` | 在配置的模型之间切换 |
| `/resume` | 搜索并恢复之前的会话 |

## 提示模板

在 `.coco/commands/` 中创建自定义命令：

```yaml
# .coco/commands/code-review.yaml
---
description: 审查代码变更
files: <文件模式>
---

## 代码审查请求

审查文件: $1

当前 git diff: !`git diff HEAD -- $1`
```

使用方式: `/code-review path/to/file`

## 配置

### 全局配置位置

- **macOS**: `~/Library/Application Support/coco/coco.yaml`
- **Linux**: `~/.config/coco/coco.yaml` (或 `$XDG_CONFIG_HOME/coco/coco.yaml`)

### 项目配置

在项目根目录创建 `.coco/coco.yaml` 以进行项目特定设置。

### 常用配置选项

```yaml
# 模型选择
model:
  name: kimi-k2.5  # 或 gpt-5, gemini-3-pro 等

# 权限模式
permission_mode: default  # default, plan, bypass_permissions

# 自动压缩设置
auto_compactor:
  enabled: true
  auto_compact_threshold: 0.92
```

## 使用模式

### 交互式开发

```bash
# 启动会话
coco

# 在交互模式下:
> 解释这个项目的架构
> /model                          # 切换模型
> /builtin:review https://code.byted.org/org/repo/merge_requests/123
> /resume                         # 恢复之前的会话
```

### CI/CD 集成

```bash
# 非交互式执行
coco --allowed-tool Bash,Edit,Write -p "用最新变更更新 README"

# 使用提示模板
coco -p /command arg1 arg2

# 在 CI 中审查 MR
coco -p "/builtin:review $MR_URL"

# JSON 输出以便解析
coco -p "任务描述" --json
```

### GitHub Actions 示例

```yaml
jobs:
  ai-review:
    steps:
      - uses: actions/setup-coco
      - run: coco -p "/builtin:review ${{ github.event.pull_request.html_url }}"
```

## 内置工具参考

使用 `--allowed-tool` 标志时，可用工具包括:

### 文件操作
- `Read` - 读取文件内容
- `Write` - 写入新文件
- `Edit` - 编辑现有文件（字符串替换）
- `ApplyPatch` - 应用 diff 补丁
- `Glob` - 文件模式匹配
- `LS` - 列出目录内容
- `Grep` - 搜索文件内容

### 命令执行
- `Bash` - 执行 bash 命令
- `BashOutput` - 获取 bash 命令输出
- `KillShell` - 终止 shell 进程

### 高级功能
- `Task` - 将任务路由到子代理
- `Skill` - 调用其他技能
- `TodoWrite` - 管理待办事项列表
- `UnderstandImage` - 分析图像内容

## 故障排除

### 权限问题
```bash
# 绕过所有权限（谨慎使用）
coco -y
# 或
coco -c permission_mode=bypass_permissions
```

### 模型配置
```bash
# 通过命令行指定模型
coco -c model.name=kimi-k2

# 或直接编辑配置
coco config edit
```

### 会话管理
```bash
# 恢复特定会话
coco --resume <session-id>

# 使用特定会话 ID 启动
coco --session-id <custom-id>
```

### 超时配置
```bash
# 增加 bash 命令超时
coco --bash-tool-timeout 10m

# 增加查询超时
coco --query-timeout 30m
```

## 最佳实践

1. **在自动化中使用 `--allowed-tool`** - 在 CI/CD 中限制工具以确保安全
2. **脚本优先使用 `--print`** - 非交互模式更适合自动化
3. **长任务使用会话 ID** - 恢复能力有助于处理中断的工作流
4. **配置项目特定设置** - 使用 `.coco/coco.yaml` 保持团队一致性
5. **重复任务使用提示模板** - 在 `.coco/commands/` 中定义
6. **谨慎启用 YOLO 模式** - 仅在受信任环境且受版本控制时使用

## 参考链接

- **用户手册**: https://bytedance.larkoffice.com/wiki/Er28whaTUiRgMekHLvDcISWmnXc
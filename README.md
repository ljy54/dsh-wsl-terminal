# dsh-wsl-terminal

让 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）里 **WSL 工作区**的侧栏终端开在对应的发行版里，而不是 Windows 的 pwsh。

> Open a WSL workspace's sidebar terminals inside its distribution — a tiny host-only DSH bundle for Windows. Requires DSH `0.2.2-rc.3` or newer on the 0.2 line.

```
WSL 工作区终端： >_ WSL · Ubuntu-26.04     ljy54@laptop:~/oslab$ pwd
                                             /home/ljy54/oslab
Windows 工作区：  >_ powershell            PS F:\xiangmu>
```

## 它解决什么

DSH 的侧栏终端由 `dsh-api-terminal-controller` 统一提供，它启动的是「执行环境的默认 shell」——Windows 上就是 pwsh/cmd。即使工作区在 WSL 里（cwd 是 `\\wsl.localhost\<发行版>\…`），终端也还是 Windows shell。

`dsh-wsl-workspace` 这类插件只把 **agent 侧**（bash、文件、搜索）搬进发行版，明确不碰面向人的终端。本插件补的就是这一处：只改「浏览器终端分配」那一段的 spawn 规格，其余一切不动。

## 要求

- Windows 10/11，WSL 2，至少一个发行版。
- DSH Desktop（或 Windows 上的 `dsh web`）`0.2.2-rc.3` 及以上、`0.3.0` 以下，即 0.2 线。
- 工作区本身由 `dsh-wsl-workspace` 或任何方式注册成 `\\wsl.localhost\<发行版>\<路径>` 都行；本插件不创建工作区。
- 发行版里不需要安装任何东西。

## 安装

在 DSH 里装 bundle（会自动追加到 profile 的 bundle 栈）：

```powershell
# 推荐：直接从 GitHub 安装
dsh plugin --profile desktop add github:ljy54/dsh-wsl-terminal

# 等价写法
dsh plugin --profile desktop add https://github.com/ljy54/dsh-wsl-terminal.git
```

装完从托盘**完全退出** DSH 再打开——宿主行只在启动时挂载，刷新页面不算。

> `--profile desktop` 是 Desktop 的 profile 名；用 `dsh web` 的话换成 `--profile web`（或你自己的 profile 名）。
>
> 更新：仓库发布新版本后，重跑同一条 `dsh plugin ... add` 命令，再重启 DSH。

也可以装本地目录（自用/开发）：

```powershell
dsh plugin --profile desktop add C:\path\to\dsh-wsl-terminal
```

安装后行为：插件会在收到终端分配请求时读取工作区用户名表（`~/.dsh/wsl-workspaces.json`），命中该工作区就追加 `-u <用户名>`；读不到就用发行版默认用户，与 agent 的 bash 保持同一身份。

## 卸载

在 DSH 的插件页移除 `dsh-wsl-terminal`，或：

```
plugin_manager  action: remove_bundle  target: dsh-wsl-terminal
```

## 行为细节

- 命中条件：`spec.cwd` 是 `\\wsl.localhost\<发行版>\<路径>`（也认 `\\wsl$\`），且 `argv[0]` 不是 `wsl.exe`。
- 改写结果：`wsl.exe -d <发行版> [-u <用户名>] --cd <Linux 路径> -e bash -l`，进程 cwd 设为 `%SystemRoot%`（不把 UNC 交给 wsl.exe），`cols/rows/env` 等原样透传。
- 标签改为 `WSL · <发行版>`。
- Windows 工作区、agent 自己的 `bash`/`wsl_terminal`（走另一条路，不经过终端控制器）都不受影响。
- 若 `dsh-wsl-folder` 已经把 argv 换成 `wsl.exe`，本插件直接跳过，不二次改写（未与其做真机组合验证）。

## 已验证

2026-12-01，DSH Desktop `0.2.2-rc.5`，Windows 11 / WSL `Ubuntu-26.04`：

- WSL 工作区 `\\wsl.localhost\Ubuntu-26.04\home\ljy54\oslab`：终端标签 `WSL · Ubuntu-26.04`，提示符 `ljy54@…:~/oslab`，`pwd` → `/home/ljy54/oslab`。
- Windows 工作区 `F:\xiangmu`：终端仍是 PowerShell。
- 同一 WSL 会话内 agent 调 `bash`：`uname -a` 显示 WSL2 内核，`pwd` → `/home/ljy54/oslab`，`whoami` → `ljy54`，与安装前一致。

## 已知限制

- **依赖 DSH 内部实现**：包装点是 `TerminalController.prototype.spawn` 与 subprocess 提供者原型的 `spawnTerminal`。任一消失时插件保持 inert 并在宿主日志里留一条 warn（见下），终端退回 Windows shell——不会崩溃，但会静默退化。
- 只支持 Windows。
- 会话的 `info.cwd` 仍是 UNC 路径（只改标签），终端里的 `cd` 也不回写宿主。
- 在终端菜单里手动选 PowerShell 也会被改写成 WSL shell（这是刻意的：WSL 工作区就该进发行版）。
- 工作区用户名表只在插件加载时读一次，改用户名需要重启 DSH。
- 与 `dsh-wsl-folder` 的共存只有单元测试覆盖，没有真机组合验证。
- 不支持非 Windows 平台，也**不**修 9P 写入、路径分隔符这类问题（那是 `dsh-wsl-folder` 的职责）。

## 排查

宿主日志里出现下面这行，说明 DSH 改了实现、钩子没找到，需要更新 `lib/redirect.mjs`：

```
dsh-wsl-terminal: <hook> not found — sidebar terminals stay on the Windows shell
```

终端还是 pwsh 时依次确认：工作区 cwd 是否真的是 `\\wsl.localhost\…`；插件行是否启用；装完是否从托盘完全退出过；DSH 版本是否在 `0.2.2-rc.3`–`0.2.x` 区间。

## 开发

```powershell
node --check index.js
node --test          # 16 个用例，纯函数 + 假对象，不需要 DSH
```

目录：

| 文件 | 作用 |
|---|---|
| `index.js` | `apply(ctx)`：平台守卫、注入服务、装补丁 |
| `lib/wsl-target.mjs` | UNC 解析、用户名查表、`wsl.exe` argv 构造 |
| `lib/redirect.mjs` | 包 `spawn` / `spawnTerminal`，用 `AsyncLocalStorage` 标记浏览器终端分配 |
| `test/*.test.mjs` | `node:test` 用例 |

修改后需要重新执行一次安装（从 GitHub 装的要重装新版本；本地目录安装的是 link，重启 DSH 即可）。

## 许可

MIT，见 [LICENSE](./LICENSE)。

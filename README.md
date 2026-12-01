# dsh-wsl-terminal

让 DSH 里 **WSL 工作区**的侧栏终端开在对应的发行版里，而不是 Windows 的 pwsh。

- WSL 工作区（会话 cwd 为 `\\wsl.localhost\<发行版>\<路径>`）→ 启动 `wsl.exe -d <发行版> --cd <Linux 路径> -e bash -l`，标签显示 `WSL · <发行版>`。
- 工作区在 `~/.dsh/wsl-workspaces.json` 里配置了用户名 → 额外传 `-u <用户名>`；未配置 → 与 agent 的 bash 一致，用发行版默认用户。
- Windows 工作区、`dsh-wsl-workspace` 的 agent 工具（`bash`、`wsl_terminal`、文件、搜索）都不受影响。

## 为什么需要它

DSH 的侧栏终端由 `dsh-api-terminal-controller` 提供，它按「执行环境的默认 shell」启动（Windows 上即 pwsh/cmd）。`dsh-wsl-workspace` 只替换 agent 侧的执行世界，明确不碰面向人的终端。本插件只在「浏览器终端分配」这一段把 spawn 规格改写成 WSL 的 shell。

## 安装

```powershell
# 由 DSH 的 plugin_manager 安装（不要手写 profile 的 package.json / cordis.patch.yml）
# action: install_bundle, target: C:\Users\ljy\.dsh\plugins\dsh-wsl-terminal
```

安装后从托盘**完全退出**并重新打开 DSH——宿主行只在启动时挂载。

卸载：插件管理器里移除 `wsl-terminal` 这一行，或 `plugin_manager` 的 `remove_bundle`。

## 验证

1. WSL 工作区打开侧栏终端 → 标签为 `WSL · <发行版>`，`pwd` 是工作区 Linux 路径，`uname -s` 是 `Linux`。
2. Windows 工作区打开终端 → 仍是 pwsh/cmd，`pwd` 是 Windows 路径。
3. WSL 会话里让 agent 调 `bash` → 与安装前一致（插件用 AsyncLocalStorage 只标记浏览器终端分配，agent 的 `node + wsl-relay.js` 走不到改写）。

### 验证记录

2026-12-01，DSH Desktop `0.2.2-rc.5`，Windows / WSL `Ubuntu-26.04`：

- WSL 工作区 `\\wsl.localhost\Ubuntu-26.04\home\ljy54\oslab`：终端标签 `WSL · Ubuntu-26.04`，提示符 `ljy54@LAPTOP-3KRJDCKB:~/oslab$`，`pwd` → `/home/ljy54/oslab`。
- Windows 工作区 `F:\xiangmu`：终端仍是 PowerShell（`PS F:\xiangmu>`）。
- 同一 WSL 会话内 agent 调 `bash`：`uname -a` 显示 WSL2 内核，`pwd` → `/home/ljy54/oslab`，`whoami` → `ljy54`，与安装前一致。

## 失效时

包装点在 DSH 的内部实现上：`TerminalController.prototype.spawn` 与 subprocess 提供者原型的 `spawnTerminal`。任一消失时插件保持 inert，并在宿主日志里留一条：

```
dsh-wsl-terminal: <hook> not found — sidebar terminals stay on the Windows shell
```

看到它就说明 DSH 改了实现，需要按新的钩子更新 `lib/redirect.mjs`。这不是崩溃，终端会退回 DSH 原样行为。

与 `dsh-wsl-folder` 共存：对方已经把 argv 换成 `wsl.exe` 时本插件直接跳过，不会二次改写。

## 开发

```powershell
node --check index.js
node --test
```

修改后需要重新执行一次 `install_bundle`（profile 里装的是这个目录的副本）。

## 许可

MIT

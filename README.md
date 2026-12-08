# agh-purge

AGH 社区插件，用工具管理按模型切换的授权红队评测提示词预设。

## 功能

- 查看当前预设和配置路径
- 列出内置预设和自定义预设
- 读取当前或指定预设的提示词
- 启用内置预设
- 保存并启用自定义提示词
- 恢复默认预设

## 工具

- `agh_purge_status`
- `agh_purge_list_presets`
- `agh_purge_get_prompt`
- `agh_purge_apply_preset`
- `agh_purge_set_custom_prompt`
- `agh_purge_restore`

## 配置

配置写入 `$AGH_HOME/agh-purge.json`；未设置 `AGH_HOME` 时写入 `~/.agh/agh-purge.json`。

## 边界

插件只管理本地提示词预设，不修改 AGH 底座，不访问外部服务。所有评测必须获得目标所有者的合法授权。

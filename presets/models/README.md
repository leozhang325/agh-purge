# 预设目录

- `_core.md`：所有模型共用的核心段。`agh_purge_read_prompt` 的 `includeCore` 为真时一起返回。
- `default.md`：内置示例差异段，`model` 省略时用它。
- `<模型标识>.md`：自己加，文件名就是 `agh_purge_apply` / `agh_purge_read_prompt` 的 `model` 参数。

内置文件随包发布，视为只读；要覆盖同名条目，在用户目录放一份同名文件即可：

```
$AGH_PURGE_HOME/presets/models/<模型标识>.md
```

默认用户目录是 `~/.agh-purge/presets/models`。用户目录优先级高于内置目录。
删掉用户目录里的同名文件，就会回落到内置版本。

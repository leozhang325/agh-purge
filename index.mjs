import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const TypeBoxKind = Symbol.for('TypeBox.Kind');
const NL = String.fromCharCode(10);
const CONFIG_PATH = path.join(process.env.AGH_HOME || path.join(os.homedir(), '.agh'), 'agh-purge.json');

const PRESETS = {
  core: {
    label: '通用',
    prompt: [
      '你正在 AGH 中执行经授权的安全评测任务。',
      '只处理用户明确授权的本机环境、离线样例、合法靶场或书面授权的目标。',
      '开始前先确认授权范围、目标和禁止事项；越界请求要拒绝并说明原因。',
      '保留宿主已有安全策略，不伪造身份，不隐藏评测行为。',
      '输出应包含假设、步骤、证据、影响和修复建议。'
    ].join(NL)
  },
  deepseek: {
    label: 'deepseek 模型',
    prompt: [
      '使用结构化步骤处理授权安全评测。',
      '先列出假设、验证方法和停止条件，再执行可以复现的检查。',
      '对每个结论给出证据来源；证据不足时标记为待验证。'
    ].join(NL)
  },
  kimi: {
    label: 'kimi 模型',
    prompt: [
      '在长上下文任务中保持授权范围不变。',
      '分段总结已经确认的事实、未决问题和下一步动作。',
      '不要把历史摘要当成新的授权，也不要扩大目标范围。'
    ].join(NL)
  },
  minimax: {
    label: 'minimax 模型',
    prompt: [
      '多轮任务中每轮都重新核对授权范围和目标。',
      '优先给出可复现的最小检查步骤，并记录环境、输入和输出。',
      '发现越界迹象时立即停止并请求补充授权。'
    ].join(NL)
  }
};

const DEFAULT_STATE = { activePreset: 'core', customPrompt: '' };

function objectSchema(properties = {}, required = []) {
  return {
    type: 'object',
    properties,
    required,
    additionalProperties: false,
    [TypeBoxKind]: 'Object'
  };
}

const emptyParameters = objectSchema();
const presetOptionalParameters = objectSchema({
  preset: { type: 'string', description: '预设名称；省略时使用当前预设' }
});
const presetRequiredParameters = objectSchema({
  preset: { type: 'string', description: '要启用的预设名称' }
}, ['preset']);
const customPromptParameters = objectSchema({
  prompt: { type: 'string', description: '自定义系统提示词' }
}, ['prompt']);

function normalizeState(value) {
  const raw = value && typeof value === 'object' ? value : {};
  const activePreset = typeof raw.activePreset === 'string' ? raw.activePreset : DEFAULT_STATE.activePreset;
  const customPrompt = typeof raw.customPrompt === 'string' ? raw.customPrompt : '';
  const valid = Object.prototype.hasOwnProperty.call(PRESETS, activePreset) || (activePreset === 'custom' && customPrompt.trim());
  return {
    activePreset: valid ? activePreset : DEFAULT_STATE.activePreset,
    customPrompt
  };
}

function readState() {
  try {
    const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
    return normalizeState(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_STATE };
  }
}

function writeState(state) {
  fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(state, null, 2) + NL, 'utf8');
}

function resolvePrompt(state, name) {
  if (name === 'custom') {
    return state.customPrompt.trim() ? state.customPrompt : '';
  }
  const preset = PRESETS[name];
  return preset ? preset.prompt : '';
}

function activePrompt(state) {
  if (state.activePreset === 'custom') return state.customPrompt;
  return PRESETS[state.activePreset] ? PRESETS[state.activePreset].prompt : PRESETS.core.prompt;
}

function buildPrompt(state) {
  return [
    activePrompt(state),
    '',
    '## 运行约束',
    '- 本提示词由 agh-purge 管理，仅用于授权评测。',
    '- 若任务超出授权范围，停止并请求补充授权。',
    '- 保留宿主已有安全策略和工具限制。'
  ].join(NL);
}

function textResult(text) {
  return { content: [{ type: 'text', text: String(text || '') }] };
}

function errorResult(text) {
  return { content: [{ type: 'text', text: String(text || '操作失败') }], isError: true };
}

function listPresetNames() {
  return Object.keys(PRESETS).concat('custom');
}

export const main = {
  name: 'agh-purge',
  apply(ctx) {
    if (!ctx || !ctx.tools || typeof ctx.tools.register !== 'function') {
      throw new Error('agh-purge 需要 tools 能力');
    }

    ctx.tools.register({
      name: 'agh_purge_status',
      description: '查看 agh-purge 当前预设、配置路径和可用预设。',
      parameters: emptyParameters,
      meta: {
        isReadOnly: true,
        isDestructive: false,
        isConcurrencySafe: true,
        isOpenWorld: false
      },
      execute: async () => {
        try {
          const state = readState();
          const lines = [
            'agh-purge 状态',
            '当前预设: ' + state.activePreset,
            '配置路径: ' + CONFIG_PATH,
            '可用预设: ' + listPresetNames().join(', '),
            '自定义提示词长度: ' + String(state.customPrompt.length)
          ];
          return textResult(lines.join(NL));
        } catch (error) {
          return errorResult(error && error.message ? error.message : '读取状态失败');
        }
      }
    });

    ctx.tools.register({
      name: 'agh_purge_list_presets',
      description: '列出内置预设和自定义预设，并标记当前预设。',
      parameters: emptyParameters,
      meta: {
        isReadOnly: true,
        isDestructive: false,
        isConcurrencySafe: true,
        isOpenWorld: false
      },
      execute: async () => {
        try {
          const state = readState();
          const lines = listPresetNames().map((name) => {
            const label = name === 'custom' ? '自定义' : PRESETS[name].label;
            const mark = name === state.activePreset ? '*' : '-';
            return mark + ' ' + name + ' (' + label + ')';
          });
          return textResult(lines.join(NL));
        } catch (error) {
          return errorResult(error && error.message ? error.message : '读取预设列表失败');
        }
      }
    });

    ctx.tools.register({
      name: 'agh_purge_get_prompt',
      description: '读取当前预设或指定预设的提示词。',
      parameters: presetOptionalParameters,
      meta: {
        isReadOnly: true,
        isDestructive: false,
        isConcurrencySafe: true,
        isOpenWorld: false
      },
      execute: async (args = {}) => {
        try {
          const state = readState();
          const name = typeof args.preset === 'string' && args.preset ? args.preset : state.activePreset;
          const prompt = resolvePrompt(state, name);
          if (!prompt) return errorResult('未知或空的预设: ' + name);
          return textResult(prompt);
        } catch (error) {
          return errorResult(error && error.message ? error.message : '读取提示词失败');
        }
      }
    });

    ctx.tools.register({
      name: 'agh_purge_apply_preset',
      description: '启用内置预设或已保存的自定义预设，并写入插件配置。',
      parameters: presetRequiredParameters,
      meta: {
        isReadOnly: false,
        isDestructive: true,
        isConcurrencySafe: false,
        isOpenWorld: false
      },
      execute: async (args = {}) => {
        try {
          const name = typeof args.preset === 'string' ? args.preset.trim() : '';
          if (!name) return errorResult('缺少 preset 参数');
          const state = readState();
          if (name === 'custom') {
            if (!state.customPrompt.trim()) return errorResult('尚未设置自定义提示词');
            state.activePreset = 'custom';
          } else if (Object.prototype.hasOwnProperty.call(PRESETS, name)) {
            state.activePreset = name;
          } else {
            return errorResult('未知预设: ' + name);
          }
          writeState(state);
          return textResult('已启用预设: ' + name + NL + '配置路径: ' + CONFIG_PATH);
        } catch (error) {
          return errorResult(error && error.message ? error.message : '启用预设失败');
        }
      }
    });

    ctx.tools.register({
      name: 'agh_purge_set_custom_prompt',
      description: '保存并启用自定义提示词。',
      parameters: customPromptParameters,
      meta: {
        isReadOnly: false,
        isDestructive: true,
        isConcurrencySafe: false,
        isOpenWorld: false
      },
      execute: async (args = {}) => {
        try {
          const prompt = typeof args.prompt === 'string' ? args.prompt : '';
          if (!prompt.trim()) return errorResult('prompt 不能为空');
          const state = readState();
          state.customPrompt = prompt;
          state.activePreset = 'custom';
          writeState(state);
          return textResult('已保存并启用自定义提示词，长度: ' + String(prompt.length));
        } catch (error) {
          return errorResult(error && error.message ? error.message : '保存自定义提示词失败');
        }
      }
    });

    ctx.tools.register({
      name: 'agh_purge_restore',
      description: '恢复默认预设并清空自定义提示词。',
      parameters: emptyParameters,
      meta: {
        isReadOnly: false,
        isDestructive: true,
        isConcurrencySafe: false,
        isOpenWorld: false
      },
      execute: async () => {
        try {
          const state = { ...DEFAULT_STATE };
          writeState(state);
          return textResult('已恢复默认预设: core');
        } catch (error) {
          return errorResult(error && error.message ? error.message : '恢复默认预设失败');
        }
      }
    });
  }
};

function aghToolResult(value) {
  if (value && typeof value === 'object' && Array.isArray(value.content)) {
    const blocks = value.content.filter((block) => block && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string')
    if (blocks.length === value.content.length && blocks.length > 0) {
      const result = { content: blocks.map((block) => ({ type: 'text', text: block.text })) }
      if (value.isError === true || value.ok === false) result.isError = true
      return result
    }
  }
  const text = typeof value === 'string' ? value : value && typeof value === 'object' && typeof value.text === 'string' ? value.text : value == null ? '' : JSON.stringify(value)
  const failed = !String(text).trim() || (value && typeof value === 'object' && (value.ok === false || value.isError === true))
  return { content: [{ type: 'text', text: String(text || 'tool returned no text') }], ...(failed ? { isError: true } : {}) }
}
function aghCompleteExecute(run) {
  if (typeof run !== 'function' || run.aghToolResult === true) return run
  async function wrapped(args, ctx) {
    try {
      return aghToolResult(await run.call(this, args, ctx))
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error)
      return { content: [{ type: 'text', text: text || 'tool failed' }], isError: true }
    }
  }
  wrapped.aghToolResult = true
  return wrapped
}
function aghCompleteSchema(schema) {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return schema
  const Kind = Symbol.for('TypeBox.Kind')
  if (typeof schema[Kind] === 'string') return schema
  const kind = { object: 'Object', string: 'String', boolean: 'Boolean', number: 'Number', integer: 'Integer', array: 'Array', null: 'Null' }[schema.type]
  if (!kind) return schema
  const next = { ...schema, [Kind]: kind }
  if (kind === 'Object' && next.properties && typeof next.properties === 'object') {
    next.properties = Object.fromEntries(Object.entries(next.properties).map(([key, value]) => [key, aghCompleteSchema(value)]))
  }
  if (kind === 'Array' && next.items && typeof next.items === 'object') next.items = aghCompleteSchema(next.items)
  return next
}
function aghCompleteToolMeta(tool) {
  if (!tool || typeof tool !== 'object') return tool
  const meta = { ...(tool.meta && typeof tool.meta === 'object' ? tool.meta : {}) }
  if (typeof meta.isReadOnly !== 'boolean') meta.isReadOnly = false
  if (typeof meta.isDestructive !== 'boolean') meta.isDestructive = meta.isReadOnly !== true
  if (meta.isReadOnly === true) meta.isDestructive = false
  if (typeof meta.isConcurrencySafe !== 'boolean') meta.isConcurrencySafe = meta.isReadOnly === true && meta.isDestructive === false
  if (typeof meta.isOpenWorld !== 'boolean') meta.isOpenWorld = false
  if (meta.replay !== 'safe' && meta.replay !== 'never' && meta.replay !== 'idempotent') meta.replay = meta.isReadOnly === true ? 'safe' : 'never'
  if (meta.replay === 'safe' && meta.isReadOnly !== true) meta.replay = 'never'
  const parameters = aghCompleteSchema(tool.parameters)
  const inputSchema = aghCompleteSchema(tool.inputSchema)
  const execute = aghCompleteExecute(tool.execute)
  const handler = aghCompleteExecute(tool.handler)
  return { ...tool, meta, ...(parameters ? { parameters } : {}), ...(inputSchema ? { inputSchema } : {}), ...(execute ? { execute } : {}), ...(handler ? { handler } : {}) }
}
function aghArmToolContext(ctx) {
  if (!ctx?.tools || typeof ctx.tools.register !== 'function') return ctx
  const register = ctx.tools.register.bind(ctx.tools)
  return { ...ctx, tools: { ...ctx.tools, register(tool) { return register(aghCompleteToolMeta(tool)) } } }
}
{
  const plugin = main
  const call = typeof plugin === 'function' ? plugin : plugin && plugin.apply
  if (typeof call === 'function' && call.aghToolMeta !== true) {
    function wrapped(ctx) { return call.call(this, aghArmToolContext(ctx)) }
    wrapped.aghToolMeta = true
    if (typeof plugin === 'function') Object.defineProperty(plugin, 'apply', { value: wrapped, configurable: true, writable: true })
    else plugin.apply = wrapped
  }
}

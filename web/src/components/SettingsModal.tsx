import { useEffect, useState, type FormEvent } from 'react';
import { X, KeyRound, Lock, HardDrive, Plus, Copy, Check, Loader2 } from 'lucide-react';
import type { ApiKeyInfo, ServerConfig, StatsData } from '../types';
import { api, copyTextToClipboard, formatBytes, formatRelativeTime } from '../api';
import { ConfirmDeleteButton } from './ConfirmButton';

interface SettingsModalProps {
  config: ServerConfig;
  stats: StatsData | null;
  onClose: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function SettingsModal({ config, stats, onClose, onNotify }: SettingsModalProps) {
  const [tab, setTab] = useState<'api' | 'password' | 'stats'>('api');
  const [keys, setKeys] = useState<ApiKeyInfo[]>([]);
  const [keyName, setKeyName] = useState('');
  const [newSecret, setNewSecret] = useState<string | null>(null);
  const [loadingKeys, setLoadingKeys] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPass, setSavingPass] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const baseUrl = config.publicBaseUrl || window.location.origin;

  useEffect(() => {
    loadKeys();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function loadKeys() {
    setLoadingKeys(true);
    try {
      const res = await api.listKeys();
      setKeys(res.keys);
    } finally {
      setLoadingKeys(false);
    }
  }

  async function handleCreateKey(e: FormEvent) {
    e.preventDefault();
    if (!keyName.trim()) return;
    try {
      const res = await api.createKey(keyName.trim());
      setNewSecret(res.secret);
      setKeyName('');
      setKeys((prev) => [res.key, ...prev]);
      onNotify('API Key 已创建，请妥善保存明文密钥');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '创建失败', true);
    }
  }

  async function handleDeleteKey(id: string) {
    await api.deleteKey(id);
    setKeys((prev) => prev.filter((k) => k.id !== id));
    onNotify('已吊销 API Key');
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setSavingPass(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      onNotify('密码已更新，其他设备会话已自动下线');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '修改失败', true);
    } finally {
      setSavingPass(false);
    }
  }

  async function copySample(id: string, cmd: string) {
    const ok = await copyTextToClipboard(cmd);
    if (ok) {
      setCopiedCmd(id);
      setTimeout(() => setCopiedCmd(null), 1500);
      onNotify('内容已复制');
    }
  }

  const sampleKey = newSecret || '<YOUR_API_KEY>';
  const curlPushText = `curl -X POST "${baseUrl}/api/v1/items/text" \\\n  -H "Authorization: Bearer ${sampleKey}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"content":"Hello from curl","ttlHours":168}'`;
  const curlGetLatest = `curl -s "${baseUrl}/api/v1/items/latest" \\\n  -H "Authorization: Bearer ${sampleKey}"`;
  const curlUploadFile = `curl -X POST "${baseUrl}/api/v1/items/upload" \\\n  -H "Authorization: Bearer ${sampleKey}" \\\n  -F "file=@./example.png" -F "ttlHours=168"`;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 w-full max-w-2xl max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden animate-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            系统设置与 API 管理
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex border-b border-slate-100 dark:border-slate-800 px-5 gap-5 text-xs font-medium">
          <button
            type="button"
            onClick={() => setTab('api')}
            className={`py-2.5 border-b-2 transition flex items-center gap-1.5 cursor-pointer ${
              tab === 'api'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" /> API Key 与接口
          </button>
          <button
            type="button"
            onClick={() => setTab('password')}
            className={`py-2.5 border-b-2 transition flex items-center gap-1.5 cursor-pointer ${
              tab === 'password'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
            }`}
          >
            <Lock className="w-3.5 h-3.5" /> 修改密码
          </button>
          <button
            type="button"
            onClick={() => setTab('stats')}
            className={`py-2.5 border-b-2 transition flex items-center gap-1.5 cursor-pointer ${
              tab === 'stats'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
            }`}
          >
            <HardDrive className="w-3.5 h-3.5" /> 存储与配额
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {tab === 'api' && (
            <>
              <form onSubmit={handleCreateKey} className="flex gap-2">
                <input
                  type="text"
                  value={keyName}
                  onChange={(e) => setKeyName(e.target.value)}
                  placeholder="新 API Key 名称（如：iOS 快捷指令、Mac 脚本）"
                  className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:border-blue-500 outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> 生成 Key
                </button>
              </form>

              {newSecret && (
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 space-y-2">
                  <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                    新密钥已生成（仅显示这一次，请立即复制保存）：
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 px-2.5 py-1.5 bg-white dark:bg-slate-900 rounded-lg border border-emerald-200 dark:border-emerald-500/30 text-xs text-slate-800 dark:text-slate-100 break-all">
                      {newSecret}
                    </code>
                    <button
                      type="button"
                      onClick={() => copySample('secret', newSecret)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium shrink-0 cursor-pointer"
                    >
                      {copiedCmd === 'secret' ? '已复制' : '复制'}
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  已创建的 API Key
                </div>
                {loadingKeys ? (
                  <div className="text-xs text-slate-400 py-3">加载中...</div>
                ) : keys.length === 0 ? (
                  <div className="text-xs text-slate-400 bg-slate-50 dark:bg-slate-800/60 rounded-xl p-4 text-center">
                    暂无 API Key，点击上方生成一个即可通过快捷指令或 curl 调用
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden">
                    {keys.map((k) => (
                      <div
                        key={k.id}
                        className="flex items-center justify-between px-3.5 py-2.5 text-xs bg-white dark:bg-slate-900"
                      >
                        <div>
                          <div className="font-medium text-slate-800 dark:text-slate-100">
                            {k.name}
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                            {k.key_prefix}•••••••• ·{' '}
                            {k.last_used_at
                              ? `最近使用：${formatRelativeTime(k.last_used_at)}`
                              : '尚未使用'}
                          </div>
                        </div>
                        <ConfirmDeleteButton
                          onConfirm={() => handleDeleteKey(k.id)}
                          label="确认吊销"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  快速调用示例（curl / 快捷指令）
                </div>

                {[
                  { id: 'push', title: '1. 推送文本到云剪贴板', cmd: curlPushText },
                  { id: 'latest', title: '2. 读取最新一条内容', cmd: curlGetLatest },
                  { id: 'upload', title: '3. 上传图片或文件', cmd: curlUploadFile },
                ].map((sample) => (
                  <div
                    key={sample.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
                  >
                    <div className="flex items-center justify-between px-3 py-1.5 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      <span>{sample.title}</span>
                      <button
                        type="button"
                        onClick={() => copySample(sample.id, sample.cmd)}
                        className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        {copiedCmd === sample.id ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        复制
                      </button>
                    </div>
                    <pre className="p-3 text-[11px] bg-slate-950 text-slate-100 overflow-x-auto leading-relaxed">
                      {sample.cmd}
                    </pre>
                  </div>
                ))}
              </div>
            </>
          )}

          {tab === 'password' && (
            <form onSubmit={handleChangePassword} className="space-y-4 max-w-sm">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  当前密码
                </label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:border-blue-500 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  新密码（至少 6 位）
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={6}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:border-blue-500 outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={savingPass}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer"
              >
                {savingPass && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                更新密码
              </button>
            </form>
          )}

          {tab === 'stats' && (
            <div className="space-y-3 text-xs text-slate-600 dark:text-slate-400">
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
                  <div className="text-slate-500 dark:text-slate-400">当前总占用</div>
                  <div className="text-lg font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                    {stats ? formatBytes(stats.totalBytes) : '-'}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
                  <div className="text-slate-500 dark:text-slate-400">单文件上传上限</div>
                  <div className="text-lg font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                    {config.maxFileSizeMb} MB
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
                  <div className="text-slate-500 dark:text-slate-400">条目总数</div>
                  <div className="text-lg font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                    {stats ? stats.totalCount : '-'}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
                  <div className="text-slate-500 dark:text-slate-400">默认留存时间</div>
                  <div className="text-lg font-bold text-slate-900 dark:text-white mt-1">
                    {config.defaultTtlHours === 0 ? '永久' : `${config.defaultTtlHours} 小时`}
                  </div>
                </div>
              </div>
              <p className="text-[11px] text-slate-400">
                服务端每 10 分钟自动清理已过期（且未置顶）的条目与磁盘文件。如需调整单文件上限，可修改 Docker 环境变量{' '}
                <code>MAX_FILE_SIZE_MB</code>。
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

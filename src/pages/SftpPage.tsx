import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ArrowUp,
  ChevronRight,
  Download,
  FileText,
  Folder,
  FolderPlus,
  FolderUp,
  Loader2,
  Pencil,
  RefreshCw,
  Save,
  Shield,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { ModalPortal } from '../components/ModalPortal';
import { useBotStation } from '../stores/useBotStationStore';
import { normalizePosixPath, validateOctalPermissions } from '../services/validators';
import { formatBytes, formatRelativeTime, surface } from '../styles/theme';
import type { SftpNode } from '../types';

const QUICK_DIRS = ['/', '/root', '/home', '/var/www', '/etc', '/opt'] as const;

const BINARY_EXT_RE = /\.(png|jpe?g|gif|webp|ico|pdf|zip|tar|gz|7z|rar|mp3|mp4|wav|exe|dll|so|bin|wasm|woff2?|ttf)$/i;

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function readFileEntry(file: File): Promise<{
  relativePath: string;
  content: string;
  sizeBytes: number;
  isBase64?: boolean;
}> {
  const rel = file.webkitRelativePath || file.name;
  const isBinary = BINARY_EXT_RE.test(file.name);
  if (isBinary) {
    const ab = await file.arrayBuffer();
    return {
      relativePath: rel,
      content: arrayBufferToBase64(ab),
      sizeBytes: file.size,
      isBase64: true,
    };
  }
  const text = await file.text();
  return {
    relativePath: rel,
    content: text,
    sizeBytes: file.size,
    isBase64: false,
  };
}

export function SftpPage() {
  const {
    activeServer,
    sessionIds,
    sftp,
    sftpLoadingByServer,
    sftpErrorByServer,
    loadSftpDir,
    readSftpFile,
    createSftpFolder,
    saveSftpFile,
    uploadSftpBatch,
    deleteSftpEntry,
    chmodSftpEntry,
    renameSftpEntry,
    requestConfirm,
    setRoute,
    notifyToast,
    settings,
  } = useBotStation();

  const isId = settings.language === 'id';
  const defaultDir = activeServer?.homeDir ?? (activeServer?.username === 'root' ? '/root' : activeServer ? `/home/${activeServer.username}` : '/');
  const [cwdByServer, setCwdByServer] = useState<Record<string, string>>({});
  const [pathDraft, setPathDraft] = useState(defaultDir);
  const [editingPath, setEditingPath] = useState(false);
  const [editingFile, setEditingFile] = useState<SftpNode | null>(null);
  const [editorText, setEditorText] = useState('');
  const [readingFile, setReadingFile] = useState(false);
  const [savingFile, setSavingFile] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [showMkdir, setShowMkdir] = useState(false);
  const [chmodTarget, setChmodTarget] = useState<SftpNode | null>(null);
  const [chmodValue, setChmodValue] = useState('644');
  const [chmodErr, setChmodErr] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<SftpNode | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [dragActive, setDragActive] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = folderInputRef.current;
    if (el) {
      el.setAttribute('webkitdirectory', '');
      el.setAttribute('directory', '');
    }
  }, []);

  const serverId = activeServer?.id ?? '';
  const isConnected = Boolean(serverId && sessionIds[serverId]);
  const cwd = activeServer ? normalizePosixPath(cwdByServer[activeServer.id] ?? defaultDir) : '/';

  useEffect(() => {
    setPathDraft(cwd);
    setEditingPath(false);
  }, [cwd, serverId]);

  // Fetch real remote directory listing over SFTP when connected or cwd changes
  useEffect(() => {
    if (!serverId || !isConnected) return;
    void loadSftpDir(serverId, cwd);
  }, [serverId, isConnected, cwd, loadSftpDir]);

  const setCwd = (next: string) => {
    if (!activeServer) return;
    const cleaned = normalizePosixPath(next.trim() || '/');
    setCwdByServer((prev) => ({ ...prev, [activeServer.id]: cleaned }));
  };

  const entries = useMemo(() => {
    if (!activeServer) return [];
    const list = sftp[activeServer.id] ?? [];
    return list
      .filter((n) => normalizePosixPath(n.parentPath) === cwd)
      .sort((a, b) => Number(b.isDir) - Number(a.isDir) || a.name.localeCompare(b.name));
  }, [activeServer, sftp, cwd]);

  const breadcrumbs = useMemo(() => {
    const segs = cwd.split('/').filter(Boolean);
    const items: Array<{ label: string; path: string }> = [{ label: '/', path: '/' }];
    let acc = '';
    for (const seg of segs) {
      acc += `/${seg}`;
      items.push({ label: seg, path: acc });
    }
    return items;
  }, [cwd]);

  if (!activeServer) {
    return (
      <EmptyState
        icon={Folder}
        title={isId ? 'Belum ada server VPS' : 'No VPS server configured'}
        description={
          isId
            ? 'Tambahkan dan hubungkan server VPS terlebih dahulu untuk menjelajahi file lewat SFTP asli.'
            : 'Add and connect a VPS server first to browse files over real SFTP.'
        }
        actionLabel={isId ? 'Buka Servers' : 'Go to Servers'}
        onAction={() => setRoute('servers')}
      />
    );
  }

  if (!isConnected) {
    return (
      <EmptyState
        icon={Folder}
        title={isId ? `Belum terhubung ke ${activeServer.name}` : `Not connected to ${activeServer.name}`}
        description={
          isId
            ? 'Buka halaman Servers lalu hubungkan sesi SSH untuk membaca, mengedit, dan upload file/folder langsung ke VPS.'
            : 'Connect via SSH on the Servers page to browse, edit, and upload files/folders directly to your VPS.'
        }
        actionLabel={isId ? 'Hubungkan Server' : 'Connect Server'}
        onAction={() => setRoute('servers')}
      />
    );
  }

  const loading = Boolean(sftpLoadingByServer[serverId]);
  const sftpError = sftpErrorByServer[serverId];

  const canGoUp = cwd !== '/';
  const goUp = () => {
    if (cwd === '/') return;
    const parent = cwd.split('/').slice(0, -1).join('/') || '/';
    setCwd(parent);
  };

  const openNode = async (node: SftpNode) => {
    if (node.isDir) {
      setCwd(node.path);
      return;
    }
    setEditingFile(node);
    setReadingFile(true);
    try {
      const content = await readSftpFile(activeServer.id, node.path);
      setEditorText(content);
    } catch (err) {
      notifyToast('error', err instanceof Error ? err.message : String(err));
      setEditingFile(null);
    } finally {
      setReadingFile(false);
    }
  };

  const handleDownload = async (node: SftpNode) => {
    try {
      const content = await readSftpFile(activeServer.id, node.path);
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = node.name;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      notifyToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    try {
      const items = await Promise.all(Array.from(fileList).map((f) => readFileEntry(f)));
      await uploadSftpBatch(activeServer.id, cwd, items);
    } finally {
      setUploading(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    await handleUploadFiles(e.target.files);
    e.target.value = '';
  };

  const handleFolderChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    await handleUploadFiles(e.target.files);
    e.target.value = '';
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await handleUploadFiles(e.dataTransfer.files);
    }
  };

  const submitPathJump = (e: React.FormEvent) => {
    e.preventDefault();
    setCwd(pathDraft);
    setEditingPath(false);
  };

  const submitChmod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chmodTarget) return;
    const err = validateOctalPermissions(chmodValue);
    if (err) {
      setChmodErr(err);
      return;
    }
    await chmodSftpEntry(activeServer.id, chmodTarget.path, chmodValue.trim());
    setChmodTarget(null);
    setChmodErr(null);
  };

  const submitRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !renameValue.trim()) return;
    await renameSftpEntry(activeServer.id, renameTarget.path, renameValue.trim());
    setRenameTarget(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2
            className="text-xl font-semibold tracking-tight text-zinc-950 dark:text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            SFTP File Manager
          </h2>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            {isId
              ? `Terhubung langsung ke ${activeServer.username}@${activeServer.host}. Pilih folder mana saja termasuk root (/) dan upload file atau folder.`
              : `Live SFTP session on ${activeServer.username}@${activeServer.host}. Browse any path including root (/) and upload files or folders.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input ref={fileInputRef} type="file" multiple className="hidden" onChange={handleFileChange} />
          <input ref={folderInputRef} type="file" multiple className="hidden" onChange={handleFolderChange} />
          <button
            type="button"
            disabled={loading}
            onClick={() => loadSftpDir(activeServer.id, cwd)}
            className={surface.btnSecondary}
            title="Refresh"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className={surface.btnSecondary}
          >
            {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            <span>Upload File</span>
          </button>
          <button
            type="button"
            disabled={uploading}
            onClick={() => folderInputRef.current?.click()}
            className={surface.btnSecondary}
          >
            <FolderUp className="h-3.5 w-3.5" />
            <span>Upload Folder</span>
          </button>
          <button type="button" onClick={() => setShowMkdir(true)} className={surface.btnPrimary}>
            <FolderPlus className="h-3.5 w-3.5" />
            <span>{isId ? 'Folder Baru' : 'New Folder'}</span>
          </button>
        </div>
      </div>

      {/* Path Bar + Quick Jump Shortcuts */}
      <div className={`rounded-xl p-3 space-y-2.5 ${surface.panel}`}>
        <div className="flex items-center gap-2">
          <button
            disabled={!canGoUp}
            onClick={goUp}
            aria-label="Parent directory"
            className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-30 dark:hover:bg-white/[0.07] dark:hover:text-white shrink-0"
          >
            <ArrowUp className="h-4 w-4" />
          </button>

          {editingPath ? (
            <form onSubmit={submitPathJump} className="flex flex-1 items-center gap-2">
              <input
                value={pathDraft}
                onChange={(e) => setPathDraft(e.target.value)}
                placeholder="/root"
                className={`${surface.input} py-1.5 font-mono text-xs`}
                autoFocus
              />
              <button type="submit" className={`${surface.btnPrimary} py-1.5 px-3 text-xs`}>
                <ArrowRight className="h-3.5 w-3.5" />
                <span>{isId ? 'Buka' : 'Go'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPathDraft(cwd);
                  setEditingPath(false);
                }}
                className={`${surface.btnSecondary} py-1.5 px-2.5 text-xs`}
              >
                {isId ? 'Batal' : 'Cancel'}
              </button>
            </form>
          ) : (
            <div className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg bg-zinc-50 dark:bg-[#0b0b0e] border border-zinc-200/80 dark:border-white/[0.06] px-2.5 py-1.5">
              <div className="flex min-w-0 items-center gap-0.5 overflow-x-auto font-mono text-xs">
                {breadcrumbs.map((crumb, idx) => (
                  <span key={crumb.path} className="inline-flex items-center shrink-0">
                    <button
                      type="button"
                      onClick={() => setCwd(crumb.path)}
                      className={`rounded px-1.5 py-0.5 transition-colors ${
                        idx === breadcrumbs.length - 1
                          ? 'font-semibold text-zinc-950 dark:text-[#bef264]'
                          : 'text-zinc-500 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.07] dark:hover:text-white'
                      }`}
                    >
                      {crumb.label}
                    </button>
                    {idx < breadcrumbs.length - 1 && (
                      <ChevronRight className="h-3 w-3 text-zinc-400 shrink-0" />
                    )}
                  </span>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setPathDraft(cwd);
                  setEditingPath(true);
                }}
                className="text-[11px] font-medium text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-[#bef264] whitespace-nowrap shrink-0"
              >
                {isId ? 'Ketik path' : 'Edit path'}
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pl-9">
          <span className="text-[11px] text-zinc-400 mr-1">{isId ? 'Pintasan:' : 'Quick jump:'}</span>
          {QUICK_DIRS.map((dir) => {
            const active = cwd === dir;
            return (
              <button
                key={dir}
                type="button"
                onClick={() => setCwd(dir)}
                className={`rounded-md px-2 py-0.5 font-mono text-[11px] transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-zinc-900 text-white dark:bg-[#bef264] dark:text-[#09090b] font-semibold'
                    : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-white/[0.05] dark:text-zinc-300 dark:hover:bg-white/[0.1]'
                }`}
              >
                {dir}
              </button>
            );
          })}
        </div>
      </div>

      {sftpError && (
        <div className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-700 dark:text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{sftpError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`${editingFile ? 'lg:col-span-2' : 'lg:col-span-3'} overflow-x-auto rounded-xl transition-colors ${surface.panel} ${
            dragActive ? 'ring-2 ring-zinc-900 dark:ring-[#bef264]' : ''
          }`}
        >
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-900/[0.07] dark:border-white/[0.06] text-xs font-medium text-zinc-500 dark:text-zinc-400">
              <tr>
                <th className="px-5 py-3">{isId ? 'Nama' : 'Name'}</th>
                <th className="px-4 py-3">Mode</th>
                <th className="px-4 py-3 text-right">{isId ? 'Ukuran' : 'Size'}</th>
                <th className="px-4 py-3 text-right">{isId ? 'Diubah' : 'Modified'}</th>
                <th className="px-5 py-3 text-right">{isId ? 'Aksi' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-900/[0.05] dark:divide-white/[0.05]">
              {loading && entries.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-sm text-zinc-500">
                    <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2" />
                    {isId ? 'Memuat isi folder dari VPS...' : 'Loading directory from VPS...'}
                  </td>
                </tr>
              ) : entries.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-sm text-zinc-500 dark:text-zinc-400">
                    {isId
                      ? 'Folder ini kosong. Seret file ke sini atau klik Upload File / Upload Folder.'
                      : 'This directory is empty. Drop files here or click Upload File / Upload Folder.'}
                  </td>
                </tr>
              ) : (
                entries.map((node) => (
                  <tr key={node.path} className="hover:bg-zinc-50 dark:hover:bg-white/[0.03] transition-colors">
                    <td className="px-5 py-3">
                      <button
                        onClick={() => openNode(node)}
                        className="inline-flex items-center gap-2.5 text-left font-mono text-xs font-medium text-zinc-900 dark:text-zinc-100 hover:underline"
                      >
                        {node.isDir ? (
                          <Folder className="h-4 w-4 text-zinc-700 dark:text-[#bef264] shrink-0" />
                        ) : (
                          <FileText className="h-4 w-4 text-zinc-400 shrink-0" />
                        )}
                        <span>{node.name}</span>
                      </button>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                      {node.permissions}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                      {node.isDir ? '—' : formatBytes(node.sizeBytes)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-zinc-400">
                      {formatRelativeTime(node.modifiedAt)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        {!node.isDir && (
                          <button
                            onClick={() => handleDownload(node)}
                            title="Download"
                            aria-label={`Download ${node.name}`}
                            className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 dark:hover:bg-white/[0.08] dark:hover:text-zinc-100"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setRenameTarget(node);
                            setRenameValue(node.name);
                          }}
                          title="Rename"
                          aria-label={`Rename ${node.name}`}
                          className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 dark:hover:bg-white/[0.08] dark:hover:text-zinc-100"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => {
                            setChmodTarget(node);
                            setChmodValue(node.permissions);
                            setChmodErr(null);
                          }}
                          title="Change permissions"
                          aria-label={`Chmod ${node.name}`}
                          className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 dark:hover:bg-white/[0.08] dark:hover:text-zinc-100"
                        >
                          <Shield className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() =>
                            requestConfirm({
                              title: isId ? `Hapus "${node.name}"?` : `Delete "${node.name}"?`,
                              description: node.isDir
                                ? isId
                                  ? 'Menghapus folder ini beserta seluruh isinya secara permanen dari VPS.'
                                  : 'Permanently removes this folder and all its contents from the VPS.'
                                : isId
                                ? 'Menghapus file ini secara permanen dari VPS.'
                                : 'Permanently removes this file from the VPS.',
                              confirmLabel: isId ? 'Hapus' : 'Delete',
                              danger: true,
                              onConfirm: () => {
                                void deleteSftpEntry(activeServer.id, node.path, node.isDir);
                                if (editingFile?.path === node.path) setEditingFile(null);
                              },
                            })
                          }
                          title="Delete"
                          aria-label={`Delete ${node.name}`}
                          className="rounded-md p-1.5 text-zinc-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Inline File Editor */}
        {editingFile && (
          <div className={`flex flex-col rounded-xl overflow-hidden ${surface.panel}`}>
            <div className="flex items-center justify-between border-b border-zinc-900/[0.07] dark:border-white/[0.06] px-4 py-3">
              <span className="truncate font-mono text-xs font-medium text-zinc-900 dark:text-zinc-100">
                {editingFile.name}
              </span>
              <button
                onClick={() => setEditingFile(null)}
                aria-label="Close editor"
                className="rounded p-1 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/[0.07]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            {readingFile ? (
              <div className="flex min-h-[320px] items-center justify-center bg-[#09090b] text-zinc-400 text-xs">
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                {isId ? 'Membaca file dari VPS...' : 'Reading file from VPS...'}
              </div>
            ) : (
              <textarea
                value={editorText}
                onChange={(e) => setEditorText(e.target.value)}
                spellCheck={false}
                className="min-h-[320px] flex-1 resize-none bg-[#09090b] p-4 font-mono text-xs leading-relaxed text-zinc-100 focus:outline-none"
              />
            )}
            <div className="flex items-center justify-end gap-2 border-t border-zinc-900/[0.07] dark:border-white/[0.06] px-4 py-3">
              <button onClick={() => setEditingFile(null)} className={surface.btnSecondary}>
                {isId ? 'Tutup' : 'Close'}
              </button>
              <button
                disabled={savingFile || readingFile}
                onClick={async () => {
                  setSavingFile(true);
                  await saveSftpFile(activeServer.id, editingFile.path, editorText);
                  setSavingFile(false);
                }}
                className={surface.btnPrimary}
              >
                {savingFile ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                <span>{isId ? 'Simpan ke VPS' : 'Save to VPS'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Create Folder Modal */}
      {showMkdir && (
        <ModalPortal onClose={() => setShowMkdir(false)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newFolderName.trim()) return;
              await createSftpFolder(activeServer.id, cwd, newFolderName);
              setNewFolderName('');
              setShowMkdir(false);
            }}
            className={`w-full max-w-sm rounded-xl p-6 shadow-2xl space-y-4 r2-modal-enter ${surface.panel}`}
          >
            <div>
              <h3 className="text-base font-semibold text-zinc-950 dark:text-white">
                {isId ? 'Buat Folder Baru' : 'Create Folder'}
              </h3>
              <p className="mt-0.5 font-mono text-[11px] text-zinc-500">{cwd}</p>
            </div>
            <input
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="my-bot"
              className={`font-mono ${surface.input}`}
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowMkdir(false)} className={surface.btnSecondary}>
                {isId ? 'Batal' : 'Cancel'}
              </button>
              <button type="submit" className={surface.btnPrimary}>
                {isId ? 'Buat' : 'Create'}
              </button>
            </div>
          </form>
        </ModalPortal>
      )}

      {/* Chmod Modal */}
      {chmodTarget && (
        <ModalPortal onClose={() => setChmodTarget(null)}>
          <form onSubmit={submitChmod} className={`w-full max-w-sm rounded-xl p-6 shadow-2xl space-y-4 r2-modal-enter ${surface.panel}`}>
            <h3 className="text-base font-semibold text-zinc-950 dark:text-white">
              Permissions — {chmodTarget.name}
            </h3>
            {chmodErr && <p className="text-xs text-red-500">{chmodErr}</p>}
            <input
              value={chmodValue}
              onChange={(e) => setChmodValue(e.target.value)}
              placeholder="644"
              className={`font-mono ${surface.input}`}
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setChmodTarget(null)} className={surface.btnSecondary}>
                {isId ? 'Batal' : 'Cancel'}
              </button>
              <button type="submit" className={surface.btnPrimary}>
                {isId ? 'Terapkan' : 'Apply Mode'}
              </button>
            </div>
          </form>
        </ModalPortal>
      )}

      {/* Rename Modal */}
      {renameTarget && (
        <ModalPortal onClose={() => setRenameTarget(null)}>
          <form onSubmit={submitRename} className={`w-full max-w-sm rounded-xl p-6 shadow-2xl space-y-4 r2-modal-enter ${surface.panel}`}>
            <h3 className="text-base font-semibold text-zinc-950 dark:text-white">
              {isId ? 'Ganti Nama' : 'Rename Entry'}
            </h3>
            <input
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className={`font-mono ${surface.input}`}
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRenameTarget(null)} className={surface.btnSecondary}>
                {isId ? 'Batal' : 'Cancel'}
              </button>
              <button type="submit" className={surface.btnPrimary}>
                {isId ? 'Simpan' : 'Rename'}
              </button>
            </div>
          </form>
        </ModalPortal>
      )}
    </div>
  );
}

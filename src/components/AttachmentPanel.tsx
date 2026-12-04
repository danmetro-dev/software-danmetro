'use client';

import React, { useState } from 'react';
import { Paperclip, Upload, Trash2, FileText, Image as ImageIcon, ExternalLink } from 'lucide-react';
import { formatDateTimeBR } from '@/lib/utils';

export interface AttachmentItem {
  id: number;
  entity_type: string;
  entity_id: number;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  caption: string | null;
  uploaded_by: string;
  created_at: string;
}

interface AttachmentPanelProps {
  entityType: 'EQUIPMENT' | 'PROTOCOL' | 'OS' | 'STANDARD' | 'FNC';
  entityId: number;
  attachments: AttachmentItem[];
  onChanged: () => void | Promise<void>;
  compact?: boolean;
}

export function AttachmentPanel({
  entityType,
  entityId,
  attachments,
  onChanged,
  compact = false,
}: AttachmentPanelProps) {
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('entityType', entityType);
      fd.append('entityId', String(entityId));
      if (caption.trim()) fd.append('caption', caption.trim());

      const res = await fetch('/api/attachments', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Erro ao enviar anexo.');
      } else {
        setCaption('');
        await onChanged();
      }
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleDelete = async (attId: number) => {
    const res = await fetch(`/api/attachments/${attId}`, { method: 'DELETE' });
    if (res.ok) await onChanged();
  };

  return (
    <div className={compact ? 'space-y-2.5 text-xs' : 'bg-white rounded-xl border border-slate-200 p-4 space-y-3 text-xs'}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="font-bold text-slate-900 flex items-center gap-1.5">
          <Paperclip className="w-3.5 h-3.5 text-[#cf8415]" />
          Fotos & Anexos ({attachments.length})
        </div>
        <div className="flex items-center gap-2">
          <input
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Legenda opcional (ex.: Etiqueta / Avaria)"
            className="px-2.5 py-1 border border-slate-200 rounded-lg text-[11px] w-48 bg-white"
          />
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer text-[11px]">
            <Upload className="w-3.5 h-3.5 text-[#edb94f]" />
            {uploading ? 'Enviando...' : 'Anexar Foto / PDF'}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={handleUpload}
              disabled={uploading}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {error && (
        <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-medium">
          {error}
        </div>
      )}

      {attachments.length === 0 ? (
        <p className="text-slate-400 text-[11px]">Nenhum anexo registrado ainda (JPG, PNG, WEBP ou PDF até 8 MB).</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {attachments.map((att) => {
            const isImage = att.mime_type.startsWith('image/');
            return (
              <div
                key={att.id}
                className="flex items-center justify-between gap-2 p-2 rounded-lg border border-slate-200 bg-slate-50/70"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {isImage ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`/api/attachments/${att.id}`}
                      alt={att.file_name}
                      className="w-10 h-10 object-cover rounded border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded bg-white border border-slate-200 flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5 text-rose-600" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-800 truncate flex items-center gap-1">
                      {isImage && <ImageIcon className="w-3 h-3 text-slate-400 shrink-0" />}
                      <span className="truncate">{att.caption || att.file_name}</span>
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {att.uploaded_by} • {formatDateTimeBR(att.created_at)} ({Math.max(1, Math.round(att.size_bytes / 1024))} KB)
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <a
                    href={`/api/attachments/${att.id}`}
                    target="_blank"
                    rel="noreferrer"
                    title="Abrir anexo"
                    className="p-1.5 rounded hover:bg-slate-200/70 text-slate-600"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => handleDelete(att.id)}
                    title="Remover anexo"
                    className="p-1.5 rounded hover:bg-rose-100 text-rose-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

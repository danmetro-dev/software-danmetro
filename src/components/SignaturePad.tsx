'use client';

import React, { useRef, useState } from 'react';
import { Eraser, Check, PenTool } from 'lucide-react';

interface SignaturePadProps {
  title: string;
  defaultSignerName?: string;
  existingSignature?: string | null;
  existingSignedBy?: string | null;
  existingSignedAt?: string | null;
  onSave: (dataUrl: string, signerName: string) => Promise<void>;
}

export function SignaturePad({
  title,
  defaultSignerName = '',
  existingSignature,
  existingSignedBy,
  existingSignedAt,
  onSave,
}: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [drawing, setDrawing] = useState(false);
  const [hasStroke, setHasStroke] = useState(false);
  const [signerName, setSignerName] = useState(existingSignedBy || defaultSignerName);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(!existingSignature);

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d')!;
    const { x, y } = getCoords(e);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    setDrawing(true);
    setHasStroke(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d')!;
    const { x, y } = getCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    setDrawing(false);
  };

  const clear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasStroke(false);
  };

  const handleSave = async () => {
    if (!canvasRef.current || !hasStroke) return;
    setSaving(true);
    try {
      const dataUrl = canvasRef.current.toDataURL('image/png');
      await onSave(dataUrl, signerName.trim() || defaultSignerName || 'Assinante');
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <PenTool className="w-4 h-4 text-[#cf8415]" />
          <h4 className="text-sm font-semibold text-slate-900">{title}</h4>
        </div>
        {existingSignature && !editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="text-xs font-medium text-slate-500 hover:text-slate-800 underline"
          >
            Refazer assinatura
          </button>
        )}
      </div>

      {existingSignature && !editing ? (
        <div className="space-y-2">
          <div className="border border-slate-200 rounded-lg bg-slate-50/50 p-3 flex items-center justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={existingSignature} alt={title} className="max-h-28 object-contain" />
          </div>
          <div className="text-xs text-slate-600 flex items-center justify-between">
            <span>
              Assinado por: <strong className="text-slate-900">{existingSignedBy}</strong>
            </span>
            {existingSignedAt && (
              <span className="text-slate-400">
                {new Date(existingSignedAt).toLocaleString('pt-BR')}
              </span>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <input
            type="text"
            value={signerName}
            onChange={(e) => setSignerName(e.target.value)}
            placeholder="Nome completo do responsável"
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#cf8415]/30 focus:border-[#cf8415]"
          />
          <div className="border-2 border-dashed border-slate-300 rounded-lg bg-slate-50/60 overflow-hidden touch-none">
            <canvas
              ref={canvasRef}
              width={560}
              height={160}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              className="w-full h-36 cursor-crosshair block"
            />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-400">
              Assine usando o mouse ou o dedo (celular/tablet)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={clear}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg border border-slate-200"
              >
                <Eraser className="w-3.5 h-3.5" />
                Limpar
              </button>
              <button
                type="button"
                disabled={!hasStroke || saving}
                onClick={handleSave}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 rounded-lg"
              >
                <Check className="w-3.5 h-3.5 text-[#edb94f]" />
                {saving ? 'Salvando...' : 'Confirmar assinatura'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

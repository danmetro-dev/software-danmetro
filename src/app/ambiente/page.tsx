'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  Thermometer,
  Droplets,
  Gauge,
  Plus,
  Upload,
  CheckCircle2,
  AlertTriangle,
  X,
  Building2,
} from 'lucide-react';
import { SECTORS } from '@/lib/constants';
import { formatDateTimeBR } from '@/lib/utils';

export default function AmbientePage() {
  const [rooms, setRooms] = useState<Array<Record<string, unknown>>>([]);
  const [logs, setLogs] = useState<Array<Record<string, unknown>>>([]);
  const [standards, setStandards] = useState<Array<Record<string, unknown>>>([]);
  const [filterRoomId, setFilterRoomId] = useState('');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [csvModalOpen, setCsvModalOpen] = useState(false);

  const [logForm, setLogForm] = useState({
    room_id: '',
    shift: 'MANHA',
    recorded_at: new Date().toISOString().slice(0, 16),
    temp_c: '',
    temp_uncertainty: '0,2',
    humidity_pct: '',
    humidity_uncertainty: '3',
    pressure_hpa: '1013',
    thermohygrometer_tag: 'PAD-TER-01',
    barometer_tag: 'PAD-PRE-01',
    location_label: '',
    notes: '',
  });

  const [newRoom, setNewRoom] = useState({
    code: '',
    name: '',
    sector: 'Dimensional',
    temp_min: '18',
    temp_max: '22',
    humidity_min: '35',
    humidity_max: '65',
    pressure_min: '980',
    pressure_max: '1040',
    thermohygrometer_standard_id: '',
  });

  const [csvForm, setCsvForm] = useState({
    room_id: '',
    thermohygrometer_tag: 'PAD-TER-01',
    csv_text: '',
  });

  const showNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5000);
  };

  const load = useCallback(async () => {
    const sp = new URLSearchParams();
    if (filterRoomId) sp.set('roomId', filterRoomId);
    const res = await fetch(`/api/environment?${sp.toString()}`);
    if (!res.ok) return;
    const data = await res.json();
    setRooms(data.rooms || []);
    setLogs(data.logs || []);
    setStandards(data.standards || []);
    if (!logForm.room_id && data.rooms?.length > 0) {
      setLogForm((prev) => ({ ...prev, room_id: String(data.rooms[0].id) }));
      setCsvForm((prev) => ({ ...prev, room_id: String(data.rooms[0].id) }));
    }
  }, [filterRoomId, logForm.room_id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleLogSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/environment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...logForm,
        room_id: logForm.room_id ? Number(logForm.room_id) : null,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      showNotice('error', json.error || 'Erro ao registrar condições ambientais.');
      return;
    }
    setLogForm((prev) => ({
      ...prev,
      temp_c: '',
      humidity_pct: '',
      notes: '',
      recorded_at: new Date().toISOString().slice(0, 16),
    }));
    showNotice(
      json.withinLimits === 0 ? 'error' : 'success',
      json.withinLimits === 0
        ? `Registro salvo com ALERTA DE DESVIO AMBIENTAL (§6.3.3): ${json.alertNote}`
        : 'Condições ambientais registradas e disponíveis para herança automática na Folha de Coleta!'
    );
    load();
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/environment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'create_room', ...newRoom }),
    });
    const json = await res.json();
    if (!res.ok) {
      showNotice('error', json.error || 'Erro ao cadastrar sala.');
      return;
    }
    setRoomModalOpen(false);
    setNewRoom({
      code: '',
      name: '',
      sector: 'Dimensional',
      temp_min: '18',
      temp_max: '22',
      humidity_min: '35',
      humidity_max: '65',
      pressure_min: '980',
      pressure_max: '1040',
      thermohygrometer_standard_id: '',
    });
    showNotice('success', 'Sala monitorada cadastrada com sucesso (§6.3)!');
    load();
  };

  const handleImportCsv = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/environment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'import_csv',
        room_id: csvForm.room_id ? Number(csvForm.room_id) : null,
        thermohygrometer_tag: csvForm.thermohygrometer_tag,
        csv_text: csvForm.csv_text,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      showNotice('error', json.error || 'Erro ao importar CSV.');
      return;
    }
    setCsvModalOpen(false);
    setCsvForm((prev) => ({ ...prev, csv_text: '' }));
    showNotice(
      json.outOfLimits > 0 ? 'error' : 'success',
      `CSV importado: ${json.imported} leitura(s) gravadas (${json.outOfLimits} fora dos limites).`
    );
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Thermometer className="w-6 h-6 text-[#cf8415]" />
            Instalações & Condições Ambientais (ISO/IEC 17025 §6.3)
          </h1>
          <p className="text-sm text-slate-500">
            Monitoramento por sala e in loco (§6.3.5) com verificação automática de limites, importação de datalogger e preenchimento automático nas Folhas de Coleta.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setCsvModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-800"
          >
            <Upload className="w-3.5 h-3.5 text-[#cf8415]" />
            Importar CSV Datalogger
          </button>
          <button
            onClick={() => setRoomModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white"
          >
            <Plus className="w-4 h-4 text-[#edb94f]" />
            Nova Sala
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            notice.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          {notice.type === 'error' ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          )}
          {notice.text}
        </div>
      )}

      {/* Room Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {rooms.map((room) => {
          const ok = room.latest_within_limits === null || Number(room.latest_within_limits) === 1;
          return (
            <div
              key={String(room.id)}
              onClick={() => setFilterRoomId(filterRoomId === String(room.id) ? '' : String(room.id))}
              className={`p-4 rounded-xl border cursor-pointer transition-all bg-white ${
                filterRoomId === String(room.id)
                  ? 'border-[#cf8415] ring-1 ring-[#cf8415]'
                  : ok
                  ? 'border-slate-200 hover:border-slate-300'
                  : 'border-rose-300 bg-rose-50/30'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-900 text-[#edb94f]">
                    {String(room.code)}
                  </span>
                  <div className="font-bold text-sm text-slate-900 mt-1">{String(room.name)}</div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    ok
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-rose-50 text-rose-700 border-rose-200'
                  }`}
                >
                  {ok ? 'CONFORME' : 'FORA LIMITE'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-slate-100 text-xs">
                <div>
                  <div className="text-[10px] text-slate-400 flex items-center gap-0.5">
                    <Thermometer className="w-3 h-3" /> Temp.
                  </div>
                  <div className="font-bold text-slate-900">
                    {room.latest_temp_c != null ? `${room.latest_temp_c}°C` : '—'}
                  </div>
                  <div className="text-[9px] text-slate-400">
                    {String(room.temp_min)}–{String(room.temp_max)}°C
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400 flex items-center gap-0.5">
                    <Droplets className="w-3 h-3" /> UR
                  </div>
                  <div className="font-bold text-slate-900">
                    {room.latest_humidity_pct != null ? `${room.latest_humidity_pct}%` : '—'}
                  </div>
                  <div className="text-[9px] text-slate-400">
                    {String(room.humidity_min)}–{String(room.humidity_max)}%
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400 flex items-center gap-0.5">
                    <Gauge className="w-3 h-3" /> Press.
                  </div>
                  <div className="font-bold text-slate-900">
                    {room.latest_pressure_hpa != null ? `${room.latest_pressure_hpa}` : '—'}
                  </div>
                  <div className="text-[9px] text-slate-400">hPa</div>
                </div>
              </div>
              {Boolean(room.latest_recorded_at) && (
                <div className="text-[10px] text-slate-400 mt-2">
                  Última leitura: {formatDateTimeBR(String(room.latest_recorded_at))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Quick Turn Recording Bar */}
      <form
        onSubmit={handleLogSubmit}
        className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 text-xs"
      >
        <div className="font-bold text-slate-900 flex items-center gap-1.5">
          <Building2 className="w-4 h-4 text-[#cf8415]" />
          Lançamento Rápido por Turno ou In Loco (§6.3.3 / §6.3.5)
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
          <div className="col-span-2">
            <label className="block font-semibold text-slate-600 mb-1">Sala / Local</label>
            <select
              value={logForm.room_id}
              onChange={(e) => setLogForm({ ...logForm, room_id: e.target.value })}
              className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
            >
              {rooms.map((r) => (
                <option key={String(r.id)} value={String(r.id)}>
                  {String(r.code)} — {String(r.name)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Turno</label>
            <select
              value={logForm.shift}
              onChange={(e) => setLogForm({ ...logForm, shift: e.target.value })}
              className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="MANHA">Manhã</option>
              <option value="TARDE">Tarde</option>
              <option value="IN_LOCO">In Loco (§6.3.5)</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Temp. (°C)</label>
            <input
              required
              value={logForm.temp_c}
              onChange={(e) => setLogForm({ ...logForm, temp_c: e.target.value })}
              placeholder="Ex.: 21,4"
              className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Umidade (%UR)</label>
            <input
              value={logForm.humidity_pct}
              onChange={(e) => setLogForm({ ...logForm, humidity_pct: e.target.value })}
              placeholder="Ex.: 52"
              className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Pressão (hPa)</label>
            <input
              value={logForm.pressure_hpa}
              onChange={(e) => setLogForm({ ...logForm, pressure_hpa: e.target.value })}
              placeholder="1013"
              className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">THG Padrão</label>
            <input
              value={logForm.thermohygrometer_tag}
              onChange={(e) => setLogForm({ ...logForm, thermohygrometer_tag: e.target.value })}
              placeholder="PAD-TER-01"
              className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              className="w-full py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold"
            >
              Registrar
            </button>
          </div>
        </div>
      </form>

      {/* Environmental Logs Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-xs">
          <span className="font-bold text-slate-700">
            Histórico de Monitoramento Ambiental ({logs.length})
          </span>
          {filterRoomId && (
            <button
              onClick={() => setFilterRoomId('')}
              className="text-[#b06510] font-semibold hover:underline"
            >
              Limpar filtro de sala
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3">Data / Hora</th>
                <th className="px-4 py-3">Sala / Local</th>
                <th className="px-4 py-3">Turno</th>
                <th className="px-4 py-3">Temperatura (°C)</th>
                <th className="px-4 py-3">Umidade (%UR)</th>
                <th className="px-4 py-3">Pressão (hPa)</th>
                <th className="px-4 py-3">Padrão THG</th>
                <th className="px-4 py-3">Conformidade</th>
                <th className="px-4 py-3">Responsável</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l) => {
                const ok = Number(l.within_limits ?? 1) === 1;
                return (
                  <tr key={String(l.id)} className={ok ? 'hover:bg-slate-50/70' : 'bg-rose-50/50'}>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      {formatDateTimeBR(String(l.recorded_at))}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-slate-800">
                      {String(l.room_name || l.location_label || '—')}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">
                        {String(l.shift)}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono font-bold text-slate-900">
                      {l.temp_c != null ? `${l.temp_c} ± ${l.temp_uncertainty || '0,2'}` : '—'}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-800">
                      {l.humidity_pct != null ? `${l.humidity_pct} ± ${l.humidity_uncertainty || '3'}` : '—'}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-700">
                      {l.pressure_hpa != null ? String(l.pressure_hpa) : '—'}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-violet-700">
                      {String(l.thermohygrometer_tag || '—')}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                          ok
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-rose-100 text-rose-800 border-rose-300'
                        }`}
                      >
                        {ok ? 'CONFORME' : 'FORA LIMITE'}
                      </span>
                      {Boolean(l.alert_note) && (
                        <div className="text-[10px] text-rose-700 mt-0.5">{String(l.alert_note)}</div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{String(l.recorded_by)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Nova Sala */}
      {roomModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-lg shadow-2xl p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Cadastrar Sala Monitorada (§6.3)</h3>
              <button onClick={() => setRoomModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleCreateRoom} className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Código *</label>
                <input
                  required
                  value={newRoom.code}
                  onChange={(e) => setNewRoom({ ...newRoom, code: e.target.value })}
                  placeholder="LAB-MAS"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Setor</label>
                <select
                  value={newRoom.sector}
                  onChange={(e) => setNewRoom({ ...newRoom, sector: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {SECTORS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Nome da Sala *</label>
                <input
                  required
                  value={newRoom.name}
                  onChange={(e) => setNewRoom({ ...newRoom, name: e.target.value })}
                  placeholder="Ex.: Sala Climatizada de Massa"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Temp. Mín (°C)</label>
                <input
                  value={newRoom.temp_min}
                  onChange={(e) => setNewRoom({ ...newRoom, temp_min: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Temp. Máx (°C)</label>
                <input
                  value={newRoom.temp_max}
                  onChange={(e) => setNewRoom({ ...newRoom, temp_max: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">UR Mín (%)</label>
                <input
                  value={newRoom.humidity_min}
                  onChange={(e) => setNewRoom({ ...newRoom, humidity_min: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">UR Máx (%)</label>
                <input
                  value={newRoom.humidity_max}
                  onChange={(e) => setNewRoom({ ...newRoom, humidity_max: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Termohigrômetro Padrão Associado</label>
                <select
                  value={newRoom.thermohygrometer_standard_id}
                  onChange={(e) =>
                    setNewRoom({ ...newRoom, thermohygrometer_standard_id: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Nenhum vinculado</option>
                  {standards.map((s) => (
                    <option key={String(s.id)} value={String(s.id)}>
                      {String(s.tag)} — {String(s.name)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2 flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setRoomModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold"
                >
                  Cancelar
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold">
                  Salvar Sala
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Importar CSV Datalogger */}
      {csvModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-lg shadow-2xl p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Importar Leituras CSV de Datalogger</h3>
              <button onClick={() => setCsvModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleImportCsv} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Sala</label>
                  <select
                    value={csvForm.room_id}
                    onChange={(e) => setCsvForm({ ...csvForm, room_id: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {rooms.map((r) => (
                      <option key={String(r.id)} value={String(r.id)}>
                        {String(r.code)} — {String(r.name)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">TAG do Datalogger / THG</label>
                  <input
                    value={csvForm.thermohygrometer_tag}
                    onChange={(e) => setCsvForm({ ...csvForm, thermohygrometer_tag: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Cole as linhas CSV (`data_hora;temp_c;umidade_pct;pressao_hpa`)
                </label>
                <textarea
                  required
                  rows={6}
                  value={csvForm.csv_text}
                  onChange={(e) => setCsvForm({ ...csvForm, csv_text: e.target.value })}
                  placeholder={'2026-12-04 08:30;20,5;51;1013\n2026-12-04 12:00;21,1;49;1012\n2026-12-04 16:00;21,3;50;1011'}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono text-[11px]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCsvModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold"
                >
                  Cancelar
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold">
                  Importar Leituras
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

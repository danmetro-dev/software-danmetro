'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Calculator,
  Save,
  Award,
  Plus,
  Trash2,
  Thermometer,
  History,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Sliders,
  FileText,
  UserCheck,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  DANMETRO_REAL_TEMPLATES,
  DECISION_RULES,
  READING_TYPES,
} from '@/lib/constants';
import {
  calculateGumPoint,
  calculateBalanceExtraTests,
  calculatePressureExtraTests,
  parsePtNumber,
  formatPtNum,
  type DecisionRuleCode,
} from '@/lib/gum';
import { formatDateTimeBR } from '@/lib/utils';

interface EditablePoint {
  id: string;
  label: string;
  unit: string;
  nominal: string;
  l1: string;
  l2: string;
  l3: string;
  after1: string;
  after2: string;
  after3: string;
  ema: string;
  std_correction: string;
}

const VERDICT_BADGES: Record<string, string> = {
  CONFORME: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  NAO_CONFORME: 'bg-rose-50 text-rose-700 border-rose-200',
  INDETERMINADO: 'bg-amber-50 text-amber-800 border-amber-300',
  SEM_DECLARACAO: 'bg-slate-100 text-slate-500 border-slate-200',
};

export default function FolhaColetaPage() {
  const params = useParams();
  const router = useRouter();
  const osId = String(params.id);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [order, setOrder] = useState<Record<string, unknown> | null>(null);
  const [worksheetId, setWorksheetId] = useState<number | null>(null);
  const [worksheetVersion, setWorksheetVersion] = useState(1);
  const [linkedCertId, setLinkedCertId] = useState<number | null>(null);
  const [standardsUsed, setStandardsUsed] = useState<Array<Record<string, unknown>>>([]);
  const [latestEnvLogs, setLatestEnvLogs] = useState<Array<Record<string, unknown>>>([]);
  const [revisions, setRevisions] = useState<Array<Record<string, unknown>>>([]);
  const [activeProcedure, setActiveProcedure] = useState<Record<string, unknown> | null>(null);
  const [executorAuthorization, setExecutorAuthorization] = useState<{
    authorized: boolean;
    reason?: string;
    authorization?: Record<string, unknown>;
  } | null>(null);
  const [showProcDrawer, setShowProcDrawer] = useState(false);

  // Worksheet Form Fields
  const [meta, setMeta] = useState({
    template_code: 'DM-GERAL',
    procedure_code: 'PTD-001',
    procedure_description: '',
    execution_location: 'Laboratório DANMETRO',
    calibration_date: new Date().toISOString().slice(0, 10),
    start_time: '',
    end_time: '',
    ambient_temp: '',
    ambient_humidity: '',
    ambient_pressure: '',
    reading_type: 'Digital' as 'Digital' | 'Analógico',
    resolution: '0.01',
    decimal_places: '2',
    std_uncertainty_U: '0.01',
    std_k: '2',
    other_u_b: '0',
    decision_rule: 'NAO_APLICAVEL' as DecisionRuleCode,
    adjustment_performed: false,
    executor_name: '',
    observations: '',
    change_reason: '',
  });

  const [prelim, setPrelim] = useState({
    visual_ok: true,
    stabilization_done: true,
    leveling_needed: false,
  });

  const [points, setPoints] = useState<EditablePoint[]>([]);

  // Extra Tests: Balance (FCA.021 / CCD92) & Pressure (DM-GERAL)
  const [balanceTest, setBalanceTest] = useState({
    eccentricity_load: '',
    pos1: '',
    pos2: '',
    pos3: '',
    pos4: '',
    pos5: '',
    repeatability_load: '',
    r1: '',
    r2: '',
    r3: '',
    r4: '',
    r5: '',
  });

  const [pressureTest, setPressureTest] = useState({
    enabled: false,
    full_scale: '',
    cycles: [
      { nominal: '0', up1: '', down1: '', up2: '', down2: '' },
      { nominal: '50', up1: '', down1: '', up2: '', down2: '' },
      { nominal: '100', up1: '', down1: '', up2: '', down2: '' },
    ],
  });

  const showNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5000);
  };

  const hydrateFromWorksheet = useCallback(
    (ws: Record<string, unknown>, stds: Array<Record<string, unknown>>) => {
      setWorksheetId(Number(ws.id));
      setWorksheetVersion(Number(ws.version || 1));
      setLinkedCertId(ws.certificate_id ? Number(ws.certificate_id) : null);

      const primaryStd = stds[0];
      const stdUMatch = String(primaryStd?.expanded_uncertainty || '').match(/\d+(?:[.,]\d+)?/);
      const defaultStdU = stdUMatch ? stdUMatch[0].replace(',', '.') : '0.01';
      const defaultStdK = String(primaryStd?.coverage_factor_k || '2').replace(',', '.');

      setMeta({
        template_code: String(ws.template_code || 'DM-GERAL'),
        procedure_code: String(ws.procedure_code || 'PTD-001'),
        procedure_description: String(ws.procedure_description || ''),
        execution_location: String(ws.execution_location || 'Laboratório DANMETRO'),
        calibration_date: String(ws.calibration_date || new Date().toISOString().slice(0, 10)),
        start_time: String(ws.start_time || ''),
        end_time: String(ws.end_time || ''),
        ambient_temp: String(ws.ambient_temp || ''),
        ambient_humidity: String(ws.ambient_humidity || ''),
        ambient_pressure: String(ws.ambient_pressure || ''),
        reading_type: String(ws.reading_type || 'Digital') === 'Analógico' ? 'Analógico' : 'Digital',
        resolution: String(ws.resolution ?? '0.01'),
        decimal_places: String(ws.decimal_places ?? '2'),
        std_uncertainty_U: defaultStdU,
        std_k: defaultStdK,
        other_u_b: '0',
        decision_rule: String(ws.decision_rule || 'NAO_APLICAVEL') as DecisionRuleCode,
        adjustment_performed: Number(ws.adjustment_performed || 0) === 1,
        executor_name: String(ws.executor_name || ''),
        observations: String(ws.observations || ''),
        change_reason: '',
      });

      try {
        const p = JSON.parse(String(ws.preliminary_checks_json || '{}'));
        setPrelim({
          visual_ok: p.visual_ok ?? true,
          stabilization_done: p.stabilization_done ?? true,
          leveling_needed: p.leveling_needed ?? false,
        });
      } catch {
        // ignore
      }

      try {
        const pts = JSON.parse(String(ws.points_json || '[]')) as Array<Record<string, unknown>>;
        setPoints(
          pts.map((pt, idx) => {
            const rb = Array.isArray(pt.readings_before) ? pt.readings_before : [];
            const ra = Array.isArray(pt.readings_after) ? pt.readings_after : [];
            return {
              id: String(pt.id || `P${idx + 1}`),
              label: String(pt.label || `P${idx + 1}`),
              unit: String(pt.unit || ''),
              nominal: pt.nominal != null ? String(pt.nominal) : '0',
              l1: rb[0] != null ? String(rb[0]) : '',
              l2: rb[1] != null ? String(rb[1]) : '',
              l3: rb[2] != null ? String(rb[2]) : '',
              after1: ra[0] != null ? String(ra[0]) : '',
              after2: ra[1] != null ? String(ra[1]) : '',
              after3: ra[2] != null ? String(ra[2]) : '',
              ema: pt.ema != null ? String(pt.ema) : '',
              std_correction: '0',
            };
          })
        );
      } catch {
        setPoints([]);
      }

      try {
        const ex = JSON.parse(String(ws.extra_tests_json || '{}'));
        if (ex.balance) {
          const b = ex.balance;
          const pos = Array.isArray(b.eccentricity_positions) ? b.eccentricity_positions : [];
          const rep = Array.isArray(b.repeatability_readings) ? b.repeatability_readings : [];
          setBalanceTest({
            eccentricity_load: b.eccentricity_load != null ? String(b.eccentricity_load) : '',
            pos1: pos[0]?.value != null ? String(pos[0].value) : '',
            pos2: pos[1]?.value != null ? String(pos[1].value) : '',
            pos3: pos[2]?.value != null ? String(pos[2].value) : '',
            pos4: pos[3]?.value != null ? String(pos[3].value) : '',
            pos5: pos[4]?.value != null ? String(pos[4].value) : '',
            repeatability_load: b.repeatability_load != null ? String(b.repeatability_load) : '',
            r1: rep[0] != null ? String(rep[0]) : '',
            r2: rep[1] != null ? String(rep[1]) : '',
            r3: rep[2] != null ? String(rep[2]) : '',
            r4: rep[3] != null ? String(rep[3]) : '',
            r5: rep[4] != null ? String(rep[4]) : '',
          });
        }
        if (ex.pressure && Array.isArray(ex.pressure.cycles) && ex.pressure.cycles.length > 0) {
          setPressureTest({
            enabled: true,
            full_scale: ex.pressure.full_scale != null ? String(ex.pressure.full_scale) : '',
            cycles: ex.pressure.cycles.map((c: Record<string, unknown>) => ({
              nominal: String(c.nominal ?? ''),
              up1: c.up1 != null ? String(c.up1) : '',
              down1: c.down1 != null ? String(c.down1) : '',
              up2: c.up2 != null ? String(c.up2) : '',
              down2: c.down2 != null ? String(c.down2) : '',
            })),
          });
        }
      } catch {
        // ignore
      }
    },
    []
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/worksheets?serviceOrderId=${osId}`);
      if (!res.ok) return;
      const data = await res.json();
      setOrder(data.order);
      setStandardsUsed(data.standardsUsed || []);
      setLatestEnvLogs(data.latestEnvLogs || []);
      setRevisions(data.revisions || []);
      setActiveProcedure(data.activeProcedure || null);
      setExecutorAuthorization(data.executorAuthorization || null);

      if (data.worksheet) {
        hydrateFromWorksheet(data.worksheet, data.standardsUsed || []);
      } else {
        // Auto-initialize worksheet on first open!
        const createRes = await fetch('/api/worksheets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ service_order_id: Number(osId) }),
        });
        if (createRes.ok) {
          const created = await createRes.json();
          hydrateFromWorksheet(created.worksheet, data.standardsUsed || []);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [osId, hydrateFromWorksheet]);

  useEffect(() => {
    load();
  }, [load]);

  // Live GUM calculations in browser (mirrors server-side src/lib/gum.ts 1:1)
  const gumInputs = useMemo(() => {
    const res = parsePtNumber(meta.resolution) ?? 0.01;
    const dec = Math.max(0, Math.min(6, Number(meta.decimal_places || 2)));
    const stdU = parsePtNumber(meta.std_uncertainty_U) ?? 0;
    const stdK = parsePtNumber(meta.std_k) ?? 2;
    const otherUb = parsePtNumber(meta.other_u_b) ?? 0;

    return points.map((pt) => {
      const rb = [pt.l1, pt.l2, pt.l3]
        .map((v) => parsePtNumber(v))
        .filter((v): v is number => v !== null);
      const ra = meta.adjustment_performed
        ? [pt.after1, pt.after2, pt.after3]
            .map((v) => parsePtNumber(v))
            .filter((v): v is number => v !== null)
        : [];
      return {
        id: pt.id,
        label: pt.label,
        unit: pt.unit || String(order?.equipment_unit || ''),
        nominal: parsePtNumber(pt.nominal) ?? 0,
        readings_before: rb,
        readings_after: ra,
        resolution: res,
        reading_type: meta.reading_type,
        std_uncertainty_U: stdU,
        std_k: stdK,
        std_correction: parsePtNumber(pt.std_correction) ?? 0,
        other_u_b: otherUb,
        ema: parsePtNumber(pt.ema),
        decision_rule: meta.decision_rule,
        decimal_places: dec,
      };
    });
  }, [points, meta, order]);

  const gumResults = useMemo(
    () => gumInputs.map((inp, idx) => calculateGumPoint(inp, idx)),
    [gumInputs]
  );

  const liveBalanceSummary = useMemo(() => {
    if (meta.template_code !== 'CCD92') return null;
    return calculateBalanceExtraTests({
      eccentricity_load: parsePtNumber(balanceTest.eccentricity_load),
      eccentricity_positions: [
        { pos: '1 (Centro)', value: parsePtNumber(balanceTest.pos1) },
        { pos: '2 (Fr. Esq.)', value: parsePtNumber(balanceTest.pos2) },
        { pos: '3 (Tr. Esq.)', value: parsePtNumber(balanceTest.pos3) },
        { pos: '4 (Tr. Dir.)', value: parsePtNumber(balanceTest.pos4) },
        { pos: '5 (Fr. Dir.)', value: parsePtNumber(balanceTest.pos5) },
      ],
      repeatability_load: parsePtNumber(balanceTest.repeatability_load),
      repeatability_readings: [
        balanceTest.r1,
        balanceTest.r2,
        balanceTest.r3,
        balanceTest.r4,
        balanceTest.r5,
      ]
        .map((v) => parsePtNumber(v))
        .filter((v): v is number => v !== null),
    });
  }, [meta.template_code, balanceTest]);

  const livePressureSummary = useMemo(() => {
    if (!pressureTest.enabled) return null;
    return calculatePressureExtraTests({
      full_scale: parsePtNumber(pressureTest.full_scale),
      cycles: pressureTest.cycles.map((c) => ({
        nominal: parsePtNumber(c.nominal) ?? 0,
        up1: parsePtNumber(c.up1),
        down1: parsePtNumber(c.down1),
        up2: parsePtNumber(c.up2),
        down2: parsePtNumber(c.down2),
      })),
    });
  }, [pressureTest]);

  const applyEnvLog = (logId: string) => {
    const found = latestEnvLogs.find((l) => String(l.id) === logId);
    if (!found) return;
    setMeta((prev) => ({
      ...prev,
      ambient_temp:
        found.temp_c != null
          ? `${String(found.temp_c).replace('.', ',')} ± ${found.temp_uncertainty || '0,2'} ; k= 2,00`
          : prev.ambient_temp,
      ambient_humidity:
        found.humidity_pct != null
          ? `${String(found.humidity_pct).replace('.', ',')} ± ${found.humidity_uncertainty || '3'} ; k= 2,00`
          : prev.ambient_humidity,
      ambient_pressure: found.pressure_hpa != null ? `${found.pressure_hpa} hPa` : prev.ambient_pressure,
    }));
  };

  const addPoint = () => {
    const nextIdx = points.length + 1;
    setPoints([
      ...points,
      {
        id: `P${nextIdx}`,
        label: `P${nextIdx}`,
        unit: points[0]?.unit || String(order?.equipment_unit || ''),
        nominal: '',
        l1: '',
        l2: '',
        l3: '',
        after1: '',
        after2: '',
        after3: '',
        ema: points[0]?.ema || '',
        std_correction: '0',
      },
    ]);
  };

  const updatePoint = (index: number, key: keyof EditablePoint, value: string) => {
    setPoints((prev) => prev.map((pt, i) => (i === index ? { ...pt, [key]: value } : pt)));
  };

  const removePoint = (index: number) => {
    setPoints((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSave = async (generateCert = false) => {
    if (!worksheetId) return;
    setSaving(true);
    try {
      const extraPayload: Record<string, unknown> = {};
      if (liveBalanceSummary) extraPayload.balance = liveBalanceSummary;
      if (livePressureSummary) extraPayload.pressure = livePressureSummary;

      const res = await fetch(`/api/worksheets/${worksheetId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: generateCert ? 'generate_certificate' : 'save',
          ...meta,
          resolution: parsePtNumber(meta.resolution) ?? 0.01,
          decimal_places: Number(meta.decimal_places || 2),
          preliminary_checks: prelim,
          points: gumInputs,
          extra_tests: extraPayload,
          change_reason:
            meta.change_reason.trim() ||
            (generateCert ? 'Consolidação da coleta para geração do Certificado' : 'Atualização de leituras'),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showNotice('error', json.error || 'Erro ao salvar Folha de Coleta.');
        return;
      }

      setWorksheetVersion(Number(json.worksheet?.version || worksheetVersion + 1));
      setRevisions(json.revisions || []);
      setMeta((prev) => ({ ...prev, change_reason: '' }));

      if (generateCert && json.certificate?.id) {
        router.push(`/certificados/${json.certificate.id}`);
      } else {
        showNotice(
          'success',
          `Folha salva (v${json.worksheet?.version}) com memória GUM validada e snapshot anterior preservado (§7.5.2)!`
        );
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading || !order) {
    return <div className="p-8 text-sm text-slate-500">Carregando Folha de Coleta Digital...</div>;
  }

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href={`/ordens-servico/${osId}`}
            className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50"
          >
            <ArrowLeft className="w-4 h-4 text-slate-600" />
          </Link>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <Calculator className="w-5 h-5 text-[#cf8415]" />
                Folha de Coleta Digital & Motor GUM — {String(order.number)}
              </h1>
              <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-slate-900 text-[#edb94f]">
                v{worksheetVersion} (§7.5.2)
              </span>
            </div>
            <p className="text-xs text-slate-500">
              {String(order.customer_trade_name || order.customer_name)} •{' '}
              <strong>{String(order.equipment_name || order.sector)}</strong>
              {order.equipment_tag ? ` (TAG ${order.equipment_tag})` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {linkedCertId && (
            <Link
              href={`/certificados/${linkedCertId}`}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-white border border-slate-300 hover:bg-slate-50 text-slate-800"
            >
              <Award className="w-3.5 h-3.5 text-[#cf8415]" />
              Abrir Certificado
            </Link>
          )}
          <button
            type="button"
            onClick={() => handleSave(false)}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white"
          >
            <Save className="w-3.5 h-3.5 text-[#edb94f]" />
            {saving ? 'Salvando...' : 'Salvar Coleta'}
          </button>
          <button
            type="button"
            onClick={() => handleSave(true)}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#cf8415] hover:bg-[#b06510] text-white shadow-xs"
          >
            <Award className="w-4 h-4" />
            Salvar & Gerar Certificado (1 Clique)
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

      {/* Compact ISO 17025 Bench Bar: Procedimento Vigente (§8.3.2 d) & Competência do Executor (§6.2.6) */}
      {(activeProcedure || executorAuthorization) && (
        <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {activeProcedure && (
                <div
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold ${
                    activeProcedure.status === 'OBSOLETO'
                      ? 'bg-rose-50 border-rose-300 text-rose-800'
                      : 'bg-sky-50 border-sky-200 text-sky-900'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {String(activeProcedure.code)} Rev.{String(activeProcedure.revision).padStart(2, '0')} (
                    {String(activeProcedure.status)}) — {String(activeProcedure.title)}
                  </span>
                </div>
              )}
              {executorAuthorization && (
                <div
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold ${
                    executorAuthorization.authorized
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-amber-50 border-amber-300 text-amber-900'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {executorAuthorization.authorized
                      ? `Executor autorizado (§6.2.6): ${meta.executor_name || String(order.technician_name || '—')}`
                      : executorAuthorization.reason || 'Verificar autorização na Matriz §6.2'}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              {activeProcedure &&
                activeProcedure.status === 'VIGENTE' &&
                meta.procedure_code !== String(activeProcedure.code) && (
                  <button
                    type="button"
                    onClick={() =>
                      setMeta((prev) => ({
                        ...prev,
                        procedure_code: String(activeProcedure.code),
                        procedure_description: `Calibração realizada conforme ${activeProcedure.code} Rev.${String(activeProcedure.revision).padStart(2, '0')} — ${activeProcedure.title}.`,
                      }))
                    }
                    className="px-2.5 py-1 rounded-lg bg-[#fdf8eb] border border-[#f4d68c] text-[#8c4911] font-semibold hover:bg-[#faecc7]"
                  >
                    Aplicar {String(activeProcedure.code)} na folha
                  </button>
                )}
              {Boolean(activeProcedure?.content_body) && (
                <button
                  type="button"
                  onClick={() => setShowProcDrawer((prev) => !prev)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold"
                >
                  {showProcDrawer ? (
                    <>
                      Ocultar PTD <ChevronUp className="w-3.5 h-3.5" />
                    </>
                  ) : (
                    <>
                      Consultar PTD na Bancada (§8.3.2 d) <ChevronDown className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              )}
              <Link
                href="/documentos"
                className="text-[11px] font-semibold text-slate-600 hover:text-[#cf8415] underline underline-offset-2"
              >
                Lista Mestra
              </Link>
            </div>
          </div>

          {showProcDrawer && Boolean(activeProcedure?.content_body) && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700 whitespace-pre-line max-h-52 overflow-y-auto">
              {activeProcedure?.status === 'OBSOLETO' && (
                <div className="mb-2 px-2.5 py-1.5 rounded bg-rose-100 border border-rose-300 text-rose-900 font-bold">
                  DOCUMENTO OBSOLETO — PROIBIDO PARA USO EM CALIBRAÇÃO (§8.3.2 e)
                </div>
              )}
              {String(activeProcedure?.content_body)}
            </div>
          )}
        </div>
      )}

      {/* Top Configuration Grid: Method, Ambient (§6.3), Standards & GUM Params (§7.6) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
        {/* Card 1: Modelo, Procedimento & Preliminares */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
          <div className="font-bold text-slate-900 flex items-center gap-1.5">
            <Sliders className="w-4 h-4 text-[#cf8415]" />
            Modelo, Procedimento & Preliminares (FCA)
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Modelo Oficial Danmetro</label>
            <select
              value={meta.template_code}
              onChange={(e) => setMeta({ ...meta, template_code: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
            >
              {DANMETRO_REAL_TEMPLATES.map((t) => (
                <option key={t.code} value={t.code}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Procedimento (PTD)</label>
              <input
                value={meta.procedure_code}
                onChange={(e) => setMeta({ ...meta, procedure_code: e.target.value })}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Data Calibração</label>
              <input
                type="date"
                value={meta.calibration_date}
                onChange={(e) => setMeta({ ...meta, calibration_date: e.target.value })}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Hora Início</label>
              <input
                type="time"
                value={meta.start_time}
                onChange={(e) => setMeta({ ...meta, start_time: e.target.value })}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Hora Término</label>
              <input
                type="time"
                value={meta.end_time}
                onChange={(e) => setMeta({ ...meta, end_time: e.target.value })}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div className="pt-1.5 border-t border-slate-100 space-y-1">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={prelim.visual_ok}
                onChange={(e) => setPrelim({ ...prelim, visual_ok: e.target.checked })}
              />
              Inspeção preliminar: apto para calibração
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={prelim.stabilization_done}
                onChange={(e) => setPrelim({ ...prelim, stabilization_done: e.target.checked })}
              />
              Tempo de estabilização térmica cumprido
            </label>
            <label className="flex items-center gap-2 cursor-pointer font-semibold text-amber-800">
              <input
                type="checkbox"
                checked={meta.adjustment_performed}
                onChange={(e) => setMeta({ ...meta, adjustment_performed: e.target.checked })}
              />
              Houve ajuste — coletar Antes e Depois (§7.8.4.1 d)
            </label>
          </div>
        </div>

        {/* Card 2: Condições Ambientais (§6.3) */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
          <div className="font-bold text-slate-900 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Thermometer className="w-4 h-4 text-[#cf8415]" />
              Condições Ambientais (§6.3)
            </span>
            <Link href="/ambiente" className="text-[11px] text-[#b06510] hover:underline">
              Ver salas →
            </Link>
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">
              Importar leitura registrada do turno
            </label>
            <select
              onChange={(e) => applyEnvLog(e.target.value)}
              defaultValue=""
              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-amber-50/40"
            >
              <option value="">Selecionar leitura §6.3...</option>
              {latestEnvLogs.map((l) => (
                <option key={String(l.id)} value={String(l.id)}>
                  {String(l.room_code || l.shift)} • {String(l.temp_c ?? '—')}°C /{' '}
                  {String(l.humidity_pct ?? '—')}%UR ({formatDateTimeBR(String(l.recorded_at))})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Temperatura (°C)</label>
            <input
              value={meta.ambient_temp}
              onChange={(e) => setMeta({ ...meta, ambient_temp: e.target.value })}
              placeholder="Ex.: 21,4 ± 0,2 ; k= 2,00"
              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Umidade (%UR)</label>
              <input
                value={meta.ambient_humidity}
                onChange={(e) => setMeta({ ...meta, ambient_humidity: e.target.value })}
                placeholder="Ex.: 52 ± 3 ; k= 2,00"
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Pressão (hPa)</label>
              <input
                value={meta.ambient_pressure}
                onChange={(e) => setMeta({ ...meta, ambient_pressure: e.target.value })}
                placeholder="1013 hPa"
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Local da Calibração</label>
            <input
              value={meta.execution_location}
              onChange={(e) => setMeta({ ...meta, execution_location: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
            />
          </div>
        </div>

        {/* Card 3: Parâmetros do Motor GUM (§7.6) & Padrões RBC */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
          <div className="font-bold text-slate-900 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#cf8415]" />
            Parâmetros GUM (§7.6) & Padrões RBC ({standardsUsed.length})
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Indicação</label>
              <select
                value={meta.reading_type}
                onChange={(e) =>
                  setMeta({ ...meta, reading_type: e.target.value as 'Digital' | 'Analógico' })
                }
                className="w-full px-2 py-1.5 border border-slate-200 rounded-lg bg-white"
              >
                {READING_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Resolução</label>
              <input
                value={meta.resolution}
                onChange={(e) => setMeta({ ...meta, resolution: e.target.value })}
                className="w-full px-2 py-1.5 border border-slate-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Casas Dec.</label>
              <input
                type="number"
                min={0}
                max={6}
                value={meta.decimal_places}
                onChange={(e) => setMeta({ ...meta, decimal_places: e.target.value })}
                className="w-full px-2 py-1.5 border border-slate-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">U Padrão</label>
              <input
                value={meta.std_uncertainty_U}
                onChange={(e) => setMeta({ ...meta, std_uncertainty_U: e.target.value })}
                className="w-full px-2 py-1.5 border border-slate-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">k Padrão</label>
              <input
                value={meta.std_k}
                onChange={(e) => setMeta({ ...meta, std_k: e.target.value })}
                className="w-full px-2 py-1.5 border border-slate-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">u Outros (B)</label>
              <input
                value={meta.other_u_b}
                onChange={(e) => setMeta({ ...meta, other_u_b: e.target.value })}
                className="w-full px-2 py-1.5 border border-slate-200 rounded-lg font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Regra de Decisão (§7.1.3 / §7.8.6)</label>
            <select
              value={meta.decision_rule}
              onChange={(e) => setMeta({ ...meta, decision_rule: e.target.value as DecisionRuleCode })}
              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
            >
              {DECISION_RULES.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
          <div className="pt-1 flex flex-wrap gap-1">
            {standardsUsed.length === 0 ? (
              <Link
                href={`/ordens-servico/${osId}`}
                className="text-[11px] text-rose-700 font-semibold hover:underline"
              >
                ⚠ Nenhum padrão vinculado à O.S. — clique para vincular
              </Link>
            ) : (
              standardsUsed.map((s) => (
                <span
                  key={String(s.id)}
                  className="px-2 py-0.5 rounded bg-violet-50 border border-violet-200 text-violet-800 text-[10px] font-semibold"
                >
                  {String(s.tag)} ({String(s.certificate_number || 'RBC')})
                </span>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Main Digital Data Collection & Live GUM Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
        <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between flex-wrap gap-2">
          <div className="text-xs font-bold flex items-center gap-2">
            <Calculator className="w-4 h-4 text-[#edb94f]" />
            Grade de Leituras & Memória de Cálculo ISO GUM (95,45%)
          </div>
          <button
            type="button"
            onClick={addPoint}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold"
          >
            <Plus className="w-3.5 h-3.5 text-[#edb94f]" /> Adicionar Ponto
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[11px] border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10px]">
              <tr>
                <th className="px-2.5 py-2">Ponto</th>
                <th className="px-2 py-2">SMP / VN (Ref.)</th>
                <th className="px-2 py-2">Unid.</th>
                <th className="px-2 py-2">L1</th>
                <th className="px-2 py-2">L2</th>
                <th className="px-2 py-2">L3</th>
                {meta.adjustment_performed && (
                  <>
                    <th className="px-2 py-2 bg-amber-50">Pós L1</th>
                    <th className="px-2 py-2 bg-amber-50">Pós L2</th>
                    <th className="px-2 py-2 bg-amber-50">Pós L3</th>
                  </>
                )}
                <th className="px-2 py-2">EMA (±)</th>
                <th className="px-2 py-2 bg-slate-100 text-right">Média SMC</th>
                <th className="px-2 py-2 bg-slate-100 text-right">Erro (E)</th>
                <th className="px-2 py-2 bg-slate-100 text-right">uA / uc</th>
                <th className="px-2 py-2 bg-slate-100 text-right">k (νeff)</th>
                <th className="px-2 py-2 bg-[#fdf8eb] text-right font-bold text-[#8c4911]">U (95%)</th>
                <th className="px-2 py-2 bg-slate-100 text-center">Conformidade</th>
                <th className="px-1 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {points.map((pt, idx) => {
                const res = gumResults[idx];
                const dec = res?.decimal_places ?? 2;
                const activeVerdict = res?.conformity_after || res?.conformity_before || 'SEM_DECLARACAO';
                return (
                  <tr key={pt.id + idx} className="hover:bg-slate-50/50">
                    <td className="px-2.5 py-1.5 font-bold text-slate-700">{pt.label}</td>
                    <td className="px-1.5 py-1.5">
                      <input
                        value={pt.nominal}
                        onChange={(e) => updatePoint(idx, 'nominal', e.target.value)}
                        className="w-20 px-2 py-1 border border-slate-200 rounded font-mono"
                      />
                    </td>
                    <td className="px-1.5 py-1.5">
                      <input
                        value={pt.unit}
                        onChange={(e) => updatePoint(idx, 'unit', e.target.value)}
                        className="w-14 px-1.5 py-1 border border-slate-200 rounded"
                      />
                    </td>
                    <td className="px-1 py-1.5">
                      <input
                        value={pt.l1}
                        onChange={(e) => updatePoint(idx, 'l1', e.target.value)}
                        placeholder="L1"
                        className="w-16 px-1.5 py-1 border border-slate-200 rounded font-mono bg-white"
                      />
                    </td>
                    <td className="px-1 py-1.5">
                      <input
                        value={pt.l2}
                        onChange={(e) => updatePoint(idx, 'l2', e.target.value)}
                        placeholder="L2"
                        className="w-16 px-1.5 py-1 border border-slate-200 rounded font-mono bg-white"
                      />
                    </td>
                    <td className="px-1 py-1.5">
                      <input
                        value={pt.l3}
                        onChange={(e) => updatePoint(idx, 'l3', e.target.value)}
                        placeholder="L3"
                        className="w-16 px-1.5 py-1 border border-slate-200 rounded font-mono bg-white"
                      />
                    </td>
                    {meta.adjustment_performed && (
                      <>
                        <td className="px-1 py-1.5 bg-amber-50/40">
                          <input
                            value={pt.after1}
                            onChange={(e) => updatePoint(idx, 'after1', e.target.value)}
                            placeholder="P1"
                            className="w-16 px-1.5 py-1 border border-amber-200 rounded font-mono bg-white"
                          />
                        </td>
                        <td className="px-1 py-1.5 bg-amber-50/40">
                          <input
                            value={pt.after2}
                            onChange={(e) => updatePoint(idx, 'after2', e.target.value)}
                            placeholder="P2"
                            className="w-16 px-1.5 py-1 border border-amber-200 rounded font-mono bg-white"
                          />
                        </td>
                        <td className="px-1 py-1.5 bg-amber-50/40">
                          <input
                            value={pt.after3}
                            onChange={(e) => updatePoint(idx, 'after3', e.target.value)}
                            placeholder="P3"
                            className="w-16 px-1.5 py-1 border border-amber-200 rounded font-mono bg-white"
                          />
                        </td>
                      </>
                    )}
                    <td className="px-1 py-1.5">
                      <input
                        value={pt.ema}
                        onChange={(e) => updatePoint(idx, 'ema', e.target.value)}
                        placeholder="±EMA"
                        className="w-16 px-1.5 py-1 border border-slate-200 rounded font-mono"
                      />
                    </td>
                    <td className="px-2 py-1.5 bg-slate-50/80 text-right font-mono font-semibold text-slate-900">
                      {formatPtNum(res?.mean_before, dec)}
                      {meta.adjustment_performed && res?.mean_after !== null && (
                        <div className="text-[9px] text-amber-800">Pós: {formatPtNum(res.mean_after, dec)}</div>
                      )}
                    </td>
                    <td className="px-2 py-1.5 bg-slate-50/80 text-right font-mono font-bold text-slate-900">
                      {formatPtNum(res?.error_before, dec)}
                      {meta.adjustment_performed && res?.error_after !== null && (
                        <div className="text-[9px] text-emerald-700">Pós: {formatPtNum(res.error_after, dec)}</div>
                      )}
                    </td>
                    <td className="px-2 py-1.5 bg-slate-50/80 text-right font-mono text-[10px] text-slate-500">
                      <div>{formatPtNum(res?.u_a, 4)}</div>
                      <div className="text-slate-700 font-semibold">{formatPtNum(res?.u_c, 4)}</div>
                    </td>
                    <td className="px-2 py-1.5 bg-slate-50/80 text-right font-mono text-slate-700">
                      {formatPtNum(res?.k, 2)}
                      <div className="text-[9px] text-slate-400">
                        ν={res?.v_eff === null ? '∞' : res?.v_eff}
                      </div>
                    </td>
                    <td className="px-2 py-1.5 bg-[#fdf8eb]/70 text-right font-mono font-extrabold text-[#8c4911]">
                      ± {formatPtNum(res?.U, Math.max(dec, 2))}
                    </td>
                    <td className="px-2 py-1.5 bg-slate-50/80 text-center">
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${
                          VERDICT_BADGES[activeVerdict] || VERDICT_BADGES.SEM_DECLARACAO
                        }`}
                      >
                        {activeVerdict.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-1 py-1.5 text-center">
                      <button
                        type="button"
                        onClick={() => removePoint(idx)}
                        className="p-1 text-rose-500 hover:bg-rose-50 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Specialized Balance Block (FCA.021 / CCD92) */}
      {meta.template_code === 'CCD92' && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 text-xs">
          <div className="font-bold text-slate-900">
            Ensaios Específicos de Balança — FCA.021 / CCD92 (Excentricidade & Repetibilidade)
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">Excentricidade (≈ 1/3 Qmáx)</span>
                <span className="font-mono font-bold text-[#8c4911]">
                  Exc máx: {liveBalanceSummary?.eccentricity_max_diff ?? '—'}
                </span>
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                <input
                  value={balanceTest.eccentricity_load}
                  onChange={(e) => setBalanceTest({ ...balanceTest, eccentricity_load: e.target.value })}
                  placeholder="Carga VN"
                  className="px-2 py-1 border border-slate-200 rounded bg-white font-mono"
                />
                {(['pos1', 'pos2', 'pos3', 'pos4', 'pos5'] as const).map((k, i) => (
                  <input
                    key={k}
                    value={balanceTest[k]}
                    onChange={(e) => setBalanceTest({ ...balanceTest, [k]: e.target.value })}
                    placeholder={`Pos ${i + 1}`}
                    className="px-2 py-1 border border-slate-200 rounded bg-white font-mono"
                  />
                ))}
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">Repetibilidade (R1–R5)</span>
                <span className="font-mono font-bold text-[#8c4911]">
                  Desvio (s): {liveBalanceSummary?.repeatability_std_dev ?? '—'}
                </span>
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                <input
                  value={balanceTest.repeatability_load}
                  onChange={(e) => setBalanceTest({ ...balanceTest, repeatability_load: e.target.value })}
                  placeholder="Carga VN"
                  className="px-2 py-1 border border-slate-200 rounded bg-white font-mono"
                />
                {(['r1', 'r2', 'r3', 'r4', 'r5'] as const).map((k, i) => (
                  <input
                    key={k}
                    value={balanceTest[k]}
                    onChange={(e) => setBalanceTest({ ...balanceTest, [k]: e.target.value })}
                    placeholder={`R${i + 1}`}
                    className="px-2 py-1 border border-slate-200 rounded bg-white font-mono"
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Optional Pressure Cycles Block (DM-GERAL — Erro fiducial, Histerese, Repetitividade) */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 text-xs">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <label className="flex items-center gap-2 font-bold text-slate-900 cursor-pointer">
            <input
              type="checkbox"
              checked={pressureTest.enabled}
              onChange={(e) => setPressureTest({ ...pressureTest, enabled: e.target.checked })}
            />
            Habilitar Ensaio de Ciclos Avanço / Retorno (Pressão — Erro Fiducial, Histerese e Repetitividade)
          </label>
          {pressureTest.enabled && livePressureSummary && (
            <div className="flex items-center gap-3 font-mono text-[11px] font-bold text-[#8c4911]">
              <span>Erro fiducial: {livePressureSummary.fiducial_error_pct ?? '—'}%</span>
              <span>Repetitividade: {livePressureSummary.repeatability_pct ?? '—'}%</span>
              <span>Histerese: {livePressureSummary.hysteresis_pct ?? '—'}%</span>
            </div>
          )}
        </div>

        {pressureTest.enabled && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-600">Fundo de Escala (FS):</span>
              <input
                value={pressureTest.full_scale}
                onChange={(e) => setPressureTest({ ...pressureTest, full_scale: e.target.value })}
                placeholder="Ex.: 2.5 ou 250"
                className="w-28 px-2 py-1 border border-slate-200 rounded font-mono"
              />
              <button
                type="button"
                onClick={() =>
                  setPressureTest((prev) => ({
                    ...prev,
                    cycles: [...prev.cycles, { nominal: '', up1: '', down1: '', up2: '', down2: '' }],
                  }))
                }
                className="px-2.5 py-1 rounded bg-slate-900 text-white text-[11px] font-semibold"
              >
                + Ponto Ciclo
              </button>
            </div>
            <div className="grid grid-cols-5 gap-1.5 text-[10px] font-bold text-slate-500 uppercase">
              <div>SMC (Nominal)</div>
              <div>Avanço 1</div>
              <div>Retorno 1</div>
              <div>Avanço 2</div>
              <div>Retorno 2</div>
            </div>
            {pressureTest.cycles.map((c, ci) => (
              <div key={ci} className="grid grid-cols-5 gap-1.5">
                {(['nominal', 'up1', 'down1', 'up2', 'down2'] as const).map((field) => (
                  <input
                    key={field}
                    value={c[field]}
                    onChange={(e) =>
                      setPressureTest((prev) => ({
                        ...prev,
                        cycles: prev.cycles.map((row, rIdx) =>
                          rIdx === ci ? { ...row, [field]: e.target.value } : row
                        ),
                      }))
                    }
                    className="px-2 py-1 border border-slate-200 rounded font-mono"
                  />
                ))}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Notes, Revision Reason (§7.5.2) & Immutable Revision History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <div className="font-bold text-slate-900">Observações Técnicas & Justificativa de Alteração (§7.5.2)</div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Observações da Coleta</label>
            <textarea
              rows={2}
              value={meta.observations}
              onChange={(e) => setMeta({ ...meta, observations: e.target.value })}
              placeholder="Anotações técnicas da bancada ou campo..."
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">
              Motivo da revisão ao salvar (§7.5.2 — salvo no histórico imutável)
            </label>
            <input
              value={meta.change_reason}
              onChange={(e) => setMeta({ ...meta, change_reason: e.target.value })}
              placeholder="Ex.: Lançamento inicial das medições / correção da leitura L2..."
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
          <div className="font-bold text-slate-900 flex items-center gap-1.5">
            <History className="w-4 h-4 text-[#cf8415]" />
            Histórico Imutável de Registros Técnicos (§7.5.2) ({revisions.length})
          </div>
          {revisions.length === 0 ? (
            <p className="text-slate-400">
              Versão inicial v1. Toda edição futura preservará automaticamente o snapshot completo anterior.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {revisions.map((rev) => (
                <div key={String(rev.id)} className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-slate-900">Versão v{String(rev.version)}</span>
                    <span className="text-[10px] text-slate-400">
                      {formatDateTimeBR(String(rev.created_at))}
                    </span>
                  </div>
                  <div className="text-slate-700">{String(rev.reason)}</div>
                  <div className="text-[10px] text-slate-500">Responsável: {String(rev.changed_by)}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

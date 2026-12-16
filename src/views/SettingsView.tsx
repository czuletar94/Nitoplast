import React, { useRef, useState } from 'react';
import { AlertCircle, Database, Download, Save, Trash2, Upload } from 'lucide-react';
import { useNitoplast } from '../context/NitoplastContext';

export const SettingsView: React.FC = () => {
  const { state, updateConfig, restoreSeedData, clearAllData, exportJson, importJson } =
    useNitoplast();

  const [umbral, setUmbral] = useState(String(state.config.umbralEnvioDomicilio));
  const [iva, setIva] = useState(String(state.config.tasaIva));
  const [empresaDireccion, setEmpresaDireccion] = useState(state.config.empresaDireccion);
  const [empresaTelefono, setEmpresaTelefono] = useState(state.config.empresaTelefono);
  const [confirmAction, setConfirmAction] = useState<'seed' | 'clear' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const res = updateConfig({
      umbralEnvioDomicilio: Number(umbral),
      tasaIva: Number(iva),
      empresaDireccion,
      empresaTelefono,
    });
    if (!res.ok && res.error) {
      setErrorMsg(res.error);
    }
  };

  const handleExport = () => {
    const json = exportJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nitoplast-respaldo-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const res = importJson(content);
      if (res.ok) {
        const parsed = JSON.parse(content);
        if (parsed?.config) {
          setUmbral(String(parsed.config.umbralEnvioDomicilio));
          setIva(String(parsed.config.tasaIva));
          setEmpresaDireccion(parsed.config.empresaDireccion || '');
          setEmpresaTelefono(parsed.config.empresaTelefono || '');
        }
      } else if (res.error) {
        setErrorMsg(res.error);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="max-w-3xl space-y-6">
      {/* Global Parameters Form */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-base font-semibold text-slate-900">Parámetros Comerciales y Fiscales</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Los cambios aplican automáticamente a los nuevos pedidos y facturas que se registren.
        </p>

        <form onSubmit={handleSaveConfig} className="mt-5 space-y-4">
          {errorMsg && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Umbral mínimo para envío a domicilio (COP) *
              </label>
              <input
                type="number"
                min={0}
                step={1000}
                required
                value={umbral}
                onChange={(e) => setUmbral(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-600 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Pedidos con valor total igual o superior a este monto en pesos aplican &ldquo;Envío a domicilio&rdquo;; valores inferiores aplican &ldquo;Recogida en empresa&rdquo;.
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Tasa de impuesto / IVA (%) *
              </label>
              <input
                type="number"
                min={0}
                max={50}
                step="0.5"
                required
                value={iva}
                onChange={(e) => setIva(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-600 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Configurable entre 0% y 19% según régimen tributario.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Dirección de planta
              </label>
              <input
                type="text"
                value={empresaDireccion}
                onChange={(e) => setEmpresaDireccion(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Teléfono comercial
              </label>
              <input
                type="text"
                value={empresaTelefono}
                onChange={(e) => setEmpresaTelefono(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end border-t border-slate-200 pt-4">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              <Save className="h-4 w-4" />
              <span>Guardar Parámetros</span>
            </button>
          </div>
        </form>
      </section>

      {/* Demo Data & Backup Section */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-base font-semibold text-slate-900">
          Gestión de Datos y Modo Demostración (localStorage)
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Cargue el conjunto de datos de prueba consistentes, vacíe la base local para operar desde cero o realice respaldos JSON.
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setConfirmAction('seed')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
          >
            <Database className="h-4 w-4" />
            <span>Cargar datos de prueba</span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmAction('clear')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
          >
            <Trash2 className="h-4 w-4" />
            <span>Vaciar todos los datos</span>
          </button>

          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" />
            <span>Exportar JSON</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Upload className="h-4 w-4" />
            <span>Importar JSON</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
          />
        </div>

        {confirmAction && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3">
            <span className="text-xs font-medium text-amber-950">
              {confirmAction === 'seed'
                ? '¿Reemplazar los datos actuales con los datos de prueba de NITOPLAST S.A.S.?'
                : '¿Está seguro de vaciar todos los clientes, productos, pedidos, órdenes y facturas?'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (confirmAction === 'seed') {
                    restoreSeedData();
                    setUmbral('100000');
                    setIva('19');
                  } else {
                    clearAllData();
                  }
                  setConfirmAction(null);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold text-white ${
                  confirmAction === 'clear'
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-emerald-700 hover:bg-emerald-800'
                }`}
              >
                Confirmar
              </button>
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="rounded-md px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-amber-100"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};

import { useEffect, useRef, useState } from 'react';
import { Check, Inbox, Mic, Pause, Play, RotateCcw, Square, Trash2, X } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { novaTarefa } from '../../lib/tarefas';
import { formatarDuracao, tituloDaCaptura } from '../../lib/captura';
import { cn } from '../../lib/utils';

// Atalho N fora de campos de texto, para não atrapalhar quem está digitando
function digitandoEmCampo(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

type EstadoAudio = 'parado' | 'gravando' | 'pausado' | 'pronto';

const chipBase =
  'inline-flex items-center gap-1.5 min-h-11 px-3.5 py-2 rounded-full border text-[13px] font-medium transition-colors';
const chipOff =
  'border-slate-200 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700';
const chipOn = 'border-blue-600 bg-blue-600 text-white';

// Captura rápida: despejar a cabeça sem organizar nada.
// Destino padrão é a caixa de entrada, que não pertence a nenhum negócio;
// chip de área é opcional e tocar de novo volta para a caixa.
// Áudio é guardado primeiro e processado depois (transcrição/refinamento).
export function QuickCapture() {
  const {
    isQuickCaptureOpen, setQuickCaptureOpen, isTaskModalOpen,
    currentUser, areas, addCapture,
  } = useAppStore();
  const [texto, setTexto] = useState('');
  const [destinoId, setDestinoId] = useState<string | null>(null); // null = caixa de entrada
  const [anotadas, setAnotadas] = useState(0);
  const [confirmacao, setConfirmacao] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [estadoAudio, setEstadoAudio] = useState<EstadoAudio>('parado');
  const [duracaoS, setDuracaoS] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [erroAudio, setErroAudio] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const inicioRef = useRef(0);
  const acumuladoRef = useRef(0);

  const areasAtivas = areas.filter((a) => !a.archived);
  const destino = destinoId ? areasAtivas.find((a) => a.id === destinoId) : undefined;
  const podeGuardar = !guardando && estadoAudio !== 'gravando' && estadoAudio !== 'pausado'
    && (texto.trim().length > 0 || audioBlob !== null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'n' && e.key !== 'N') return;
      if (e.ctrlKey || e.metaKey || e.altKey || digitandoEmCampo(e.target)) return;
      if (isTaskModalOpen) return;
      e.preventDefault();
      setQuickCaptureOpen(true);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isTaskModalOpen, setQuickCaptureOpen]);

  const limparAudio = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.onstop = null;
      recorderRef.current.stop();
    }
    recorderRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    chunksRef.current = [];
    acumuladoRef.current = 0;
    setEstadoAudio('parado');
    setDuracaoS(0);
    setAudioBlob(null);
    setAudioUrl((url) => {
      if (url) URL.revokeObjectURL(url);
      return null;
    });
  };

  useEffect(() => {
    if (isQuickCaptureOpen) {
      setAnotadas(0);
      setConfirmacao(null);
      setDestinoId(null);
      // No celular o foco abriria o teclado e tamparia o microfone
      if (window.matchMedia('(min-width: 768px)').matches) textareaRef.current?.focus();
    } else {
      setTexto('');
      setErroAudio(null);
      limparAudio();
    }
    // limparAudio só usa refs e setters estáveis
  }, [isQuickCaptureOpen]);

  // Trava a página atrás da folha: no iOS, sem isso o dedo arrasta o fundo
  // e a folha parece solta. position:fixed preservando a posição da rolagem.
  useEffect(() => {
    if (!isQuickCaptureOpen) return;
    const scrollY = window.scrollY;
    const { style } = document.body;
    const anterior = { position: style.position, top: style.top, width: style.width, overflow: style.overflow };
    style.position = 'fixed';
    style.top = `-${scrollY}px`;
    style.width = '100%';
    style.overflow = 'hidden';
    return () => {
      style.position = anterior.position;
      style.top = anterior.top;
      style.width = anterior.width;
      style.overflow = anterior.overflow;
      window.scrollTo(0, scrollY);
    };
  }, [isQuickCaptureOpen]);

  // Cronômetro da gravação (pausa não conta)
  useEffect(() => {
    if (estadoAudio !== 'gravando') return;
    const timer = window.setInterval(() => {
      setDuracaoS(acumuladoRef.current + (Date.now() - inicioRef.current) / 1000);
    }, 250);
    return () => window.clearInterval(timer);
  }, [estadoAudio]);

  const gravar = async () => {
    setErroAudio(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErroAudio('Este navegador não grava áudio. Escreva a captura no campo de texto.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        // Sem parâmetros (codecs=opus): o bucket valida o tipo exato
        const mimeBase = (recorder.mimeType || 'audio/webm').split(';')[0];
        const blob = new Blob(chunksRef.current, { type: mimeBase });
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        if (blob.size === 0) {
          setErroAudio('A gravação ficou vazia. Tente de novo.');
          setEstadoAudio('parado');
          return;
        }
        setAudioBlob(blob);
        setAudioUrl(URL.createObjectURL(blob));
        setEstadoAudio('pronto');
      };
      acumuladoRef.current = 0;
      inicioRef.current = Date.now();
      setDuracaoS(0);
      recorder.start();
      setEstadoAudio('gravando');
    } catch (e) {
      const negado = e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
      setErroAudio(negado
        ? 'Permissão do microfone negada. Libere o microfone para este site ou escreva a captura.'
        : 'Não foi possível acessar o microfone. Escreva a captura no campo de texto.');
    }
  };

  const pausarOuContinuar = () => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    if (estadoAudio === 'gravando' && typeof recorder.pause === 'function') {
      recorder.pause();
      acumuladoRef.current += (Date.now() - inicioRef.current) / 1000;
      setDuracaoS(acumuladoRef.current);
      setEstadoAudio('pausado');
    } else if (estadoAudio === 'pausado' && typeof recorder.resume === 'function') {
      recorder.resume();
      inicioRef.current = Date.now();
      setEstadoAudio('gravando');
    }
  };

  const parar = () => {
    if (estadoAudio === 'gravando') {
      acumuladoRef.current += (Date.now() - inicioRef.current) / 1000;
      setDuracaoS(acumuladoRef.current);
    }
    recorderRef.current?.stop();
  };

  const guardar = async () => {
    if (!podeGuardar) return;
    setGuardando(true);
    const textoLimpo = texto.trim();
    const titulo = textoLimpo
      ? tituloDaCaptura(textoLimpo)
      : `Áudio de ${formatarDuracao(duracaoS)} — aguardando transcrição`;
    const resultado = await addCapture(
      novaTarefa(titulo, currentUser, {
        // Sem chip: caixa de entrada neutra, sem empresa. Com chip: direto na área.
        inInbox: !destinoId,
        areaId: destinoId ?? undefined,
        captureType: audioBlob ? 'audio' : 'texto',
        // Com áudio, raw_text fica reservado para a transcrição bruta;
        // o texto escrito vira nota na descrição.
        rawText: audioBlob ? undefined : textoLimpo || undefined,
        description: audioBlob ? textoLimpo : '',
        processingStatus: 'guardado',
      }),
      audioBlob ? { blob: audioBlob, durationS: Math.round(duracaoS) } : undefined
    );
    setGuardando(false);
    setTexto('');
    limparAudio();
    setDestinoId(null);
    setAnotadas((n) => n + 1);
    setConfirmacao(
      resultado.semProcessamento
        ? 'Guardado sem processamento por enquanto: o servidor ainda não tem os campos de captura. A anotação não se perdeu.'
        : !resultado.salvo
        ? 'Não consegui guardar no servidor. O item ficou marcado com erro na caixa.'
        : audioBlob && !resultado.audioOk
          ? 'Item guardado. O áudio ficou neste aparelho e pode ser reenviado pela caixa de entrada.'
          : destino
            ? `Guardado em ${destino.name}.`
            : 'Guardado na caixa de entrada.'
    );
    if (window.matchMedia('(min-width: 768px)').matches) textareaRef.current?.focus();
  };

  return (
    <>
      {isQuickCaptureOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-end md:items-start justify-center md:px-4 md:pt-[10vh] overscroll-none touch-none"
          onClick={() => setQuickCaptureOpen(false)}
        >
          <div
            className="w-full max-w-lg max-h-[92dvh] flex flex-col overflow-hidden touch-auto bg-white dark:bg-slate-800 rounded-t-3xl md:rounded-xl shadow-xl border border-slate-200 dark:border-slate-700"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Capturar"
          >
            <div className="shrink-0 pt-3 md:hidden"><div className="mx-auto h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-600" /></div>
            <div className="overflow-y-auto overscroll-contain px-4 pt-3 md:pt-4 pb-2">
            <div className="flex items-center justify-between mb-1">
              <h2 className="inline-flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
                <Inbox className="w-5 h-5" />
                Capturar
              </h2>
              <button
                onClick={() => setQuickCaptureOpen(false)}
                className="min-w-11 min-h-11 flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-300 mb-3">
              Despeje do jeito que está na cabeça. A organização vem depois.
            </p>

            {/* Áudio */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-4 mb-3">
              {estadoAudio === 'parado' && (
                <button
                  onClick={gravar}
                  className="w-full flex flex-col items-center gap-2 py-2 text-slate-900 dark:text-white"
                >
                  <span className="w-16 h-16 rounded-full bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center shadow">
                    <Mic className="w-7 h-7" />
                  </span>
                  <span className="text-sm font-medium">Gravar áudio</span>
                  <span className="text-xs text-slate-500 dark:text-slate-300">
                    Guarda primeiro, transcreve depois
                  </span>
                </button>
              )}

              {(estadoAudio === 'gravando' || estadoAudio === 'pausado') && (
                <div className="flex flex-col items-center gap-3 py-1">
                  <span className={cn(
                    'w-16 h-16 rounded-full text-white flex items-center justify-center shadow',
                    estadoAudio === 'gravando' ? 'bg-red-600 animate-pulse' : 'bg-slate-500'
                  )}>
                    <Mic className="w-7 h-7" />
                  </span>
                  <span className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                    {formatarDuracao(duracaoS)}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-300">
                    {estadoAudio === 'gravando' ? 'Gravando…' : 'Pausado'}
                  </span>
                  <div className="flex flex-wrap justify-center gap-2">
                    <button
                      onClick={pausarOuContinuar}
                      className="inline-flex items-center gap-1.5 min-h-11 px-4 py-2 rounded-full border border-slate-300 dark:border-slate-600 text-sm font-medium text-slate-700 dark:text-slate-200"
                    >
                      {estadoAudio === 'gravando' ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                      {estadoAudio === 'gravando' ? 'Pausar' : 'Continuar'}
                    </button>
                    <button
                      onClick={parar}
                      className="inline-flex items-center gap-1.5 min-h-11 px-4 py-2 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-medium"
                    >
                      <Square className="w-4 h-4" /> Parar
                    </button>
                    <button
                      onClick={limparAudio}
                      className="inline-flex items-center gap-1.5 min-h-11 px-4 py-2 rounded-full text-sm font-medium text-red-600 dark:text-red-400"
                    >
                      <Trash2 className="w-4 h-4" /> Descartar
                    </button>
                  </div>
                </div>
              )}

              {estadoAudio === 'pronto' && audioUrl && (
                <div className="space-y-3">
                  <p className="text-sm font-medium text-slate-900 dark:text-white">
                    Áudio de {formatarDuracao(duracaoS)} pronto. Ouça antes de guardar:
                  </p>
                  <audio controls src={audioUrl} className="w-full" />
                  <div className="flex flex-wrap justify-center gap-2">
                    <button
                      onClick={() => { limparAudio(); void gravar(); }}
                      className="inline-flex items-center gap-1.5 min-h-11 px-3.5 py-2 rounded-full border border-slate-300 dark:border-slate-600 text-xs font-medium text-slate-700 dark:text-slate-200"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Gravar de novo
                    </button>
                    <button
                      onClick={limparAudio}
                      className="inline-flex items-center gap-1.5 min-h-11 px-3.5 py-2 rounded-full text-xs font-medium text-red-600 dark:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Descartar áudio
                    </button>
                  </div>
                </div>
              )}

              {erroAudio && (
                <p className="mt-2 text-sm text-red-600 dark:text-red-400" role="alert">{erroAudio}</p>
              )}
            </div>

            {/* Texto */}
            <textarea
              ref={textareaRef}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setQuickCaptureOpen(false);
                // No computador Enter guarda; no celular Enter quebra linha
                if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(min-width: 768px)').matches) {
                  e.preventDefault();
                  void guardar();
                }
              }}
              placeholder={audioBlob ? 'Quer acrescentar algo por escrito? (opcional)' : 'O que está na sua cabeça?'}
              rows={3}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
            />

            {/* Destino: caixa de entrada por padrão, área é opcional */}
            <p className="mt-3 mb-1.5 text-xs font-medium text-slate-500 dark:text-slate-300">
              Destino
            </p>
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => setDestinoId(null)}
                className={cn(chipBase, destinoId === null ? chipOn : chipOff)}
                aria-pressed={destinoId === null}
              >
                <Inbox className="w-3.5 h-3.5" />
                Caixa de entrada
                {destinoId === null && <Check className="w-3.5 h-3.5" />}
              </button>
              {areasAtivas.map((area) => (
                <button
                  key={area.id}
                  onClick={() => setDestinoId((atual) => (atual === area.id ? null : area.id))}
                  className={cn(chipBase, destinoId === area.id ? chipOn : chipOff)}
                  aria-pressed={destinoId === area.id}
                >
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: area.color }} />
                  {area.name}
                  {destinoId === area.id && <Check className="w-3.5 h-3.5" />}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-300">
              {destino
                ? `Vai direto para ${destino.name}. Toque de novo para voltar à caixa.`
                : 'Sem empresa: fica na caixa e a gente decide o destino no processamento.'}
            </p>

            </div>
            <div className="shrink-0 border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:pb-4">
            <button
              onClick={() => void guardar()}
              disabled={!podeGuardar}
              className="w-full min-h-12 py-3 rounded-xl bg-blue-600 active:bg-blue-700 hover:bg-blue-700 disabled:opacity-40 text-white font-semibold"
            >
              {guardando ? 'Guardando…' : destino ? `Guardar em ${destino.name}` : 'Guardar na caixa de entrada'}
            </button>

            {confirmacao && (
              <p className="mt-2 inline-flex items-center gap-1.5 text-sm text-emerald-700 dark:text-emerald-300" role="status">
                <Check className="w-4 h-4" /> {confirmacao}
                {anotadas > 1 ? ` (${anotadas} nesta rodada)` : ''} Pode capturar a próxima.
              </p>
            )}
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-300 hidden md:block">
              Enter guarda e já deixa pronto para a próxima. Esc fecha.
            </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

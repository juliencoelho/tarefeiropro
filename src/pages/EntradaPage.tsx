import { useEffect, useState } from 'react';
import {
  AlertTriangle, Check, ChevronDown, Inbox, Mic, Play, RotateCcw, Sparkles, Sun, Trash2, Type,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAppStore } from '../store/useAppStore';
import { Area, Task } from '../types';
import { CampoRapido } from '../components/tasks/CampoRapido';
import { ListaVazia, Secao } from '../components/tasks/Secao';
import { caixaDeEntrada, novaTarefa } from '../lib/tarefas';
import {
  ensinarTermoGlossario, formatarDuracao, lerAudioPendente, rotuloProcessamento,
  tituloDaCaptura, urlDoAudio,
} from '../lib/captura';
import { cn } from '../lib/utils';

const chip =
  'inline-flex items-center gap-1.5 min-h-10 px-3 py-1.5 rounded-full border border-slate-200 dark:border-slate-600 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors';
const chipPrincipal =
  'inline-flex items-center gap-1.5 min-h-10 px-3.5 py-1.5 rounded-full bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition-colors';

type Grupo = 'pronto' | 'processando' | 'erro' | 'aguardando';

function grupoDe(task: Task): Grupo {
  if (task.processingStatus === 'pronto') return 'pronto';
  if (task.processingStatus === 'erro') return 'erro';
  if (
    task.processingStatus === 'guardado'
    || task.processingStatus === 'transcrevendo'
    || task.processingStatus === 'processando'
  ) return 'processando';
  return 'aguardando'; // itens antigos, sem captura/processamento
}

const rotuloGrupo: Record<Grupo, string> = {
  pronto: 'Pronto para decidir',
  processando: 'Processando',
  erro: 'Com erro',
  aguardando: 'Aguardando triagem',
};

function CartaoCaptura({ task, areasAtivas }: { task: Task; areasAtivas: Area[] }) {
  const { updateTask, deleteTask, addTask, reenviarAudioCaptura } = useAppStore();
  const [mostrarOriginal, setMostrarOriginal] = useState(false);
  const [mostrarDestinos, setMostrarDestinos] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [carregandoAudio, setCarregandoAudio] = useState(false);
  const [temAudioPendente, setTemAudioPendente] = useState(false);
  const [correcao, setCorrecao] = useState(task.correctedText ?? task.rawText ?? '');
  const [termo, setTermo] = useState('');
  const [variante, setVariante] = useState('');

  const sugerida = task.suggestedAreaId
    ? areasAtivas.find((a) => a.id === task.suggestedAreaId)
    : undefined;
  const titulo = task.refinedTitle || task.title;
  const ehAudio = task.captureType === 'audio';

  // A transcrição pode chegar depois (tempo real): sincroniza o campo de correção
  useEffect(() => {
    setCorrecao(task.correctedText ?? task.rawText ?? '');
  }, [task.correctedText, task.rawText]);

  useEffect(() => {
    if (task.processingStatus !== 'erro' || task.audioPath) return;
    let ativo = true;
    void lerAudioPendente(task.id).then((p) => {
      if (ativo) setTemAudioPendente(p !== null);
    });
    return () => { ativo = false; };
  }, [task.id, task.processingStatus, task.audioPath]);

  const apagar = () => {
    const copia: Partial<Task> = { ...task };
    delete copia.id;
    deleteTask(task.id);
    toast('Item apagado', {
      action: { label: 'Desfazer', onClick: () => addTask(copia as Omit<Task, 'id'>) },
    });
  };

  // Ao sair da caixa, o texto refinado vira o título/descrição da tarefa.
  const moverPara = (patch: Partial<Task>) => {
    updateTask(task.id, {
      title: task.refinedTitle || task.title,
      description: task.refinedText || task.description,
      inInbox: false,
      processingStatus: task.captureType ? 'triado' : task.processingStatus,
      suggestedAreaId: undefined,
      ...patch,
    });
  };

  const ouvirOriginal = async () => {
    if (!task.audioPath || audioUrl) return;
    setCarregandoAudio(true);
    const url = await urlDoAudio(task.audioPath);
    setCarregandoAudio(false);
    if (url) setAudioUrl(url);
    else toast.error('Não foi possível carregar o áudio original.');
  };

  const reenfileirar = () => {
    updateTask(task.id, { processingStatus: 'guardado', processingError: undefined });
    toast('Item de volta à fila de processamento.');
  };

  const salvarCorrecao = () => {
    updateTask(task.id, { correctedText: correcao.trim() || undefined });
    toast('Transcrição corrigida guardada. O original continua preservado.');
  };

  const ensinarTermo = async () => {
    const erro = await ensinarTermoGlossario(termo, variante);
    if (erro) {
      toast.error(`Não foi possível guardar no glossário: ${erro}`);
      return;
    }
    toast(`“${termo.trim()}” aprendido. Nas próximas transcrições ele vem certo.`);
    setTermo('');
    setVariante('');
  };

  return (
    <li className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 p-3.5">
      <div className="flex items-start gap-2.5">
        <span className={cn(
          'mt-0.5 w-8 h-8 shrink-0 rounded-full flex items-center justify-center',
          ehAudio
            ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
            : 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
        )}>
          {ehAudio ? <Mic className="w-4 h-4" /> : <Type className="w-4 h-4" />}
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold break-words text-slate-900 dark:text-slate-100">{titulo}</p>
          {task.refinedText && (
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap">{task.refinedText}</p>
          )}
          {ehAudio && task.description && task.description !== task.refinedText && (
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
              Nota: {task.description}
            </p>
          )}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-300">
            <span>
              {ehAudio
                ? `Áudio${task.audioDurationS ? ` de ${formatarDuracao(task.audioDurationS)}` : ''}`
                : task.captureType === 'texto' ? 'Texto' : 'Anotação'}
            </span>
            {task.processingStatus && task.processingStatus !== 'triado' && (
              <span className={cn(
                'inline-flex items-center gap-1 font-medium',
                task.processingStatus === 'pronto' && 'text-emerald-700 dark:text-emerald-300',
                task.processingStatus === 'erro' && 'text-red-600 dark:text-red-400'
              )}>
                {task.processingStatus === 'erro' && <AlertTriangle className="w-3.5 h-3.5" />}
                {rotuloProcessamento[task.processingStatus]}
              </span>
            )}
            {task.processingStatus === 'triado' && <span>Na caixa, sem destino por enquanto</span>}
          </div>

          {task.processingStatus === 'erro' && task.processingError && (
            <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">{task.processingError}</p>
          )}

          {sugerida && task.processingStatus === 'pronto' && (
            <div className="mt-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900 p-2.5">
              <p className="inline-flex items-center gap-1.5 text-sm text-slate-800 dark:text-slate-100">
                <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-300" />
                Sugestão: <strong>{sugerida.name}</strong>
                {typeof task.captureConfidence === 'number' && (
                  <span className="text-xs text-slate-500 dark:text-slate-300">
                    ({Math.round(task.captureConfidence * 100)}% de confiança)
                  </span>
                )}
              </p>
              {task.suggestionReason && (
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{task.suggestionReason}</p>
              )}
            </div>
          )}

          {task.captureQuestions && task.captureQuestions.length > 0 && (
            <ul className="mt-2 space-y-0.5 text-xs text-amber-800 dark:text-amber-200">
              {task.captureQuestions.map((q) => <li key={q}>Pergunta: {q}</li>)}
            </ul>
          )}

          {/* Ações de triagem */}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {sugerida && task.processingStatus === 'pronto' && (
              <button onClick={() => moverPara({ areaId: sugerida.id })} className={chipPrincipal}>
                <Check className="w-3.5 h-3.5" /> Aceitar: {sugerida.name}
              </button>
            )}
            <button
              onClick={() => moverPara({ plannedFor: new Date() })}
              className={chip}
            >
              <Sun className="w-3.5 h-3.5 text-amber-500" /> Hoje
            </button>
            <button onClick={() => setMostrarDestinos((v) => !v)} className={chip} aria-expanded={mostrarDestinos}>
              Mudar destino <ChevronDown className="w-3.5 h-3.5" />
            </button>
            {(sugerida || task.processingStatus === 'pronto') && (
              <button
                onClick={() => updateTask(task.id, {
                  suggestedAreaId: undefined,
                  suggestionReason: undefined,
                  processingStatus: 'triado',
                })}
                className={chip}
              >
                <Inbox className="w-3.5 h-3.5" /> Deixar na caixa
              </button>
            )}
            {task.processingStatus === 'erro' && temAudioPendente && (
              <button
                onClick={() => void reenviarAudioCaptura(task.id).then((ok) =>
                  toast(ok ? 'Áudio enviado. Aguardando processamento.' : 'O envio falhou de novo. O áudio continua neste aparelho.'))}
                className={chipPrincipal}
              >
                <RotateCcw className="w-3.5 h-3.5" /> Tentar enviar o áudio de novo
              </button>
            )}
            {task.processingStatus === 'erro' && !temAudioPendente && (task.audioPath || task.rawText) && (
              <button onClick={reenfileirar} className={chip}>
                <RotateCcw className="w-3.5 h-3.5" /> Tentar processar de novo
              </button>
            )}
            {(task.rawText || task.audioPath) && (
              <button onClick={() => setMostrarOriginal((v) => !v)} className={chip} aria-expanded={mostrarOriginal}>
                {ehAudio ? 'Ver o que eu falei' : 'Ver o original'}
              </button>
            )}
          </div>

          {mostrarDestinos && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {areasAtivas.map((area) => (
                <button
                  key={area.id}
                  onClick={() => moverPara({ areaId: area.id })}
                  className={chip}
                >
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: area.color }} />
                  {area.name}
                </button>
              ))}
            </div>
          )}

          {mostrarOriginal && (
            <div className="mt-3 rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-3">
              {task.audioPath && !audioUrl && (
                <button onClick={() => void ouvirOriginal()} disabled={carregandoAudio} className={chip}>
                  <Play className="w-3.5 h-3.5" />
                  {carregandoAudio ? 'Carregando áudio…' : 'Ouvir o áudio original'}
                </button>
              )}
              {audioUrl && (
                <audio controls src={audioUrl} className="w-full" />
              )}
              {task.rawText && (
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-300 mb-1">
                    {ehAudio ? 'Transcrição bruta (original preservado)' : 'Texto original'}
                  </p>
                  <p className="text-sm whitespace-pre-wrap text-slate-800 dark:text-slate-100">{task.rawText}</p>
                </div>
              )}
              {ehAudio && task.rawText && (
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-300">
                    Corrigir a transcrição
                    <textarea
                      value={correcao}
                      onChange={(e) => setCorrecao(e.target.value)}
                      rows={3}
                      className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 resize-none"
                    />
                  </label>
                  <button onClick={salvarCorrecao} className={chip}>Guardar correção</button>
                  <div className="flex flex-wrap gap-1.5 items-end">
                    <label className="text-xs text-slate-500 dark:text-slate-300">
                      Termo certo
                      <input
                        value={termo}
                        onChange={(e) => setTermo(e.target.value)}
                        placeholder="Valenzi"
                        className="mt-1 block px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100"
                      />
                    </label>
                    <label className="text-xs text-slate-500 dark:text-slate-300">
                      Como ele ouviu
                      <input
                        value={variante}
                        onChange={(e) => setVariante(e.target.value)}
                        placeholder="valenci"
                        className="mt-1 block px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100"
                      />
                    </label>
                    <button onClick={() => void ensinarTermo()} disabled={!termo.trim()} className={cn(chip, 'disabled:opacity-40')}>
                      Ensinar ao glossário
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
        <button
          onClick={apagar}
          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors shrink-0"
          title="Apagar"
          aria-label="Apagar"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </li>
  );
}

function EntradaPage() {
  const { tasks, areas, currentUser, addCapture } = useAppStore();
  const itens = caixaDeEntrada(tasks);
  const areasAtivas = areas.filter((a) => !a.archived);
  const grupos: Grupo[] = ['pronto', 'erro', 'processando', 'aguardando'];

  return (
    <div className="p-4 md:p-6 max-w-3xl mx-auto space-y-6 pb-6">
      <header>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Caixa de entrada</h1>
        <p className="text-slate-600 dark:text-slate-300">
          Aqui mora o que ainda não tem destino. Capture sem organizar; o processamento
          refina e sugere, e você decide.
        </p>
      </header>

      <CampoRapido
        placeholder="Anotar algo… (Enter salva)"
        // No celular o foco automático abriria o teclado a cada visita
        autoFocus={window.matchMedia('(min-width: 768px)').matches}
        onAdd={(texto) => void addCapture(novaTarefa(tituloDaCaptura(texto), currentUser, {
          inInbox: true,
          captureType: 'texto',
          rawText: texto.trim(),
          processingStatus: 'guardado',
        }))}
      />

      {itens.length === 0 ? (
        <ListaVazia>Caixa vazia. Tudo triado.</ListaVazia>
      ) : (
        grupos.map((grupo) => {
          const doGrupo = itens.filter((t) => grupoDe(t) === grupo);
          if (doGrupo.length === 0) return null;
          return (
            <Secao key={grupo} titulo={rotuloGrupo[grupo]} quantidade={doGrupo.length}>
              <ul className="space-y-2.5">
                {doGrupo.map((task) => (
                  <CartaoCaptura key={task.id} task={task} areasAtivas={areasAtivas} />
                ))}
              </ul>
            </Secao>
          );
        })
      )}
    </div>
  );
}

export default EntradaPage;

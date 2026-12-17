// Conversão entre as linhas do Supabase (snake_case, datas como texto)
// e os tipos usados pelas telas (camelCase, Date).
import { Area, Client, Comment, GlossaryTerm, MonitoringItem, Subtask, Task, TaskLink, User } from '../types';
import { createLocalDate, formatDateForInput } from './utils';

type Row = Record<string, any>;

// Colunas `date` chegam como 'yyyy-MM-dd' e representam um dia, não um instante:
// interpretar como data local evita o dia "voltar um" por causa do fuso.
const dayFromDb = (value: string | null): Date | undefined =>
  value ? createLocalDate(value) : undefined;

const dayToDb = (value: Date | string | undefined | null): string | null =>
  value ? formatDateForInput(value) || null : null;

const instantFromDb = (value: string | null): Date | undefined =>
  value ? new Date(value) : undefined;

const instantToDb = (value: Date | undefined | null): string | null =>
  value ? new Date(value).toISOString() : null;

// Colunas `time` chegam como 'HH:mm:ss'; as telas usam 'HH:mm'.
const timeFromDb = (value: string | null): string | undefined =>
  value ? value.slice(0, 5) : undefined;

const emptyToNull = (value: string | undefined | null): string | null =>
  value ? value : null;

const reviveComment = (c: Row): Comment => ({ ...c, createdAt: new Date(c.createdAt) } as Comment);

const reviveSubtask = (s: Row): Subtask => ({
  ...s,
  createdAt: new Date(s.createdAt),
  comments: (s.comments ?? []).map(reviveComment),
} as Subtask);

export function rowToTask(row: Row, owner: User): Task {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    status: row.status,
    priority: row.priority,
    type: row.type,
    dueDate: dayFromDb(row.due_date),
    originalDueDate: dayFromDb(row.original_due_date),
    extensionCount: row.extension_count ?? 0,
    lastExtensionDate: instantFromDb(row.last_extension_date),
    extensionReason: row.extension_reason ?? undefined,
    startTime: timeFromDb(row.start_time),
    endTime: timeFromDb(row.end_time),
    clientId: row.client_id ?? undefined,
    areaId: row.area_id ?? undefined,
    contactId: row.contact_id ?? undefined,
    plannedFor: dayFromDb(row.planned_for),
    inInbox: row.in_inbox ?? false,
    captureType: row.capture_type ?? undefined,
    audioPath: row.audio_path ?? undefined,
    audioDurationS: row.audio_duration_s === null || row.audio_duration_s === undefined ? undefined : Number(row.audio_duration_s),
    audioMimeType: row.audio_mime_type ?? undefined,
    rawText: row.raw_text ?? undefined,
    correctedText: row.corrected_text ?? undefined,
    refinedTitle: row.refined_title ?? undefined,
    refinedText: row.refined_text ?? undefined,
    captureItemType: row.capture_item_type ?? undefined,
    suggestedAreaId: row.suggested_area_id ?? undefined,
    suggestionReason: row.suggestion_reason ?? undefined,
    captureConfidence: row.capture_confidence === null || row.capture_confidence === undefined ? undefined : Number(row.capture_confidence),
    captureQuestions: row.capture_questions ?? [],
    processingStatus: row.processing_status ?? undefined,
    processingError: row.processing_error ?? undefined,
    processedAt: instantFromDb(row.processed_at),
    source: row.source ?? 'app',
    origemRef: row.origem_ref ?? undefined,
    assignedTo: row.assigned_to ?? [],
    createdBy: owner,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
    completedAt: instantFromDb(row.completed_at),
    subtasks: (row.subtasks ?? []).map(reviveSubtask),
    comments: (row.comments ?? []).map(reviveComment),
    attachments: (row.attachments ?? []).map((a: Row) => ({ ...a, uploadedAt: new Date(a.uploadedAt) })),
    isVisibleToAll: row.is_visible_to_all ?? true,
    tags: row.tags ?? [],
  };
}

// Cada campo da tarefa e como ele vai para o banco. Campos fora daqui
// (createdBy, updatedAt) não são gravados: o dono é o usuário logado e
// updated_at é preenchido por trigger.
const taskFieldToDb: Partial<Record<keyof Task, (value: any) => [string, unknown]>> = {
  id: (v) => ['id', v],
  title: (v) => ['title', v],
  description: (v) => ['description', v ?? ''],
  status: (v) => ['status', v],
  priority: (v) => ['priority', v],
  type: (v) => ['type', v],
  dueDate: (v) => ['due_date', dayToDb(v)],
  originalDueDate: (v) => ['original_due_date', dayToDb(v)],
  extensionCount: (v) => ['extension_count', v ?? 0],
  lastExtensionDate: (v) => ['last_extension_date', instantToDb(v)],
  extensionReason: (v) => ['extension_reason', v ?? null],
  startTime: (v) => ['start_time', emptyToNull(v)],
  endTime: (v) => ['end_time', emptyToNull(v)],
  clientId: (v) => ['client_id', emptyToNull(v)],
  areaId: (v) => ['area_id', emptyToNull(v)],
  contactId: (v) => ['contact_id', emptyToNull(v)],
  plannedFor: (v) => ['planned_for', dayToDb(v)],
  inInbox: (v) => ['in_inbox', v ?? false],
  captureType: (v) => ['capture_type', v ?? null],
  audioPath: (v) => ['audio_path', emptyToNull(v)],
  audioDurationS: (v) => ['audio_duration_s', v ?? null],
  audioMimeType: (v) => ['audio_mime_type', emptyToNull(v)],
  rawText: (v) => ['raw_text', v ?? null],
  correctedText: (v) => ['corrected_text', v ?? null],
  refinedTitle: (v) => ['refined_title', emptyToNull(v)],
  refinedText: (v) => ['refined_text', v ?? null],
  captureItemType: (v) => ['capture_item_type', v ?? null],
  suggestedAreaId: (v) => ['suggested_area_id', emptyToNull(v)],
  suggestionReason: (v) => ['suggestion_reason', emptyToNull(v)],
  captureConfidence: (v) => ['capture_confidence', v ?? null],
  captureQuestions: (v) => ['capture_questions', v ?? []],
  processingStatus: (v) => ['processing_status', v ?? null],
  processingError: (v) => ['processing_error', emptyToNull(v)],
  processedAt: (v) => ['processed_at', instantToDb(v)],
  source: (v) => ['source', v ?? 'app'],
  origemRef: (v) => ['origem_ref', emptyToNull(v)],
  assignedTo: (v) => ['assigned_to', v ?? []],
  completedAt: (v) => ['completed_at', instantToDb(v)],
  subtasks: (v) => ['subtasks', v ?? []],
  comments: (v) => ['comments', v ?? []],
  attachments: (v) => ['attachments', v ?? []],
  isVisibleToAll: (v) => ['is_visible_to_all', v ?? true],
  tags: (v) => ['tags', v ?? []],
};

// Converte um patch parcial. Uma chave presente com valor `undefined`
// significa "limpar o campo" (ex.: tirar o prazo), e vira null no banco.
export function taskPatchToRow(patch: Partial<Task>): Row {
  const row: Row = {};
  for (const key of Object.keys(patch) as (keyof Task)[]) {
    const convert = taskFieldToDb[key];
    if (!convert) continue;
    const [column, value] = convert(patch[key]);
    row[column] = value;
  }
  return row;
}

// Colunas criadas pela migration da captura (Fase 1). Antes de ela ser
// aplicada (ex.: preview da branch contra o banco atual), o PostgREST
// recusa insert/update que mencione qualquer uma. Nesse caso o salvamento
// tenta de novo sem esses campos: a anotação entra, só sem processamento.
export const colunasDeCaptura = new Set([
  'capture_type', 'audio_path', 'audio_duration_s', 'audio_mime_type',
  'raw_text', 'corrected_text', 'refined_title', 'refined_text',
  'capture_item_type', 'suggested_area_id', 'suggestion_reason',
  'capture_confidence', 'capture_questions', 'processing_status',
  'processing_error', 'processed_at',
]);

export function semColunasDeCaptura(row: Row): Row {
  return Object.fromEntries(
    Object.entries(row).filter(([coluna]) => !colunasDeCaptura.has(coluna)),
  );
}

export function ehErroDeColunaDeCaptura(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false;
  const mensagem = (error.message ?? '').toLowerCase();
  const mencionaCaptura = [...colunasDeCaptura].some((c) => mensagem.includes(c));
  // PGRST204: coluna fora do schema cache; 42703: coluna inexistente (Postgres)
  return mencionaCaptura && (error.code === 'PGRST204' || error.code === '42703'
    || mensagem.includes('schema cache') || mensagem.includes('does not exist'));
}

// Tabela ainda não criada (migration pendente): PGRST205 / 42P01
export function ehErroDeTabelaAusente(
  error: { code?: string; message?: string } | null | undefined,
  tabela: string,
): boolean {
  if (!error) return false;
  const mensagem = (error.message ?? '').toLowerCase();
  return mensagem.includes(tabela)
    && (error.code === 'PGRST205' || error.code === '42P01'
      || mensagem.includes('schema cache') || mensagem.includes('does not exist'));
}

export function rowToLink(row: Row): TaskLink {
  return {
    id: row.id,
    taskId: row.task_id,
    outraId: row.outra_id,
    tipo: row.tipo,
    createdAt: new Date(row.created_at),
  };
}

export function rowToClient(row: Row): Client {
  return {
    id: row.id,
    name: row.name,
    email: row.email ?? undefined,
    phone: row.phone ?? undefined,
    company: row.company ?? undefined,
    color: row.color,
    areaId: row.area_id ?? undefined,
    notes: row.notes ?? undefined,
    createdAt: new Date(row.created_at),
  };
}

export function clientPatchToRow(patch: Partial<Client>): Row {
  const row: Row = {};
  if ('id' in patch) row.id = patch.id;
  if ('name' in patch) row.name = patch.name;
  if ('email' in patch) row.email = emptyToNull(patch.email);
  if ('phone' in patch) row.phone = emptyToNull(patch.phone);
  if ('company' in patch) row.company = emptyToNull(patch.company);
  if ('color' in patch) row.color = patch.color;
  if ('areaId' in patch) row.area_id = emptyToNull(patch.areaId);
  if ('notes' in patch) row.notes = emptyToNull(patch.notes);
  return row;
}

export function rowToArea(row: Row): Area {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    icon: row.icon ?? undefined,
    position: row.position,
    archived: row.archived,
    sistema: row.sistema ?? undefined,
    createdAt: new Date(row.created_at),
  };
}

export function rowToProfile(row: Row): User {
  return {
    id: row.id,
    name: row.name,
    email: row.email ?? '',
    avatar: row.avatar || undefined,
    phone: row.phone ?? undefined,
    bio: row.bio ?? undefined,
    role: row.role,
    preferences: row.preferences ?? undefined,
    createdAt: instantFromDb(row.created_at),
    updatedAt: instantFromDb(row.updated_at),
  };
}

export function profilePatchToRow(patch: Partial<User>): Row {
  const row: Row = {};
  if ('name' in patch) row.name = patch.name ?? '';
  if ('email' in patch) row.email = emptyToNull(patch.email);
  if ('avatar' in patch) row.avatar = emptyToNull(patch.avatar);
  if ('phone' in patch) row.phone = emptyToNull(patch.phone);
  if ('bio' in patch) row.bio = emptyToNull(patch.bio);
  if ('preferences' in patch) row.preferences = patch.preferences ?? null;
  return row;
}

export function areaPatchToRow(patch: Partial<Area>): Row {
  const row: Row = {};
  if ('id' in patch) row.id = patch.id;
  if ('name' in patch) row.name = patch.name;
  if ('color' in patch) row.color = patch.color;
  if ('icon' in patch) row.icon = emptyToNull(patch.icon);
  if ('position' in patch) row.position = patch.position;
  if ('archived' in patch) row.archived = patch.archived;
  if ('sistema' in patch) row.sistema = patch.sistema ?? null;
  return row;
}

export function rowToMonitoring(row: Row): MonitoringItem {
  return {
    id: row.id,
    origem: row.origem,
    refExterna: row.ref_externa ?? undefined,
    kind: row.kind,
    title: row.title,
    reference: row.reference ?? undefined,
    amount: row.amount === null || row.amount === undefined ? undefined : Number(row.amount),
    expectedDate: dayFromDb(row.expected_date),
    followUpOn: dayFromDb(row.follow_up_on),
    status: row.status,
    notes: row.notes ?? undefined,
    areaId: row.area_id ?? undefined,
    clientId: row.client_id ?? undefined,
    resolvedAt: instantFromDb(row.resolved_at),
    createdAt: new Date(row.created_at),
  };
}

export function monitoringPatchToRow(patch: Partial<MonitoringItem>): Row {
  const row: Row = {};
  if ('id' in patch) row.id = patch.id;
  if ('origem' in patch) row.origem = patch.origem;
  if ('refExterna' in patch) row.ref_externa = patch.refExterna ?? null;
  if ('kind' in patch) row.kind = patch.kind;
  if ('title' in patch) row.title = patch.title;
  if ('reference' in patch) row.reference = emptyToNull(patch.reference);
  if ('amount' in patch) row.amount = patch.amount ?? null;
  if ('expectedDate' in patch) row.expected_date = dayToDb(patch.expectedDate);
  if ('followUpOn' in patch) row.follow_up_on = dayToDb(patch.followUpOn);
  if ('status' in patch) row.status = patch.status;
  if ('notes' in patch) row.notes = emptyToNull(patch.notes);
  if ('areaId' in patch) row.area_id = emptyToNull(patch.areaId);
  if ('clientId' in patch) row.client_id = emptyToNull(patch.clientId);
  if ('resolvedAt' in patch) row.resolved_at = instantToDb(patch.resolvedAt);
  return row;
}

export function rowToGlossaryTerm(row: Row): GlossaryTerm {
  return {
    id: row.id,
    term: row.term,
    variants: row.variants ?? [],
    category: row.category ?? undefined,
    pronunciation: row.pronunciation ?? undefined,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

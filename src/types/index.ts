// Tipos principais do sistema Tarefeiro Pro

export type TaskStatus = 'para_fazer' | 'fazendo' | 'aguardando_retorno' | 'feito' | 'longo_prazo';

export type TaskPriority = 'baixa' | 'media' | 'alta' | 'urgente';

export type TaskType = 'tarefa' | 'evento';

export interface User {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  phone?: string;
  bio?: string;
  role: 'admin' | 'user';
  // Campos para gestão avançada
  isOnline?: boolean;
  lastLogin?: Date;
  lastActivity?: Date;
  approved?: boolean;
  approvedBy?: string; // ID do admin que aprovou
  approvedAt?: Date;
  rejectedAt?: Date; // Data de rejeição
  rejectedBy?: string; // ID do admin que rejeitou
  rejectionReason?: string; // Motivo da rejeição
  createdAt?: Date;
  updatedAt?: Date;
  // Estatísticas de produtividade
  stats?: UserStats;
  // Preferências do usuário
  preferences?: UserPreferences;
}

export interface UserStats {
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  overdueTasks: number;
  averageCompletionTime: number; // em horas
  productivityScore: number; // 0-100
  lastWeekTasks: number;
  lastMonthTasks: number;
}

export interface UserPreferences {
  emailNotifications: boolean;
  mentionNotifications: boolean;
  taskNotifications: boolean;
  reportNotifications: boolean;
  approvalNotifications: boolean;
  systemNotifications: boolean;
  theme: 'light' | 'dark' | 'auto';
  language: 'pt-BR' | 'en-US';
  timezone: string;
}

export interface UserInvite {
  id: string;
  email: string;
  role: 'admin' | 'user';
  invitedBy: string; // ID do usuário que enviou o convite
  invitedAt: Date;
  token: string;
  expiresAt: Date;
  acceptedAt?: Date;
  createdAt: Date;
  status: 'pending' | 'accepted' | 'expired' | 'cancelled';
  message?: string;
}

export type NotificationType = 
  | 'task_assigned' 
  | 'task_completed' 
  | 'task_commented' 
  | 'user_mentioned' 
  | 'user_invited' 
  | 'user_approved' 
  | 'user_rejected'
  | 'approval'
  | 'rejection'
  | 'system_update'
  | 'report_ready';

export interface Notification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  data?: Record<string, any>; // Dados específicos da notificação
  read: boolean;
  createdAt: Date;
  readAt?: Date;
  actionUrl?: string; // URL para ação relacionada
}

export interface UserSession {
  id: string;
  userId: string;
  startTime: Date;
  endTime?: Date;
  ipAddress?: string;
  userAgent?: string;
  isActive: boolean;
}

export interface UserFilter {
  search?: string;
  role?: 'admin' | 'user' | 'all';
  status?: 'online' | 'offline' | 'all' | 'approved' | 'pending' | 'rejected';
  onlineStatus?: 'all' | 'online' | 'offline';
  approved?: boolean | 'all';
  dateRange?: {
    start: Date;
    end: Date;
  };
  sortBy?: 'name' | 'email' | 'lastLogin' | 'createdAt' | 'role';
  sortOrder?: 'asc' | 'desc';
}

// Sistemas das empresas integrados ao Tarefeiro
export type Sistema = 'basepro' | 'nexo';

export interface Area {
  id: string;
  name: string;
  color: string;
  icon?: string;
  position: number;
  archived: boolean;
  sistema?: Sistema; // Área ligada a um sistema; sem sistema = só do Tarefeiro (pessoal)
  createdAt: Date;
}

export type TipoMonitorado = 'aguardando_retorno' | 'nf_transito' | 'conta_receber' | 'empenho';

// Linha de public.monitoring_items: item manual (ex.: aguardando retorno) ou
// anotação do usuário sobre um item que vive no BasePro/Nexo (origem + refExterna)
export interface MonitoringItem {
  id: string;
  origem: 'manual' | Sistema;
  refExterna?: string;
  kind: TipoMonitorado;
  title: string;
  reference?: string;
  amount?: number;
  expectedDate?: Date;
  followUpOn?: Date; // Cobrar em
  status: 'aberto' | 'resolvido' | 'cancelado';
  notes?: string;
  areaId?: string;
  clientId?: string;
  resolvedAt?: Date;
  createdAt: Date;
}

export interface Client {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  company?: string;
  color: string;
  areaId?: string;
  notes?: string;
  createdAt: Date;
}

export interface Subtask {
  id: string;
  title: string;
  completed: boolean;
  createdAt: Date;
  comments: Comment[];
  comment?: string; // Comentário simples da subtarefa (máx 70 chars)
}

export interface Comment {
  id: string;
  content: string;
  author: User;
  createdAt: Date;
  mentions: string[]; // IDs dos usuários mencionados
}

export interface Attachment {
  id: string;
  name: string;
  url: string;
  type: string;
  size: number;
  uploadedAt: Date;
  uploadedBy: User;
}

// app/cowork = criada aqui; basepro = agenda do BasePro; nexo = chamado de suporte do Nexo
export type OrigemTarefa = 'app' | 'cowork' | 'basepro' | 'nexo' | 'email' | 'todo';

// Captura rápida (caixa de entrada): o item nasce neutro, sem empresa, e o
// processamento posterior transcreve/refina e sugere destino. Nada sai da
// caixa sozinho: quem decide é o usuário.
export type CaptureType = 'audio' | 'texto';
export type ProcessingStatus = 'guardado' | 'transcrevendo' | 'processando' | 'pronto' | 'triado' | 'erro';
export type CaptureItemType = 'tarefa' | 'ideia' | 'lembrete' | 'duvida' | 'informacao';

export interface GlossaryTerm {
  id: string;
  term: string;
  variants: string[];
  category?: string;
  pronunciation?: string;
  createdAt: Date;
  updatedAt: Date;
}

// complementa = andam juntas; depende_de = taskId só deve ser feita depois de outraId
export type TipoVinculo = 'complementa' | 'depende_de';

export interface TaskLink {
  id: string;
  taskId: string;
  outraId: string;
  tipo: TipoVinculo;
  createdAt: Date;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  type: TaskType;
  dueDate?: Date;
  originalDueDate?: Date; // Data de vencimento original (antes de prorrogações)
  extensionCount?: number; // Número de prorrogações realizadas
  lastExtensionDate?: Date; // Data da última prorrogação
  extensionReason?: string; // Motivo da última prorrogação
  startTime?: string; // Para eventos
  endTime?: string; // Para eventos
  clientId?: string;
  areaId?: string;
  contactId?: string;
  plannedFor?: Date; // Dia em que planejei fazer (tela Hoje) — diferente do prazo
  inInbox?: boolean; // Ainda na caixa de entrada, sem triagem
  // Captura rápida e processamento (preenchidos só em itens capturados)
  captureType?: CaptureType;
  audioPath?: string; // Caminho no bucket privado capturas-audio: <user_id>/<task_id>.<ext>
  audioDurationS?: number;
  audioMimeType?: string;
  rawText?: string; // Texto original ou transcrição bruta; nunca sobrescrever
  correctedText?: string; // Transcrição corrigida pelo usuário/processador
  refinedTitle?: string;
  refinedText?: string;
  captureItemType?: CaptureItemType;
  suggestedAreaId?: string;
  suggestionReason?: string;
  captureConfidence?: number; // 0 a 1
  captureQuestions?: string[];
  processingStatus?: ProcessingStatus;
  processingError?: string;
  processedAt?: Date;
  source?: OrigemTarefa; // Quem criou a tarefa, ou de onde ela veio
  origemRef?: string; // Id do item no lugar de origem (agenda do BasePro, chamado do Nexo, e-mail...)
  assignedTo: User[];
  createdBy: User;
  createdAt: Date;
  updatedAt: Date;
  completedAt?: Date;
  subtasks: Subtask[];
  comments: Comment[];
  attachments: Attachment[];
  isVisibleToAll: boolean;
  tags: string[];
}

export interface ViewMode {
  type: 'kanban' | 'list' | 'agenda';
  filters: {
    status?: TaskStatus[];
    priority?: TaskPriority[];
    clientId?: string;
    assignedTo?: string;
    dateRange?: {
      start: Date;
      end: Date;
    };
    search?: string;
  };
  sortBy?: 'createdAt' | 'dueDate' | 'priority' | 'title' | 'completedAt';
  sortOrder?: 'asc' | 'desc';
}

export type AgendaView = 'daily' | 'weekly';
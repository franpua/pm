import {
  UNASSIGNED,
  noFilters,
  priorityLabels,
  type CardFilters,
  type Member,
  type Priority,
} from "@/lib/kanban";

type BoardToolbarProps = {
  filters: CardFilters;
  members: Member[];
  // Etiquetas en uso en el tablero.
  labels: string[];
  isFiltering: boolean;
  visibleCount: number;
  totalCount: number;
  onChange: (filters: CardFilters) => void;
  onShowActivity: () => void;
  onEditMembers: () => void;
  onEditColumns: () => void;
};

export const BoardToolbar = ({
  filters,
  members,
  labels,
  isFiltering,
  visibleCount,
  totalCount,
  onChange,
  onShowActivity,
  onEditMembers,
  onEditColumns,
}: BoardToolbarProps) => (
  <div className="flex min-h-9 flex-wrap items-center gap-2 text-sm">
    <input
      type="search"
      value={filters.text}
      onChange={(event) => onChange({ ...filters, text: event.target.value })}
      aria-label="Buscar tarjetas"
      placeholder="Buscar tarjetas"
      className="field h-9 w-44 py-1"
    />
    <select
      value={filters.priority}
      onChange={(event) =>
        onChange({ ...filters, priority: event.target.value as Priority | "" })
      }
      aria-label="Filtrar por prioridad"
      className="field h-9 py-1"
    >
      <option value="">Todas las prioridades</option>
      {Object.entries(priorityLabels).map(([value, label]) => (
        <option key={value} value={value}>
          Prioridad {label.toLowerCase()}
        </option>
      ))}
    </select>
    {members.length > 1 && (
      <select
        value={filters.assignee}
        onChange={(event) =>
          onChange({ ...filters, assignee: event.target.value })
        }
        aria-label="Filtrar por responsable"
        className="field h-9 max-w-56 py-1"
      >
        <option value="">Todos los responsables</option>
        <option value={UNASSIGNED}>Sin asignar</option>
        {members.map((member) => (
          <option key={member.id} value={member.id}>
            {member.username}
          </option>
        ))}
      </select>
    )}
    {(labels.length > 0 || filters.label) && (
      <select
        value={filters.label}
        onChange={(event) => onChange({ ...filters, label: event.target.value })}
        aria-label="Filtrar por etiqueta"
        className="field h-9 max-w-56 py-1"
      >
        <option value="">Todas las etiquetas</option>
        {/* La elegida sigue en la lista aunque ya no la use ninguna tarjeta. */}
        {[...new Set([...labels, filters.label])].filter(Boolean).map((label) => (
          <option key={label} value={label}>
            {label}
          </option>
        ))}
      </select>
    )}
    <label className="flex items-center gap-2 px-1 text-[var(--gray-text)]">
      <input
        type="checkbox"
        checked={filters.onlyOverdue}
        onChange={(event) =>
          onChange({ ...filters, onlyOverdue: event.target.checked })
        }
        className="h-4 w-4 accent-[var(--secondary-purple)]"
      />
      Solo vencidas
    </label>
    {isFiltering && (
      <>
        <p role="status" className="text-[var(--gray-text)]">
          {visibleCount} de {totalCount} tarjetas
        </p>
        <button
          type="button"
          onClick={() => onChange(noFilters)}
          className="font-semibold text-[var(--secondary-purple)] underline-offset-4 hover:underline"
        >
          Quitar filtros
        </button>
      </>
    )}
    <button
      type="button"
      onClick={onShowActivity}
      className="button-secondary ml-auto bg-white py-1.5"
    >
      Actividad
    </button>
    <button
      type="button"
      onClick={onEditMembers}
      className="button-secondary bg-white py-1.5"
    >
      Compartir
    </button>
    <button
      type="button"
      onClick={onEditColumns}
      className="button-secondary bg-white py-1.5"
    >
      Editar columnas
    </button>
  </div>
);
